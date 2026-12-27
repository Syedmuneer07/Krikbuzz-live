import type { AiEvent, ChatEvent } from "@krikbuzz/shared";
import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import type { Duplex } from "node:stream";
import { z } from "zod";
import type {
  BallEvent,
  MatchUpdateEvent,
  PredictionSettlement,
  PredictionResultEvent,
  LeaderboardUpdateEvent,
} from "@krikbuzz/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { history, snapshot, watermark } from "../matches/read.js";
import { cursor } from "../matches/routes.js";

const subscription = z.strictObject({
  matchId: z.string().regex(/^[\w-]{1,100}$/),
  since: cursor,
});
type Peer = {
  socket: WebSocket;
  last: number;
  target: number;
  busy: boolean;
  alive: boolean;
};
type Room = {
  peers: Set<Peer>;
  highest: number;
  checking: boolean;
  refreshing: boolean;
  dirty: boolean;
};
export function attachHub(
  server: Server,
  db: () => PrismaClient,
  origin: string,
  options: { heartbeat?: number; reconcile?: number; maxBytes?: number } = {},
) {
  const rooms = new Map<string, Room>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 4096,
    perMessageDeflate: false,
  });
  const metrics = {
    active: 0,
    replayed: 0,
    slow: 0,
    broadcastMs: 0,
    lastSeq: 0,
    reconciliations: 0,
  };
  let closed = false;
  function drop(peer: Peer) {
    metrics.slow++;
    peer.socket.close(1013, "Reconnect with last sequence");
    setTimeout(() => peer.socket.terminate(), 1000).unref();
  }
  function send(peer: Peer, text: string) {
    if (peer.socket.readyState !== WebSocket.OPEN) return false;
    if (
      peer.socket.bufferedAmount + Buffer.byteLength(text) >
      (options.maxBytes ?? 512 * 1024)
    ) {
      drop(peer);
      return false;
    }
    peer.socket.send(text);
    return true;
  }
  function update(id: string, message: MatchUpdateEvent) {
    const text = JSON.stringify(message);
    for (const peer of rooms.get(id)?.peers ?? [])
      if (!peer.busy && peer.last === message.snapshot.seq) send(peer, text);
  }
  // Coalesce score refreshes across all fans. Ball ordering never waits on a card.
  async function refresh(id: string, room: Room) {
    room.dirty = true;
    if (room.refreshing) return;
    room.refreshing = true;
    try {
      do {
        room.dirty = false;
        const data = await snapshot(db(), id);
        if (data && rooms.get(id) === room)
          update(id, { type: "match_update", snapshot: data });
      } while (room.dirty && room.peers.size && !closed);
    } catch {
      room.dirty = true;
    } finally {
      room.refreshing = false;
    }
  }
  // A maximum target is a constant-space catch-up buffer. PostgreSQL owns the payloads.
  async function catchUp(id: string, room: Room, peer: Peer, initial = false) {
    if (peer.busy) return;
    peer.busy = true;
    try {
      if (initial) {
        const mark = await watermark(db(), id);
        if (mark === undefined) throw Error();
        peer.target = Math.max(peer.target, mark);
      }
      while (
        peer.last < peer.target &&
        peer.socket.readyState === WebSocket.OPEN
      ) {
        for await (const ball of history(db(), id, peer.last, peer.target)) {
          if (!send(peer, JSON.stringify(ball))) return;
          peer.last = ball.seq;
          metrics.replayed++;
        }
      }
      // No await between the final comparison and switching to direct delivery.
      peer.busy = false;
      if (room.peers.has(peer)) void refresh(id, room);
    } catch {
      peer.socket.close(1011, "Replay unavailable");
    }
  }
  function publish(ball: BallEvent, settlement?: PredictionSettlement) {
    const room = rooms.get(ball.matchId);
    if (!room) return;
    const start = performance.now(),
      text = JSON.stringify(ball);
    room.highest = Math.max(room.highest, ball.seq);
    metrics.lastSeq = room.highest;
    const result =
      settlement &&
      JSON.stringify({
        type: "prediction_update",
        ...settlement,
      } satisfies PredictionResultEvent);
    const ranking =
      result &&
      JSON.stringify({
        type: "leaderboard",
        matchId: ball.matchId,
      } satisfies LeaderboardUpdateEvent);
    for (const peer of room.peers) {
      if (peer.last >= ball.seq) continue;
      peer.target = Math.max(peer.target, ball.seq);
      if (peer.busy) continue;
      if (peer.last + 1 === ball.seq) {
        if (send(peer, text)) {
          peer.last = ball.seq;
          if (result && ranking && send(peer, result)) send(peer, ranking);
        }
      } else void catchUp(ball.matchId, room, peer);
    }
    metrics.broadcastMs = performance.now() - start;
    void refresh(ball.matchId, room);
  }
  async function reconcile() {
    await Promise.all(
      Array.from(rooms, async ([id, room]) => {
        if (room.checking) return;
        room.checking = true;
        metrics.reconciliations++;
        try {
          const max = await watermark(db(), id);
          if (max === undefined) return;
          if (max > room.highest) {
            for await (const ball of history(db(), id, room.highest, max))
              publish(ball);
          }
          for (const peer of room.peers)
            if (peer.last < max && !peer.busy) {
              peer.target = max;
              void catchUp(id, room, peer);
            }
          if (room.dirty && !room.refreshing) void refresh(id, room);
        } catch {
          /* A transient database outage is retried on the next poll. */
        } finally {
          room.checking = false;
        }
      }),
    );
  }
  function reject(socket: Duplex, status: number) {
    socket.end(
      "HTTP/1.1 " +
        status +
        " Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n",
    );
  }
  server.on("upgrade", async (req, socket, head) => {
    socket.on("error", () => socket.destroy());
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (req.url?.split("?")[0] !== "/ws") return reject(socket, 404);
      if (req.headers.origin !== undefined && req.headers.origin !== origin)
        return reject(socket, 403);
      const params = subscription.safeParse(
        Object.fromEntries(url.searchParams),
      );
      if (
        !params.success ||
        new Set(url.searchParams.keys()).size !== url.searchParams.size
      )
        return reject(socket, 400);
      const { matchId: id, since } = params.data;
      const max = await watermark(db(), id);
      if (max === undefined) return reject(socket, 404);
      if (since > max) return reject(socket, 400);
      if (closed || socket.destroyed) return socket.destroy();
      wss.handleUpgrade(req, socket, head, (ws) => {
        const room: Room = rooms.get(id) ?? {
          peers: new Set(),
          highest: max,
          checking: false,
          refreshing: false,
          dirty: false,
        };
        rooms.set(id, room);
        const peer = {
          socket: ws,
          last: since,
          target: max,
          busy: false,
          alive: true,
        };
        room.peers.add(peer);
        metrics.active++;
        ws.on("error", () => ws.terminate());
        ws.on("pong", () => {
          peer.alive = true;
        });
        ws.on("message", () => ws.close(1008, "Read only"));
        ws.once("close", () => {
          room.peers.delete(peer);
          metrics.active--;
          if (!room.peers.size) rooms.delete(id);
        });
        void catchUp(id, room, peer, true);
      });
    } catch {
      reject(socket, 503);
    }
  });
  const pulse = setInterval(() => {
    for (const room of rooms.values())
      for (const peer of room.peers) {
        if (!peer.alive) peer.socket.terminate();
        else {
          peer.alive = false;
          peer.socket.ping();
        }
      }
  }, options.heartbeat ?? 25000);
  const poll = setInterval(() => void reconcile(), options.reconcile ?? 2500);
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(pulse);
    clearInterval(poll);
    for (const ws of wss.clients) {
      ws.close(1001, "Shutdown");
      setTimeout(() => ws.terminate(), 1000).unref();
    }
    wss.close();
  }
  function publishAi(event: AiEvent | ChatEvent) {
    const room = rooms.get(event.matchId);
    if (!room) return;
    const text = JSON.stringify(event);
    for (const peer of room.peers) {
      if (
        !peer.busy &&
        (event.type !== "commentary" || peer.last >= event.ballSeq)
      )
        send(peer, text);
    }
    if ([...room.peers].some((p) => p.busy)) room.dirty = true;
  }
  return {
    publish,
    publishAi,
    publishChat: publishAi,
    update,
    metrics,
    reconcile,
    close,
  };
}

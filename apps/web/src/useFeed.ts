import { ChatEventSchema, type ChatHistorySchema } from "@krikbuzz/shared";
import type { z } from "zod";
import { CommentaryEventSchema, SummaryEventSchema } from "@krikbuzz/shared";
import { useQueryClient } from "@tanstack/react-query";
import {
  LeaderboardUpdateEventSchema,
  PredictionResultEventSchema,
} from "@krikbuzz/shared";
import { useEffect, useState } from "react";
import {
  BallEventSchema,
  MatchUpdateEventSchema,
  type ConnectionStatus,
  type MatchSnapshot,
  type BallEvent,
} from "@krikbuzz/shared";

export function useFeed(initial?: MatchSnapshot) {
  const client = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("Connecting");
  const [card, setCard] = useState<MatchSnapshot>();
  const [recent, setRecent] = useState<BallEvent[]>([]);
  useEffect(() => {
    if (!initial) return;
    const refresh = () =>
      void client.invalidateQueries({ queryKey: ["predictions", initial.id] });
    let last = initial.seq,
      attempt = 0,
      disposed = false;
    let socket: WebSocket | undefined,
      timer: number | undefined,
      watch: number | undefined;
    let windowBalls = initial.recent;
    let lastSnapshot = initial;
    let rankingRefreshAt = initial.seq;
    setCard(initial);
    setRecent(windowBalls);
    function cancel() {
      window.clearTimeout(timer);
      window.clearTimeout(watch);
      const old = socket;
      socket = undefined;
      old?.close();
    }
    function retry() {
      cancel();
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus("Offline");
        return;
      }
      setStatus("Reconnecting");
      timer = window.setTimeout(
        connect,
        Math.min(15000, 400 * 2 ** Math.min(6, attempt++)) *
          (0.75 + Math.random() * 0.25),
      );
    }
    function connect() {
      cancel();
      if (disposed || !navigator.onLine) {
        setStatus("Offline");
        return;
      }
      setStatus(attempt ? "Reconnecting" : "Connecting");
      const url = new URL("/ws", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("matchId", initial!.id);
      url.searchParams.set("since", String(last));
      const ws = new WebSocket(url);
      socket = ws;
      watch = window.setTimeout(retry, 20000);
      ws.onopen = () => {
        if (socket === ws) {
          setStatus("Catching up");
          refresh();
          void client.invalidateQueries({ queryKey: ["chat", initial!.id] });
        }
      };
      ws.onerror = () => {
        if (socket === ws) setStatus("Error");
      };
      ws.onclose = () => {
        if (socket === ws) retry();
      };
      ws.onmessage = (message) => {
        if (socket !== ws || disposed) return;
        try {
          const raw = JSON.parse(message.data);
          if (raw.type === "chat") {
            const event = ChatEventSchema.parse(raw);
            if (event.matchId !== initial!.id) throw Error();
            client.setQueryData<z.infer<typeof ChatHistorySchema>>(
              ["chat", event.matchId],
              (current) => {
                if (
                  !current ||
                  current.messages.some((item) => item.id === event.id)
                )
                  return current;
                const messages = [...current.messages, event].sort(
                  (a, b) =>
                    a.createdAt.localeCompare(b.createdAt) ||
                    a.id.localeCompare(b.id),
                );
                return {
                  messages: messages.slice(-30),
                  nextCursor:
                    messages.length > 30
                      ? messages.at(-30)!.id
                      : current.nextCursor,
                };
              },
            );
            return;
          }
          if (raw.type === "commentary") {
            const event = CommentaryEventSchema.parse(raw);
            if (event.matchId !== initial!.id) throw Error();
            const merge = (balls: BallEvent[]) =>
              balls.map((ball) =>
                ball.seq === event.ballSeq
                  ? { ...ball, commentary: event.commentary }
                  : ball,
              );
            windowBalls = merge(windowBalls);
            setRecent(windowBalls);
            client.setQueriesData<{ balls: BallEvent[] }>(
              { queryKey: ["older"] },
              (data) => data && { balls: merge(data.balls) },
            );
            return;
          }
          if (raw.type === "innings_summary") {
            const event = SummaryEventSchema.parse(raw);
            if (event.matchId !== initial!.id) throw Error();
            setCard(
              (previous) =>
                previous && {
                  ...previous,
                  summaries: [
                    event,
                    ...(previous.summaries ?? []).filter(
                      (item) => item.innings !== event.innings,
                    ),
                  ].slice(0, 2),
                },
            );
            return;
          }
          if (raw.type === "prediction_update" || raw.type === "leaderboard") {
            const event =
              raw.type === "prediction_update"
                ? PredictionResultEventSchema.parse(raw)
                : LeaderboardUpdateEventSchema.parse(raw);
            if (event.matchId !== initial!.id) throw Error();
            if (event.type === "leaderboard") {
              rankingRefreshAt = last;
              refresh();
            }
            return;
          }
          if (raw.type === "match_update") {
            const { snapshot } = MatchUpdateEventSchema.parse(raw);
            if (snapshot.id !== initial!.id || snapshot.seq > last)
              return retry();
            if (snapshot.seq < last) return;
            // A reconciled ball can arrive without its original notification.
            if (
              rankingRefreshAt < snapshot.seq &&
              (snapshot.innings !== lastSnapshot.innings ||
                snapshot.currentOver?.number !==
                  lastSnapshot.currentOver?.number)
            ) {
              refresh();
            }
            const persisted = new Map(
              snapshot.recent.map((b) => [b.seq, b.commentary]),
            );
            windowBalls = windowBalls.map((b) =>
              persisted.get(b.seq)
                ? { ...b, commentary: persisted.get(b.seq) }
                : b,
            );
            setRecent(windowBalls);
            lastSnapshot = snapshot;
            setCard(snapshot);
            attempt = 0;
            window.clearTimeout(watch);
            setStatus("Live");
            return;
          }
          const ball = BallEventSchema.parse(raw);
          if (ball.matchId !== initial!.id) throw Error();
          if (ball.seq <= last) return;
          if (ball.seq !== last + 1) return retry();
          windowBalls = [...windowBalls.slice(-59), ball];
          setRecent(windowBalls);
          last = ball.seq;
          window.clearTimeout(watch);
          watch = window.setTimeout(retry, 20000);
        } catch {
          retry();
        }
      };
    }
    function offline() {
      cancel();
      setStatus("Offline");
    }
    timer = window.setTimeout(connect, 0);
    window.addEventListener("online", connect);
    window.addEventListener("offline", offline);
    return () => {
      disposed = true;
      cancel();
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", offline);
    };
  }, [initial, client]);
  return { status, card: card ?? initial, recent };
}

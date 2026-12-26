import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import request from "supertest";
import {
  BallEventSchema,
  MatchSnapshotSchema,
  MatchScorecardSchema,
  type BallEvent,
} from "@krikbuzz/shared";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { envSchema } from "../src/env.js";
import { createApp } from "../src/app.js";
import { signAccessToken } from "../src/modules/auth/security.js";
import { repository } from "../src/modules/auth/repository.js";
import { record } from "../src/simulator/record.js";
import { snapshot, watermark } from "../src/matches/read.js";
import { attachHub } from "../src/realtime/hub.js";
import { newClient } from "../src/lib/prisma.js";
import type { Outcome } from "../src/engine/scoring.js";

async function until(check: () => boolean) {
  for (let i = 0; i < 250; i++) {
    if (check()) return;
    await wait(20);
  }
  throw Error("Timed out");
}
export async function liveIntegration(
  db: PrismaClient,
  url: string,
  test: (name: string, run: () => Promise<void>) => Promise<void>,
) {
  const config = envSchema.parse({
    NODE_ENV: "test",
    AUTH_ENABLED: "true",
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
  });
  const demo = await db.match.findUniqueOrThrow({ where: { id: "demo" } });
  const id = randomUUID(),
    base = "/api/matches/" + id;
  await db.match.create({
    data: {
      id,
      title: "Fixture",
      oversLimit: 2,
      teamAId: demo.teamAId,
      teamBId: demo.teamBId,
    },
  });
  const server = createServer();
  const hub = attachHub(server, () => db, config.CLIENT_ORIGIN, {
    reconcile: 60000,
    heartbeat: 800,
  });
  const app = createApp(
    config,
    undefined,
    undefined,
    repository(() => db),
    { db: () => db, publish: hub.publish },
  );
  server.on("request", app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const root = "ws://127.0.0.1:" + address.port;
  const path = "/ws?matchId=" + id;
  const dot: Outcome = {
    batterRuns: 0,
    extraRuns: 0,
    extraType: "NONE",
    wicketType: null,
  };
  async function step(outcome = dot, broadcast = true) {
    const { ball } = await record(db, id, 2000, true, () => outcome);
    assert(ball);
    if (broadcast) hub.publish(ball);
    return ball;
  }
  async function connect(since: number, autoPong = true) {
    const ws = new WebSocket(root + path + "&since=" + since, { autoPong });
    const balls: BallEvent[] = [];
    ws.on("error", () => {});
    ws.on("message", (data) => {
      const raw = JSON.parse(data.toString());
      if (raw.type === "ball") balls.push(BallEventSchema.parse(raw));
    });
    await once(ws, "open");
    return { ws, balls };
  }
  try {
    await test("public summary, demo, scorecard and empty history", async () => {
      const list = await request(app).get("/api/matches").expect(200);
      assert(list.body.matches.some((m: { id: string }) => m.id === "demo"));
      MatchSnapshotSchema.parse(
        (await request(app).get("/api/matches/demo").expect(200)).body,
      );
      MatchScorecardSchema.parse(
        (await request(app).get("/api/matches/demo/scorecard").expect(200))
          .body,
      );
      await request(app)
        .get(base + "/balls")
        .expect(200, { balls: [] });
      await request(app).get("/api/matches/missing").expect(404);
      for (const value of [
        "-1",
        "NaN",
        "1.2",
        "9007199254740992",
        "1",
        "0&since=2",
      ])
        await request(app)
          .get(base + "/balls?since=" + value)
          .expect(400);
    });
    await test("failed transaction rolls back sequence, cycle and jobs", async () => {
      await assert.rejects(
        record(db, id, 2000, true, () => {
          throw Error("fixture rollback");
        }),
        /fixture rollback/,
      );
      assert.equal(await watermark(db, id), 0);
      assert.equal(await db.matchCycle.count({ where: { matchId: id } }), 0);
    });
    await test("competing ticks, illegal opening ball, upcoming OPEN over", async () => {
      const attempts = await Promise.all(
        [1, 2].map(() =>
          record(db, id, 3000, false, () => ({
            ...dot,
            extraType: "WIDE",
            extraRuns: 1,
          })),
        ),
      );
      assert.equal(attempts.filter((r) => r.ball).length, 1);
      const snap = await snapshot(db, id);
      assert.equal(snap?.currentOver?.status, "IN_PROGRESS");
      assert.equal(snap?.nextPredictableOver, 2);
      assert.deepEqual(snap?.score, { runs: 1, wickets: 0, legalBalls: 0 });
    });
    await test("restart resumes from persisted participants and seq", async () => {
      const fresh = newClient(url);
      try {
        const old = await snapshot(fresh, id);
        const attempt = await record(fresh, id, 2000, true, () => dot);
        assert.equal(attempt.ball?.seq, 2);
        assert.equal(
          attempt.ball?.striker.id,
          old?.currentOver?.balls[0]?.striker.id,
        );
      } finally {
        await fresh.$disconnect();
      }
    });
    await test("innings transition and early chase preserve result and abandon unused over", async () => {
      for (let n = 0; n < 11; n++) await step();
      const chase = await snapshot(db, id);
      assert.equal(chase?.cards[1]?.target, 2);
      assert.equal(chase?.currentOver?.number, 1);
      await step();
      await step({ ...dot, batterRuns: 2 });
      const next = await snapshot(db, id);
      assert.equal(next?.cycleNumber, 2);
      assert.equal(next?.result?.by, "wickets");
      assert.equal(next?.seq, 15);
      assert.equal(
        await db.cricketOver.count({
          where: { inningsId: chase!.innings!, status: "ABANDONED" },
        }),
        1,
      );
      assert.equal(
        await db.aiJob.count({ where: { ball: { matchId: id } } }),
        15,
      );
      assert.equal(
        await db.aiJob.count({
          where: { innings: { matchCycle: { matchId: id } } },
        }),
        2,
      );
    });
    await test("ordered strict history including completed cycles", async () => {
      const res = await request(app)
        .get(base + "/balls?since=1")
        .expect(200);
      assert.deepEqual(
        res.body.balls.map((b: BallEvent) => b.seq),
        Array.from({ length: 14 }, (_, i) => i + 2),
      );
      assert.equal(res.body.balls[13].score.runs, 2);
      assert.equal(
        (await request(app).get(base + "/history?before=4")).body.balls.length,
        3,
      );
    });
    await test("rejects invalid websocket path, match, sequence and origin", async () => {
      for (const [suffix, status, origin] of [
        ["/other", 404],
        ["/ws?matchId=missing", 404],
        [path + "&since=-1", 400],
        [path + "&since=1000", 400],
        [path + "&since=x", 400],
        [path + "&since=0&since=0", 400],
        [path, 403, "https://other.invalid"],
      ] as const) {
        const ws = new WebSocket(root + suffix, { origin });
        const [, res] = await once(ws, "unexpected-response");
        assert.equal(res.statusCode, status);
        res.resume();
      }
    });
    await test("public replay across innings, commit during catch-up and two-fan deduplication", async () => {
      const a = await connect(0),
        b = await connect(15);
      const ball = await step();
      hub.publish(ball);
      await until(() => a.balls.length >= 16 && b.balls.length >= 1);
      assert.deepEqual(
        a.balls.map((x) => x.seq),
        Array.from({ length: 16 }, (_, i) => i + 1),
      );
      assert.deepEqual(a.balls.at(-1), b.balls[0]);
      assert.equal(b.balls.length, 1);
      a.ws.close();
      b.ws.close();
      await until(() => hub.metrics.active === 0);
    });
    await test("five-ball reconnect and missed broadcast repair", async () => {
      for (let i = 0; i < 5; i++) await step();
      const fan = await connect(16);
      await until(() => fan.balls.length === 5);
      await step(dot, false);
      await hub.reconcile();
      await until(() => fan.balls.length === 6);
      assert.deepEqual(
        fan.balls.map((b) => b.seq),
        [17, 18, 19, 20, 21, 22],
      );
      fan.ws.close();
      await until(() => hub.metrics.active === 0);
    });
    await test("manual admin step, guest and fan rejection, serialized manual and scheduled attempts", async () => {
      const credentials = async (role: "ADMIN" | "FAN") => {
        const row = await db.user.create({
          data: {
            role,
            name: "Test Account",
            email: randomUUID() + "@example.invalid",
            passwordHash: "disabled",
          },
        });
        return "Bearer " + signAccessToken(row.id, config);
      };
      const admin = await credentials("ADMIN"),
        fan = await credentials("FAN");
      const post = () => request(app).post(base + "/simulate");
      await post().expect(401);
      await post().set("Authorization", fan).expect(403);
      await post()
        .set("Authorization", admin)
        .send({ action: "reset" })
        .expect(400);
      await post().set("Authorization", admin).expect(200);
      await db.match.update({
        where: { id },
        data: { nextDeliveryAt: new Date(0) },
      });
      const [manual, automatic] = await Promise.all([
        post().set("Authorization", admin).send({ action: "step" }).expect(200),
        record(db, id, 2000, false, () => dot),
      ]);
      assert.equal(manual.body.type, "ball");
      const max = 24 + Number(!!automatic.ball);
      assert.equal(await watermark(db, id), max);
      assert.equal(await db.ball.count({ where: { matchId: id } }), max);
    });
    await test("multi-batch REST and socket replay retain the full prefix during a new commit", async () => {
      const max = await watermark(db, id);
      assert(max);
      for (let i = max; i < 130; i++) await step(dot, false);
      const res = await request(app)
        .get(base + "/balls?since=0")
        .expect(200);
      assert.equal(res.body.balls.length, 130);
      const fan = await connect(0);
      const extra = await step();
      await until(() => fan.balls.length >= 131);
      assert.deepEqual(fan.balls.slice(0, 130), res.body.balls);
      assert.deepEqual(fan.balls.at(-1), extra);
      assert.equal(fan.balls.length, 131);
      fan.ws.close();
      await until(() => hub.metrics.active === 0);
    });
    await test("heartbeat removes a nonresponsive client", async () => {
      const fan = await connect((await watermark(db, id))!, false);
      await until(() => hub.metrics.active === 0);
      assert.notEqual(fan.ws.readyState, WebSocket.OPEN);
    });
    await test("bounded send buffer closes slow consumers", async () => {
      const other = createServer();
      const slow = attachHub(other, () => db, config.CLIENT_ORIGIN, {
        maxBytes: 1,
      });
      other.listen(0, "127.0.0.1");
      await once(other, "listening");
      try {
        const addr = other.address();
        assert(addr && typeof addr !== "string");
        const ws = new WebSocket("ws://127.0.0.1:" + addr.port + path);
        const [code] = await once(ws, "close");
        assert.equal(code, 1013);
        assert.equal(slow.metrics.slow, 1);
      } finally {
        slow.close();
        other.close();
      }
    });
    await test("graceful socket shutdown", async () => {
      const fan = await connect((await watermark(db, id))!);
      const closing = once(fan.ws, "close");
      hub.close();
      assert.equal((await closing)[0], 1001);
    });
  } finally {
    hub.close();
    server.close();
  }
}

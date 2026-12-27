import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import request from "supertest";
import {
  PredictionHistorySchema,
  PredictionResponseSchema,
  PredictionResultEventSchema,
  LeaderboardUpdateEventSchema,
} from "@krikbuzz/shared";
import type { PrismaClient } from "../src/generated/prisma/client.js";
import { envSchema } from "../src/env.js";
import { createApp } from "../src/app.js";
import { repository } from "../src/modules/auth/repository.js";
import { signAccessToken } from "../src/modules/auth/security.js";
import { attachHub } from "../src/realtime/hub.js";
import { record } from "../src/simulator/record.js";
import { settle } from "../src/matches/predictions.js";
import { snapshot } from "../src/matches/read.js";
import type { Outcome } from "../src/engine/scoring.js";

export async function predictionIntegration(
  db: PrismaClient,
  test: (name: string, fn: () => Promise<void>) => Promise<void>,
) {
  const config = envSchema.parse({
    NODE_ENV: "test",
    AUTH_ENABLED: "true",
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
  });
  const demo = await db.match.findUniqueOrThrow({ where: { id: "demo" } });
  const id = randomUUID();
  await db.match.create({
    data: {
      id,
      title: "Predictions",
      oversLimit: 2,
      teamAId: demo.teamAId,
      teamBId: demo.teamBId,
    },
  });
  const server = createServer();
  const hub = attachHub(server, () => db, config.CLIENT_ORIGIN);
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
  assert(address && typeof address !== "string");
  const socket = new WebSocket(
    "ws://127.0.0.1:" + address.port + "/ws?matchId=" + id,
  );
  const events: unknown[] = [];
  socket.on("message", (raw) => events.push(JSON.parse(raw.toString())));
  const path = "/api/matches/" + id;
  const post = (token: string, body: object) =>
    request(app)
      .post(path + "/predictions")
      .set("Authorization", token)
      .send(body);
  const history = async (token: string) =>
    PredictionHistorySchema.parse(
      (
        await request(app)
          .get(path + "/predictions")
          .set("Authorization", token)
          .expect(200)
      ).body,
    ).predictions;
  const ranking = async () =>
    (
      await request(app)
        .get(path + "/leaderboard")
        .expect(200)
    ).body.leaderboard;
  async function fan(role: "ADMIN" | "FAN" = "FAN") {
    const user = await db.user.create({
      data: {
        name: "Fixture",
        email: randomUUID() + "@example.invalid",
        passwordHash: "disabled",
        role,
      },
    });
    return "Bearer " + signAccessToken(user.id, config);
  }
  const dot: Outcome = {
    batterRuns: 0,
    extraRuns: 0,
    extraType: "NONE",
    wicketType: null,
  };
  async function step(outcome: Partial<Outcome> = {}) {
    const { ball, settlement } = await record(db, id, 2000, true, () => ({
      ...dot,
      ...outcome,
    }));
    assert(ball);
    hub.publish(ball, settlement);
  }
  try {
    await once(socket, "open");
    const a = await fan(),
      b = await fan(),
      c = await fan();
    await step();
    const innings = (await snapshot(db, id))!.innings!;
    const body = { innings, over: 2, bucket: "0-5" };
    await test("prediction validation, authorization and empty ranking", async () => {
      assert.deepEqual(await ranking(), []);
      await request(app)
        .post(path + "/predictions")
        .send(body)
        .expect(401);
      await post("Bearer invalid", body).expect(401);
      await post(await fan("ADMIN"), body).expect(403);
      await post(a, { ...body, bucket: "bad" }).expect(400);
      await post(a, { ...body, points: 10 }).expect(400);
      await post(a, { ...body, innings: 2147483647 }).expect(404);
      await post(a, { ...body, over: 3 }).expect(404);
      await post(a, { ...body, over: 1 }).expect(409);
      await request(app)
        .post("/api/matches/missing/predictions")
        .set("Authorization", a)
        .send(body)
        .expect(404);
    });
    await test("concurrent duplicate, private history and unique entry", async () => {
      const results = await Promise.all([post(a, body), post(a, body)]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      PredictionResponseSchema.parse(
        results.find((r) => r.status === 201)?.body,
      );
      await post(a, body).expect(409);
      await post(b, { ...body, bucket: "6-10" }).expect(201);
      await post(c, { ...body, bucket: "11+" }).expect(201);
      assert.equal((await history(a)).length, 1);
      assert.equal((await history(b))[0]?.bucket, "6-10");
    });
    await test("first wide and no-ball lock, extras settle and rollback is atomic", async () => {
      for (let n = 0; n < 5; n++) await step();
      await step({ extraType: "WIDE", extraRuns: 1 });
      await post(await fan(), body).expect(409);
      await step({ extraType: "NO_BALL", extraRuns: 1 });
      for (let n = 0; n < 5; n++) await step();
      const over = await db.cricketOver.findFirstOrThrow({
        where: { inningsId: innings, overNumber: 2 },
      });
      await assert.rejects(
        db.$transaction(async (tx) => {
          await tx.cricketOver.update({
            where: { id: over.id },
            data: { status: "COMPLETED" },
          });
          await settle(tx, over.id, new Date());
          throw Error("rollback");
        }),
        /rollback/,
      );
      assert.equal((await history(a))[0]?.points, null);
      assert.equal((await ranking()).length, 0);
      assert(
        !events.some(
          (event) =>
            PredictionResultEventSchema.safeParse(event).data?.over === 2,
        ),
      );
      await step({ batterRuns: 4 });
      await post(a, body).expect(409);
      assert.equal((await history(a))[0]?.points, 3);
      assert.equal((await history(b))[0]?.points, 10);
      assert.equal((await history(c))[0]?.points, 3);
      assert.equal(
        await db.$transaction((tx) => settle(tx, over.id, new Date())),
        undefined,
      );
      assert.equal((await history(b))[0]?.points, 10);
    });
    await test("settled rankings, stable ties and post-commit public events", async () => {
      const rows = await ranking();
      assert.deepEqual(
        rows.map((r: { points: number }) => r.points),
        [10, 3, 3],
      );
      assert(rows[1].userId < rows[2].userId);
      assert.equal(rows[0].accuracy, 100);
      assert(!JSON.stringify(rows).includes("example.invalid"));
      for (
        let n = 0;
        n < 100 &&
        !events.some((e) => LeaderboardUpdateEventSchema.safeParse(e).success);
        n++
      )
        await new Promise((r) => setTimeout(r, 10));
      assert(
        events.some((e) => LeaderboardUpdateEventSchema.safeParse(e).success),
      );
      assert(
        events.some(
          (e) =>
            PredictionResultEventSchema.safeParse(e).data?.actualRuns === 6,
        ),
      );
      assert(!events.some((e) => JSON.stringify(e).includes("userId")));
    });
    await test("first delivery race, partial chase and abandoned window", async () => {
      const chase = (await snapshot(db, id))!.innings!;
      const first = { ...body, innings: chase, over: 1 };
      const [response] = await Promise.all([
        post(a, first),
        step({ extraType: "NO_BALL", extraRuns: 1 }),
      ]);
      assert([201, 409].includes(response.status));
      await post(b, first).expect(409);
      await post(b, { ...first, over: 2 }).expect(201);
      await step({ batterRuns: 6 });
      assert.equal((await history(b))[0]?.status, "abandoned");
      assert.equal((await history(b))[0]?.points, null);
      assert.equal((await ranking())[0].totalPredictions, 1);
      assert.equal((await snapshot(db, id))?.cycleNumber, 2);
      assert.equal((await snapshot(db, id))?.seq, 16);
      assert.equal((await history(a)).length, response.status === 201 ? 2 : 1);
      if (response.status === 201)
        assert.equal((await history(a))[0]?.actualRuns, 7);
    });
    await test("zero-run settlement preserves prior cycles and void entries", async () => {
      const next = (await snapshot(db, id))!.innings!;
      const pick = { innings: next, over: 1, bucket: "0-5" };
      await post(b, pick).expect(201);
      await post(c, { ...pick, bucket: "11+" }).expect(201);
      for (let n = 0; n < 6; n++) await step();
      const entries = await history(b);
      assert.deepEqual(
        entries.map((p) => p.points),
        [10, null, 10],
      );
      assert.equal(entries[0]?.actualRuns, 0);
      assert.equal((await history(c))[0]?.points, 0);
      const rows = await ranking();
      assert.equal(rows[0].points, 20);
      assert.equal(rows[0].totalPredictions, 2);
      assert.equal((await snapshot(db, id))?.seq, 22);
    });
  } finally {
    socket.terminate();
    hub.close();
    server.close();
  }
}

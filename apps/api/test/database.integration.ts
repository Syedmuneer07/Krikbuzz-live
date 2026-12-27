import { completedCycles } from "../src/matches/archive.js";
import { chatIntegration } from "./chat.integration.js";
import { aiIntegration } from "./ai.integration.js";
import { predictionIntegration } from "./prediction.integration.js";
import { liveIntegration } from "./live.integration.js";
import request from "supertest";
import { randomBytes } from "node:crypto";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
import { repository } from "../src/modules/auth/repository.js";
import { AuthResponseSchema } from "@krikbuzz/shared";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { newClient } from "../src/lib/prisma.js";
import { seed } from "../prisma/seed.js";

// Called exclusively after the test target guard and migration status check.
// Random identifiers isolate repeat runs without truncating existing data.
export async function runIntegration(url: string) {
  const db = newClient(url);
  const pool = new Pool({
    connectionString: url,
    max: 3,
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
    enableChannelBinding: true,
  });
  let passed = 0;
  async function test(label: string, body: () => Promise<void>) {
    try {
      await body();
      console.log("PASS", label);
      passed++;
    } catch {
      console.error("FAIL", label);
      throw Error("Integration failure");
    }
  }
  try {
    await test("concurrent fan signup and authenticated database session", async () => {
      const config = envSchema.parse({
        NODE_ENV: "test",
        AUTH_ENABLED: "true",
        JWT_SECRET: randomBytes(32).toString("hex"),
        BCRYPT_ROUNDS: "10",
        LOG_LEVEL: "silent",
      });
      const app = createApp(
        config,
        undefined,
        undefined,
        repository(() => db),
      );
      const email = randomUUID() + "@example.invalid",
        password = randomBytes(24).toString("hex");
      const create = (address: string) =>
        request(app)
          .post("/api/auth/signup")
          .send({ name: "Isolated Fan", email: address, password });
      const results = await Promise.all([
        create(email),
        create(email.toUpperCase()),
      ]);
      assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
      assert(
        AuthResponseSchema.safeParse(
          results.find((r) => r.status === 201)?.body,
        ).success,
      );
      const user = await db.user.findUniqueOrThrow({ where: { email } });
      assert(
        user.role === "FAN" &&
          user.passwordHash.startsWith("$2") &&
          user.passwordHash !== password,
      );
      const response = await request(app)
        .post("/api/auth/login")
        .send({ email, password })
        .expect(200);
      const auth = AuthResponseSchema.parse(response.body);
      await request(app)
        .get("/api/auth/me")
        .set("Authorization", "Bearer " + auth.token)
        .expect(200, { user: auth.user });
    });
    await test("idempotent seed", async () => {
      await seed(db);
      const snapshot = () =>
        db.match.findUniqueOrThrow({
          where: { id: "demo" },
          include: {
            teamA: {
              include: { players: { orderBy: { battingOrder: "asc" } } },
            },
            teamB: {
              include: { players: { orderBy: { battingOrder: "asc" } } },
            },
          },
        });
      const first = await snapshot();
      await seed(db);
      assert.deepEqual(await snapshot(), first);
      assert.equal(first.teamA.players.length, 11);
      assert.equal(first.teamB.players.length, 11);
    });
    const demo = await db.match.findUniqueOrThrow({
      where: { id: "demo" },
      include: {
        teamA: { include: { players: true } },
        teamB: { include: { players: true } },
      },
    });
    const matchId = randomUUID();
    const userData = {
      email: matchId + "@example.invalid",
      name: "Test",
      passwordHash: "disabled",
    };
    const { id: userId } = await db.user.create({ data: userData });
    await test("unique normalized email", async () => {
      await assert.rejects(db.user.create({ data: userData }), {
        code: "P2002",
      });
      await assert.rejects(
        pool.query('UPDATE "User" SET email=upper(email) WHERE id=$1', [
          userId,
        ]),
        { code: "23514" },
      );
    });
    const teams = { teamAId: demo.teamAId, teamBId: demo.teamBId };
    await db.match.create({
      data: { id: matchId, title: "Fixture", ...teams, currentSeq: 1 },
    });
    const cycle = await db.matchCycle.create({
      data: { matchId, cycleNumber: 1 },
    });
    const innings = await db.innings.create({
      data: {
        matchCycleId: cycle.id,
        inningsNumber: 1,
        battingTeamId: demo.teamAId,
        bowlingTeamId: demo.teamBId,
      },
    });
    const { id: cricketOverId } = await db.cricketOver.create({
      data: { inningsId: innings.id, overNumber: 1 },
    });
    const ball = {
      matchId,
      cricketOverId,
      seq: 1,
      deliveryIndex: 1,
      strikerId: demo.teamA.players[0]!.id,
      nonStrikerId: demo.teamA.players[1]!.id,
      bowlerId: demo.teamB.players[0]!.id,
      batterRuns: 1,
      extraRuns: 0,
      totalRuns: 1,
      isLegal: true,
      scoreAfter: 1,
      wicketsAfter: 0,
      legalBallsAfter: 1,
    };
    const saved = await db.ball.create({ data: ball });
    await test("unique match sequence", async () => {
      await assert.rejects(
        db.ball.create({ data: { ...ball, deliveryIndex: 2 } }),
        { code: "P2002" },
      );
    });
    await test("immutable score, writable commentary", async () => {
      await assert.rejects(
        pool.query('UPDATE "Ball" SET "scoreAfter"=2 WHERE id=$1', [saved.id]),
        { code: "23514" },
      );
      await db.ball.update({
        where: { id: saved.id },
        data: { commentary: "Fixture" },
      });
    });
    await test("reject mismatched match ownership", async () => {
      const other = await db.match.create({
        data: { id: randomUUID(), ...teams, title: "Other", currentSeq: 1 },
      });
      await assert.rejects(
        pool.query(
          `INSERT INTO "Ball"
(id,"matchId","cricketOverId",seq,"deliveryIndex","strikerId","nonStrikerId","bowlerId","batterRuns","extraRuns","totalRuns","isLegal","scoreAfter","wicketsAfter","legalBallsAfter")
SELECT gen_random_uuid(),$1,"cricketOverId",seq,2,"strikerId","nonStrikerId","bowlerId",0,0,0,true,1,0,2 FROM "Ball" WHERE id=$2`,
          [other.id, saved.id],
        ),
        { code: "23514", message: "Invalid over or delivery order" },
      );
    });
    for (const [field, value] of [
      ["totalRuns", -1],
      ["legalBalls", 7],
      ["wickets", 11],
    ] as const) {
      await test("reject invalid " + field, async () => {
        await assert.rejects(
          pool.query(`UPDATE "CricketOver" SET "${field}"=$1 WHERE id=$2`, [
            value,
            cricketOverId,
          ]),
          { code: "23514" },
        );
      });
    }
    await test("foreign key", async () => {
      await assert.rejects(
        db.chatMessage.create({
          data: { matchId, userId: randomUUID(), text: "Fixture" },
        }),
        { code: "P2003" },
      );
    });
    await test("rollback", async () => {
      const id = randomUUID();
      await assert.rejects(
        db.$transaction(async (tx) => {
          await tx.chatMessage.create({
            data: { id, userId, matchId, text: "Fixture" },
          });
          throw Error("rollback marker");
        }),
        /rollback marker/,
      );
      assert.equal(await db.chatMessage.count({ where: { id } }), 0);
    });
    const predict = () =>
      db.prediction.create({
        data: { userId, cricketOverId, bucket: "ZERO_TO_FIVE" },
      });
    await test("concurrent prediction attempts", async () => {
      const results = await Promise.allSettled([predict(), predict()]);
      assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
      assert.equal(
        results.filter(
          (r) => r.status === "rejected" && r.reason.code === "P2002",
        ).length,
        1,
      );
      assert.equal(
        await db.prediction.count({ where: { userId, cricketOverId } }),
        1,
      );
    });
    await test("duplicate prediction", async () => {
      await assert.rejects(predict(), { code: "P2002" });
    });
    await test("completed match archive has stable cursor pages and excludes live cycles", async () => {
      await db.matchCycle.createMany({
        data: Array.from({ length: 11 }, (_, i) => ({
          matchId,
          cycleNumber: i + 2,
          status: "COMPLETED",
          endedAt: new Date(),
        })),
      });
      const first = await completedCycles(db, matchId);
      assert.deepEqual(
        first.matches.map((row) => row.cycleNumber),
        [12, 11, 10, 9, 8, 7, 6, 5, 4, 3],
      );
      assert.equal(first.nextCursor, 3);
      const last = await completedCycles(db, matchId, first.nextCursor!);
      assert.deepEqual(
        last.matches.map((row) => row.cycleNumber),
        [2],
      );
      assert.equal(last.nextCursor, null);
    });
    await liveIntegration(db, url, test);
    await predictionIntegration(db, test);
    await aiIntegration(db, test);
    await chatIntegration(db, test);
    console.log(passed, "database tests passed");
  } finally {
    await Promise.all([db.$disconnect(), pool.end()]);
  }
}

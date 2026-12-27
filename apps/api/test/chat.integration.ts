import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { WebSocket } from "ws";
import request from "supertest";
import { ChatEventSchema, ChatHistorySchema } from "@krikbuzz/shared";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
import { repository } from "../src/modules/auth/repository.js";
import { signAccessToken } from "../src/modules/auth/security.js";
import { attachHub } from "../src/realtime/hub.js";
import type { PrismaClient } from "../src/generated/prisma/client.js";

export async function chatIntegration(
  db: PrismaClient,
  test: (label: string, run: () => Promise<void>) => Promise<void>,
) {
  const config = envSchema.parse({
    NODE_ENV: "test",
    AUTH_ENABLED: "true",
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
  });
  const demo = await db.match.findUniqueOrThrow({ where: { id: "demo" } });
  const matchId = randomUUID();
  await db.match.create({
    data: {
      id: matchId,
      title: "Chat",
      teamAId: demo.teamAId,
      teamBId: demo.teamBId,
    },
  });
  const user = await db.user.create({
    data: {
      email: randomUUID() + "@example.invalid",
      name: "Test Fan",
      passwordHash: "disabled",
    },
  });
  const header = "Bearer " + signAccessToken(user.id, config);
  const server = createServer();
  const hub = attachHub(server, () => db, config.CLIENT_ORIGIN);
  let decision: "allow" | "reject" | "fail" = "allow";
  const app = createApp(
    config,
    undefined,
    undefined,
    repository(() => db),
    { db: () => db, publish: hub.publish, publishChat: hub.publishChat },
    async () => {
      if (decision === "fail") throw Error("Private error");
      return { allowed: decision === "allow" };
    },
  );
  server.on("request", app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const addr = server.address();
  assert(addr && typeof addr !== "string");
  const ws = new WebSocket(
    "ws://127.0.0.1:" + addr.port + "/ws?matchId=" + matchId,
  );
  const messages: unknown[] = [];
  ws.on("message", (raw) => {
    const event = JSON.parse(raw.toString());
    if (event.type === "chat") messages.push(event);
  });
  const path = "/api/matches/" + matchId + "/chat";
  const post = (text: string) =>
    request(app).post(path).set("Authorization", header).send({ text });
  try {
    await once(ws, "open");
    await test("guest read, authentication and bounded history", async () => {
      await request(app)
        .get(path)
        .expect(200, { messages: [], nextCursor: null });
      await request(app).post(path).send({ text: "hi" }).expect(401);
      await request(app)
        .get(path + "?limit=51")
        .expect(400);
      await request(app).get("/api/matches/missing/chat").expect(404);
    });
    await test("rejection and outages never persist or broadcast", async () => {
      decision = "reject";
      await post("fixture").expect(422);
      decision = "fail";
      await post("fixture").expect(503);
      await post(" ").expect(400);
      assert.equal(await db.chatMessage.count({ where: { matchId } }), 0);
      assert.equal(messages.length, 0);
    });
    await test("approved chat commits once, broadcasts and limits sixth attempt", async () => {
      decision = "allow";
      const first = await post("Amazing six!").expect(201);
      await post("Great match!").expect(201);
      await post("Another message").expect(429).expect("Retry-After", /\d+/);
      for (let i = 0; i < 100 && messages.length < 2; i++)
        await new Promise((r) => setTimeout(r, 10));
      assert.equal(messages.length, 2);
      const event = ChatEventSchema.parse(messages[0]);
      assert.equal(event.id, first.body.message.id);
      assert.equal(await db.chatMessage.count({ where: { matchId } }), 2);
      assert.equal(
        (await db.match.findUniqueOrThrow({ where: { id: matchId } }))
          .currentSeq,
        0,
      );
      const page = ChatHistorySchema.parse(
        (
          await request(app)
            .get(path + "?limit=1")
            .expect(200)
        ).body,
      );
      assert.equal(page.messages[0]?.text, "Great match!");
      const older = await request(app)
        .get(path + "?limit=1&before=" + page.nextCursor)
        .expect(200);
      assert.equal(older.body.messages[0].text, "Amazing six!");
      assert(!JSON.stringify(older.body).includes(user.email));
    });
  } finally {
    ws.terminate();
    hub.close();
    server.close();
  }
}

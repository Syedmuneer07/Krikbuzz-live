import { expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
const app = createApp(envSchema.parse({ LOG_LEVEL: "silent" }));
it("serves exact public health with request ID", async () => {
  const res = await request(app)
    .get("/api/health")
    .expect(200)
    .expect("X-Request-Id", /.+/);
  expect(res.body).toStrictEqual({ status: "ok" });
  expect(res.headers["x-powered-by"]).toBeUndefined();
});
it("leaves planned routes unavailable", async () => {
  await request(app)
    .get("/api/matches/demo/leaderboard")
    .expect(404)
    .expect("Content-Type", /json/);
});
it("sanitizes malformed JSON", async () => {
  const res = await request(app)
    .post("/api/auth/login")
    .type("json")
    .send('{"password":"secret"')
    .expect(400);
  expect(res.body).toStrictEqual({
    error: { code: "BAD_REQUEST", message: "Invalid request" },
  });
});
it("limits body size", async () => {
  await request(app)
    .post("/api/chat")
    .send({ text: "a".repeat(33000) })
    .expect(413);
});
it.each([
  { PORT: "65536" },
  { PORT: "1.2" },
  { AI_ENABLED: "yes" },
  { SIMULATOR_INTERVAL_MS: "0" },
  { CLIENT_ORIGIN: "*" },
])("rejects invalid config %j", (input) => {
  expect(envSchema.safeParse(input).success).toBe(false);
});
it("parses explicit booleans", () => {
  expect(
    envSchema.parse({ SIMULATOR_ENABLED: "false", REDIS_ENABLED: "true" }),
  ).toMatchObject({ SIMULATOR_ENABLED: false, REDIS_ENABLED: true });
});

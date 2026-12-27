import { randomBytes, randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
import type { Users } from "../src/modules/auth/repository.js";

it("restores a browser session and removes it on logout", async () => {
  const config = envSchema.parse({
    AUTH_ENABLED: "true",
    JWT_SECRET: randomBytes(32).toString("hex"),
    BCRYPT_ROUNDS: "10",
    LOG_LEVEL: "silent",
  });
  const user = {
    id: randomUUID(),
    name: "Test Fan",
    email: "fan@example.invalid",
    role: "FAN" as const,
  };
  const users: Users = {
    create: async () => user,
    byEmail: async () => null,
    byId: async (id) => (id === user.id ? user : null),
  };
  const agent = request.agent(createApp(config, undefined, undefined, users));
  await agent.get("/api/auth/session").expect(401);
  const signup = await agent
    .post("/api/auth/signup")
    .send({ name: user.name, email: user.email, password: "sample phrase" })
    .expect(201);
  expect(signup.headers["set-cookie"]?.[0]).toContain("HttpOnly");
  expect(signup.headers["set-cookie"]?.[0]).toContain("SameSite=Strict");
  const restored = await agent.get("/api/auth/session").expect(200);
  expect(restored.body).toEqual(signup.body);
  await agent.post("/api/auth/logout").expect(403);
  await agent
    .post("/api/auth/logout")
    .set("X-Krikbuzz-Session", "logout")
    .expect(204);
  await agent.get("/api/auth/session").expect(401);
});
it("starts Google OAuth with PKCE and rejects an invalid callback", async () => {
  const config = envSchema.parse({
    AUTH_ENABLED: "true",
    JWT_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
    GOOGLE_CLIENT_ID: "fixture",
    GOOGLE_CLIENT_SECRET: "fixture",
  });
  const agent = request.agent(createApp(config));
  const response = await agent.get("/api/auth/google").expect(303);
  const target = new URL(response.headers.location ?? "");
  expect(target.origin).toBe("https://accounts.google.com");
  expect(target.searchParams.get("code_challenge_method")).toBe("S256");
  expect(target.searchParams.get("redirect_uri")).toBe(
    "http://localhost:5173/api/auth/google/callback",
  );
  await agent
    .get("/api/auth/google/callback?code=fixture&state=wrong")
    .expect(303)
    .expect("Location", "/login?google=failed");
});

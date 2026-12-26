import { randomBytes, randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import request from "supertest";
import express from "express";
import jwt from "jsonwebtoken";
import { AuthResponseSchema } from "@krikbuzz/shared";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
import { duplicate, type Users } from "../src/modules/auth/repository.js";
import {
  signAccessToken,
  verifyAccessToken,
  hashPassword,
  verifyPassword,
} from "../src/modules/auth/security.js";
import { authenticate, authorize } from "../src/modules/auth/routes.js";
import { authService } from "../src/modules/auth/service.js";

const secret = randomBytes(32);
const env = {
  NODE_ENV: "test",
  AUTH_ENABLED: "true",
  JWT_SECRET: secret.toString("hex"),
  BCRYPT_ROUNDS: "10",
  LOG_LEVEL: "silent",
};
const config = envSchema.parse(env);
const id = randomUUID();
const password = "  a long passphrase  ";
const email = "fan@example.invalid";
const input = { email, password, name: "  क्रिकेट Fan  " };
const signup = "/api/auth/signup",
  login = "/api/auth/login",
  me = "/api/auth/me";
function setup(extra: Record<string, string> = {}) {
  let row: Awaited<ReturnType<Users["byEmail"]>> = null;
  const users: Users = {
    async create(data) {
      if (row) throw duplicate();
      row = { id, ...data };
      return row;
    },
    async byEmail(key) {
      return row?.email === key ? row : null;
    },
    async byId(key) {
      return row?.id === key ? row : null;
    },
  };
  const app = createApp(
    envSchema.parse({ ...env, ...extra }),
    undefined,
    undefined,
    users,
  );
  return { app, users, row: () => row };
}
describe("signup", () => {
  it("creates a normalized fan with a salted password and exact public response", async () => {
    const { app, row } = setup();
    const res = await request(app)
      .post(signup)
      .send({ ...input, email: " FAN@example.invalid " })
      .expect(201)
      .expect("Cache-Control", "no-store");
    expect(AuthResponseSchema.safeParse(res.body).success).toBe(true);
    expect(res.body.user).toEqual({
      id,
      email,
      name: input.name.trim(),
      role: "fan",
    });
    expect(row()?.role).toBe("FAN");
    const hash = row()?.passwordHash ?? "";
    expect(hash !== password && (await verifyPassword(password, hash))).toBe(
      true,
    );
    expect(await verifyPassword(password.trim(), hash)).toBe(false);
    expect((await hashPassword(password, 10)) !== hash).toBe(true);
  });
  it.each([email, email.toUpperCase()])("conflict %s", async (key) => {
    const { app } = setup();
    await request(app).post(signup).send(input).expect(201);
    const res = await request(app)
      .post(signup)
      .send({ ...input, email: key })
      .expect(409);
    expect(res.body.error.code).toBe("EMAIL_ALREADY_EXISTS");
  });
  it.each([
    {},
    { ...input, email: "invalid" },
    { ...input, password: "short" },
    { ...input, password: "😄".repeat(19) },
    { ...input, name: "   " },
    { ...input, name: "Test\n" },
    { ...input, password: "abc\0defgh" },
    ...["role", "points", "permissions", "isAdmin", "passwordHash"].map(
      (key) => ({ ...input, [key]: "admin" }),
    ),
  ])("rejects unsafe input %#", async (data) => {
    const { app, row } = setup();
    await request(app).post(signup).send(data).expect(400);
    expect(row()).toBeNull();
  });
});
describe("login", () => {
  it("normalizes email and returns a fresh session with no hash", async () => {
    const { app } = setup();
    await request(app).post(signup).send(input).expect(201);
    const res = await request(app)
      .post(login)
      .send({ email: " FAN@example.invalid ", password })
      .expect(200);
    expect(AuthResponseSchema.safeParse(res.body).success).toBe(true);
    await request(app)
      .get(me)
      .set("Authorization", "Bearer " + res.body.token)
      .expect(200, { user: res.body.user });
  });
  it("gives the same error for wrong password and unknown account", async () => {
    const { app } = setup();
    await request(app).post(signup).send(input).expect(201);
    for (const key of [email, "unknown@example.invalid"])
      await request(app)
        .post(login)
        .send({ email: key, password: "wrong" })
        .expect(401, {
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Invalid email or password.",
          },
        });
  });
  it("rejects missing credentials", async () => {
    await request(setup().app).post(login).send({}).expect(400);
  });
  it("counts failures but refunds successful logins", async () => {
    const { app } = setup({ LOGIN_LIMIT: "1" });
    await request(app).post(signup).send(input).expect(201);
    for (let i = 0; i < 2; i++)
      await request(app).post(login).send({ email, password }).expect(200);
    await request(app)
      .post(login)
      .send({ email, password: "wrong" })
      .expect(401);
    await request(app)
      .post(login)
      .send({ email, password })
      .expect(429)
      .expect("Retry-After", /\d+/);
  });
  it("limits signup separately", async () => {
    const { app } = setup({ SIGNUP_LIMIT: "1" });
    await request(app)
      .post(signup)
      .set("X-Forwarded-For", "192.0.2.1")
      .send({})
      .expect(400);
    await request(app)
      .post(signup)
      .set("X-Forwarded-For", "192.0.2.2")
      .send({})
      .expect(429);
    await request(app).post(login).send({}).expect(400);
  });
});
describe("tokens", () => {
  it("verifies the subject and unique token identifiers", () => {
    const value = signAccessToken(id, config);
    expect(verifyAccessToken(value, config)).toBe(id);
    expect(value !== signAccessToken(id, config)).toBe(true);
  });
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: "krikbuzz-api",
    aud: "krikbuzz-web",
    iat: now,
    exp: now + 600,
    sub: id,
    jti: randomUUID(),
  };
  it.each([
    { exp: now - 1 },
    { iss: "other" },
    { aud: "other" },
    { sub: "invalid" },
    { role: "admin" },
    { jti: undefined },
    { iat: now + 20 },
  ])("rejects invalid claims %#", async (patch) => {
    const value = jwt.sign({ ...claims, ...patch }, secret);
    await request(setup().app)
      .get(me)
      .set("Authorization", "Bearer " + value)
      .expect(401);
    expect(() => verifyAccessToken(value, config)).toThrow();
  });
  it("rejects a different algorithm and tampering", () => {
    for (const value of [
      jwt.sign(claims, secret, { algorithm: "HS384" }),
      signAccessToken(id, config) + "x",
    ])
      expect(() => verifyAccessToken(value, config)).toThrow();
  });
});
describe("protection", () => {
  it.each(["", "Basic abc", "Bearer x", "Bearer  a.b.c", "Bearer a.b.c extra"])(
    "rejects malformed credentials %#",
    async (header) => {
      await request(setup().app)
        .get(me)
        .set("Authorization", header)
        .expect(401);
    },
  );
  it("rejects deleted users", async () => {
    await request(setup().app)
      .get(me)
      .set("Authorization", "Bearer " + signAccessToken(id, config))
      .expect(401);
  });
  it("reads role changes on every request", async () => {
    const { users, app } = setup();
    let role: "FAN" | "ADMIN" = "FAN";
    users.byId = async () => ({ id, email, name: "Test Fan", role });
    const isolated = express();
    isolated.get(
      "/restricted",
      authenticate(authService(config, users)),
      authorize("admin"),
      (_req, res) => res.sendStatus(204),
    );
    isolated.get("/missing", authorize("admin"), (_req, res) =>
      res.sendStatus(204),
    );
    const handle: express.ErrorRequestHandler = (err, _req, res, _next) => {
      if (res.headersSent) return _next(err);
      res.sendStatus(err.status);
    };
    isolated.use(handle);
    const header = "Bearer " + signAccessToken(id, config);
    await request(isolated).get("/missing").expect(401);
    await request(isolated)
      .get("/restricted")
      .set("Authorization", header)
      .expect(403);
    role = "ADMIN";
    await request(isolated)
      .get("/restricted")
      .set("Authorization", header)
      .expect(204);
    const res = await request(app)
      .get(me)
      .set("Authorization", header)
      .expect(200);
    expect(res.body.user.role).toBe("admin");
  });
  it("fails closed when disabled", async () => {
    const { app } = setup({ AUTH_ENABLED: "false" });
    await request(app).post(signup).send(input).expect(503);
    await request(app)
      .get(me)
      .set("Authorization", "Bearer " + signAccessToken(id, config))
      .expect(503);
    await request(app).get("/api/health").expect(200, { status: "ok" });
  });
  it("does not misclassify database failure", async () => {
    const { app, users } = setup();
    users.byId = async () => {
      throw Error("private details");
    };
    await request(app)
      .get(me)
      .set("Authorization", "Bearer " + signAccessToken(id, config))
      .expect(503, {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Authentication temporarily unavailable.",
        },
      });
  });
  it.each([
    { JWT_SECRET: "" },
    { JWT_SECRET: "a".repeat(64) },
    { JWT_SECRET: "replace-me" },
    {
      JWT_SECRET: Buffer.from(Array.from({ length: 32 }, (_, i) => i)).toString(
        "hex",
      ),
    },
    { JWT_EXPIRES_IN: "0d" },
    { JWT_EXPIRES_IN: "12" },
    { BCRYPT_ROUNDS: "4" },
    { BCRYPT_ROUNDS: "16" },
    { NODE_ENV: "production", AUTH_ENABLED: "false" },
  ])("rejects unsafe configuration %#", (patch) => {
    expect(envSchema.safeParse({ ...env, ...patch }).success).toBe(false);
  });
});

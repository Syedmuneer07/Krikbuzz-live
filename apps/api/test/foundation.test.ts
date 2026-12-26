import { expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { envSchema } from "../src/env.js";
import { verifiedTarget } from "../src/lib/database-config.js";
import {
  toDbRole,
  toPublicRole,
  toDbBucket,
  toPublicBucket,
} from "../src/lib/mappings.js";

it.each([
  ["fan", "FAN"],
  ["admin", "ADMIN"],
])("maps role %s", (api, db) => {
  expect(toDbRole(api)).toBe(db);
  expect(toPublicRole(db)).toBe(api);
});
it.each([
  ["0-5", "ZERO_TO_FIVE"],
  ["6-10", "SIX_TO_TEN"],
  ["11+", "ELEVEN_PLUS"],
])("maps bucket %s", (api, db) => {
  expect(toDbBucket(api)).toBe(db);
  expect(toPublicBucket(db)).toBe(api);
});
it("rejects unknown public and internal values", () => {
  for (const map of [toDbRole, toDbBucket, toPublicRole, toPublicBucket])
    expect(() => map("unexpected")).toThrow();
});
it.each([
  { DATABASE_ENABLED: "true" },
  { DATABASE_ENABLED: "1" },
  { DATABASE_POOL_MAX: "0" },
  { DATABASE_POOL_MAX: "21" },
  { DATABASE_URL: "invalid" },
  { DIRECT_URL: "invalid" },
])("rejects invalid settings %j", (input) => {
  expect(envSchema.safeParse(input).success).toBe(false);
});
it("requires explicit tooling targets", () => {
  expect(() => verifiedTarget({})).toThrow("DIRECT_URL");
  expect(() => verifiedTarget({}, true)).toThrow("TEST_DATABASE_URL");
});
it("prevents shared or production test targets", () => {
  const url = "postgresql://example:placeholder@localhost/app_test";
  const env = { TEST_DATABASE_URL: url, TEST_DATABASE_HOST: "localhost" };
  expect(() => verifiedTarget({ ...env, DATABASE_URL: url }, true)).toThrow();
  expect(() =>
    verifiedTarget({ ...env, NODE_ENV: "production" }, true),
  ).toThrow();
});
const config = envSchema.parse({ LOG_LEVEL: "silent" });
it("reports successful database probe", async () => {
  const app = createApp(config, undefined, async () => {});
  await request(app)
    .get("/api/ready")
    .expect(200, { status: "ready", database: "connected" });
});
it("hides probe errors and keeps liveness independent", async () => {
  const app = createApp(config, undefined, async () => {
    throw Error("private");
  });
  await request(app)
    .get("/api/ready")
    .expect(503, { status: "not_ready", database: "disconnected" });
  await request(app).get("/api/health").expect(200, { status: "ok" });
});
it("reports disabled database safely", async () => {
  await request(createApp(config))
    .get("/api/ready")
    .expect(503, { status: "not_ready", database: "disconnected" });
});

it("requires TLS and canonical pooler selection for Neon", () => {
  const direct =
    "postgresql://example:placeholder@ep-fixture.example.neon.tech/dev";
  const pooled = direct.replace("ep-fixture.", "ep-fixture-pooler.");
  const params = "?sslmode=require&channel_binding=require";
  const valid = {
    DATABASE_URL: pooled + params,
    DIRECT_URL: direct + params,
    DATABASE_ENABLED: "true",
  };
  expect(envSchema.parse(valid).DATABASE_POOL_MAX).toBe(3);
  for (const url of [
    direct + params,
    pooled,
    pooled + "?sslmode=disable",
    pooled + params + "&sslmode=disable",
  ]) {
    expect(envSchema.safeParse({ ...valid, DATABASE_URL: url }).success).toBe(
      false,
    );
  }
  expect(
    envSchema.safeParse({ ...valid, DIRECT_URL: pooled + params }).success,
  ).toBe(false);
});
it("rejects wrong host even with a test database name", () => {
  expect(() =>
    verifiedTarget(
      {
        TEST_DATABASE_URL:
          "postgresql://example:placeholder@localhost/app_test",
        TEST_DATABASE_HOST: "other",
      },
      true,
    ),
  ).toThrow();
});

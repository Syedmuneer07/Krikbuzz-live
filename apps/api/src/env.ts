import { z } from "zod";
import { optionalUrl, directHost } from "./lib/database-config.js";
import { DEMO_MATCH_ID } from "@krikbuzz/shared";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

const flag = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");
const positive = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  .pipe(z.int().positive());
const optional = z.string().optional();
export const envSchema = z
  .object({
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: positive.pipe(z.number().max(65535)).default(5000),
    CLIENT_ORIGIN: z
      .url({ protocol: /^https?$/ })
      .refine((v) => URL.parse(v)?.origin === v)
      .default("http://localhost:5173"),
    LOG_LEVEL: z
      .enum(["silent", "fatal", "error", "warn", "info", "debug", "trace"])
      .default("info"),
    DATABASE_URL: optionalUrl.refine((v) => {
      const u = v ? URL.parse(v) : null;
      return (
        !u || !u.hostname.endsWith(".neon.tech") || directHost(u) !== u.hostname
      );
    }),
    DIRECT_URL: optionalUrl.refine((v) => {
      const u = v ? URL.parse(v) : null;
      return !u || directHost(u) === u.hostname;
    }),
    DATABASE_ENABLED: flag,
    DATABASE_POOL_MAX: positive.pipe(z.number().max(20)).default(3),

    AUTH_ENABLED: flag,
    JWT_SECRET: optional,
    GOOGLE_CLIENT_ID: optional,
    GOOGLE_CLIENT_SECRET: optional,
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^[1-9]\d{0,5}[smhd]$/)
      .transform(
        (v) =>
          Number(v.slice(0, -1)) *
          (v.endsWith("d")
            ? 86400
            : v.endsWith("h")
              ? 3600
              : v.endsWith("m")
                ? 60
                : 1),
      )
      .pipe(z.int().min(60).max(604800))
      .default(86400),
    BCRYPT_ROUNDS: positive.pipe(z.number().min(10).max(14)).default(12),
    SIGNUP_LIMIT: positive.pipe(z.number().max(1000)).default(15),
    LOGIN_LIMIT: positive.pipe(z.number().max(1000)).default(10),
    SIMULATOR_ENABLED: flag,
    SIMULATOR_INTERVAL_MS: positive.pipe(z.number().max(3000)).default(2000),
    DEMO_MATCH_ID: z.literal(DEMO_MATCH_ID).default(DEMO_MATCH_ID),
    REDIS_ENABLED: flag,
    REDIS_URL: optional,
    AI_ENABLED: flag,
    AI_TIMEOUT_MS: positive.pipe(z.number().min(100).max(20000)).default(4500),
    AI_CONCURRENCY: positive.pipe(z.number().max(4)).default(1),
    ASK_LIMIT: positive.pipe(z.number().max(100)).default(15),
    AI_PROVIDER: optional,
    AI_API_KEY: optional,
    AI_MODEL: optional,
  })
  .refine(
    (c) =>
      !c.AI_ENABLED ||
      (c.AI_PROVIDER === "groq" &&
        !!c.AI_API_KEY?.trim() &&
        !!c.AI_MODEL?.trim()),
    { path: ["AI_PROVIDER"] },
  )
  .refine(
    (c) =>
      c.NODE_ENV !== "production" || (c.AUTH_ENABLED && c.DATABASE_ENABLED),
    { path: ["AUTH_ENABLED"] },
  )
  .refine(
    (c) => {
      if (!c.AUTH_ENABLED) return true;
      const key = c.JWT_SECRET ?? "";
      const bytes = Buffer.from(key, "hex");
      const differences = bytes
        .subarray(1)
        .map((byte, i) => byte - (bytes[i] ?? 0));
      return (
        /^[a-f\d]{64}$/i.test(key) &&
        new Set(bytes).size >= 20 &&
        new Set(differences).size >= 12
      );
    },
    { path: ["JWT_SECRET"] },
  )
  .refine(
    (c) => !!c.GOOGLE_CLIENT_ID?.trim() === !!c.GOOGLE_CLIENT_SECRET?.trim(),
    { path: ["GOOGLE_CLIENT_ID"] },
  )
  .refine((c) => !c.DATABASE_ENABLED || !!c.DATABASE_URL, {
    path: ["DATABASE_URL"],
  });
export type Config = z.infer<typeof envSchema>;
export function loadConfig() {
  const file = new URL("../.env", import.meta.url);
  if (existsSync(file)) loadEnvFile(file);
  const result = envSchema.safeParse({
    ...process.env,
    ...(process.argv.includes("--production")
      ? { NODE_ENV: "production" }
      : {}),
  });
  if (!result.success)
    throw new Error(
      "Invalid configuration fields " +
        result.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  return result.data;
}

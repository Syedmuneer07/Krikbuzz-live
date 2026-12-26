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
    JWT_SECRET: optional,
    JWT_EXPIRES_IN: optional,
    SIMULATOR_ENABLED: flag,
    SIMULATOR_INTERVAL_MS: positive.pipe(z.number().max(3000)).default(2000),
    DEMO_MATCH_ID: z.literal(DEMO_MATCH_ID).default(DEMO_MATCH_ID),
    REDIS_ENABLED: flag,
    REDIS_URL: optional,
    AI_ENABLED: flag,
    AI_PROVIDER: optional,
    AI_API_KEY: optional,
    AI_MODEL: optional,
  })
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

import { randomUUID } from "node:crypto";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { PasswordSchema } from "@krikbuzz/shared";
import type { Config } from "../../env.js";

export function hashPassword(password: string, rounds = 12) {
  return bcrypt.hash(PasswordSchema.parse(password), rounds);
}
export function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(PasswordSchema.parse(password), hash);
}
const issuer = "krikbuzz-api",
  audience = "krikbuzz-web";
const claims = z.strictObject({
  sub: z.uuid(),
  jti: z.uuid(),
  iss: z.literal(issuer),
  aud: z.literal(audience),
  iat: z.int().positive(),
  exp: z.int().positive(),
});
function key(config: Config) {
  if (!config.AUTH_ENABLED || !config.JWT_SECRET)
    throw Error("Authentication unavailable");
  return Buffer.from(config.JWT_SECRET, "hex");
}
export function signAccessToken(id: string, config: Config) {
  return jwt.sign({}, key(config), {
    algorithm: "HS256",
    subject: z.uuid().parse(id),
    expiresIn: config.JWT_EXPIRES_IN,
    issuer,
    audience,
    jwtid: randomUUID(),
  });
}
export function verifyAccessToken(token: string, config: Config) {
  const payload = claims.parse(
    jwt.verify(token, key(config), { algorithms: ["HS256"], issuer, audience }),
  );
  if (
    payload.iat > Math.floor(Date.now() / 1000) ||
    payload.exp <= payload.iat ||
    payload.exp - payload.iat > config.JWT_EXPIRES_IN
  )
    throw Error("Invalid token lifetime");
  return payload.sub;
}

import { z } from "zod";
import type {
  UserRole as PublicRole,
  PredictionBucket as PublicBucket,
} from "@krikbuzz/shared";
import { UserRole, PredictionBucket } from "../generated/prisma/enums.js";

const roles = { fan: "FAN", admin: "ADMIN" } satisfies Record<
  PublicRole,
  UserRole
>;
const buckets = {
  "0-5": "ZERO_TO_FIVE",
  "6-10": "SIX_TO_TEN",
  "11+": "ELEVEN_PLUS",
} satisfies Record<PublicBucket, PredictionBucket>;
export function toDbRole(value: unknown) {
  return roles[z.enum(["fan", "admin"]).parse(value)];
}
export function toPublicRole(value: unknown): PublicRole {
  return z.enum(UserRole).parse(value) === "ADMIN" ? "admin" : "fan";
}
export function toDbBucket(value: unknown) {
  return buckets[z.enum(["0-5", "6-10", "11+"]).parse(value)];
}
export function toPublicBucket(value: unknown): PublicBucket {
  const values = {
    ZERO_TO_FIVE: "0-5",
    SIX_TO_TEN: "6-10",
    ELEVEN_PLUS: "11+",
  } as const;
  return values[z.enum(PredictionBucket).parse(value)];
}

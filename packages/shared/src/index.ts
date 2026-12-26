import { z } from "zod";
export const DEMO_MATCH_ID = "demo";
export const HEALTH_PATH = "/api/health";
export type UserRole = "fan" | "admin";
export type PredictionBucket = "0-5" | "6-10" | "11+";
export const HealthResponseSchema = z.strictObject({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type ApiErrorResponse = { error: { code: string; message: string } };

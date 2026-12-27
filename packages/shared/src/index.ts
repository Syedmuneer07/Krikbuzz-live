import { z } from "zod";
export const DEMO_MATCH_ID = "demo";
export const HEALTH_PATH = "/api/health";
export type UserRole = "fan" | "admin";
export * from "./predictions.js";
export const HealthResponseSchema = z.strictObject({ status: z.literal("ok") });
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type ApiErrorResponse = { error: { code: string; message: string } };

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address."));
const name = z
  .string()
  .regex(/^[^\p{Cc}]*$/u, "Remove control characters.")
  .trim()
  .min(2, "Enter at least two characters.")
  .max(80);
export const PasswordSchema = z
  .string()
  .min(1, "Enter your password.")
  .refine(
    (p) => !p.includes("\0") && new TextEncoder().encode(p).length <= 72,
    "Use at most 72 UTF-8 bytes and no null characters.",
  );
export const SignupSchema = z.strictObject({
  name,
  email,
  password: PasswordSchema.refine(
    (p) => Array.from(p).length >= 8,
    "Use at least eight characters.",
  ),
});
export const LoginSchema = z.strictObject({ email, password: PasswordSchema });
export const PublicUserSchema = z.strictObject({
  id: z.uuid(),
  name,
  email,
  role: z.enum(["fan", "admin"]),
});
export const AuthResponseSchema = z.strictObject({
  token: z.string().min(1),
  user: PublicUserSchema,
});
export const MeSchema = z.strictObject({ user: PublicUserSchema });
export type SignupRequest = z.infer<typeof SignupSchema>;
export type LoginRequest = z.infer<typeof LoginSchema>;
export type PublicUser = z.infer<typeof PublicUserSchema>;
export type AuthenticatedUser = PublicUser;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export * from "./match.js";

export * from "./ai.js";

export * from "./chat.js";
export * from "./archive.js";

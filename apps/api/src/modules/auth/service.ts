import { randomBytes } from "node:crypto";
import {
  PublicUserSchema,
  type LoginRequest,
  type SignupRequest,
  type PublicUser,
} from "@krikbuzz/shared";
import type { Config } from "../../env.js";
import { toPublicRole } from "../../lib/mappings.js";
import {
  AuthError,
  unauthorized,
  unavailable,
  type Users,
} from "./repository.js";
import {
  hashPassword,
  verifyPassword,
  signAccessToken,
  verifyAccessToken,
} from "./security.js";

async function query<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (e) {
    if (e instanceof AuthError) throw e;
    throw unavailable();
  }
}
function publicUser({
  id,
  email,
  name,
  role,
}: Awaited<ReturnType<Users["create"]>>) {
  return PublicUserSchema.parse({ id, email, name, role: toPublicRole(role) });
}
export function authService(config: Config, users: Users) {
  let dummy: Promise<string> | undefined;
  function ensureEnabled() {
    if (!config.AUTH_ENABLED) throw unavailable();
  }
  function session(user: PublicUser) {
    return { user, token: signAccessToken(user.id, config) };
  }
  return {
    async signup({ email, name, password }: SignupRequest) {
      ensureEnabled();
      const passwordHash = await hashPassword(password, config.BCRYPT_ROUNDS);
      const row = await query(() =>
        users.create({ email, name, passwordHash, role: "FAN" }),
      );
      return session(publicUser(row));
    },
    async login({ email, password }: LoginRequest) {
      ensureEnabled();
      // Both account paths pay the same one-time initialization cost.
      dummy ??= hashPassword(
        randomBytes(32).toString("hex"),
        config.BCRYPT_ROUNDS,
      );
      const [row, fallback] = await Promise.all([
        query(() => users.byEmail(email)),
        dummy,
      ]);
      const matches = await verifyPassword(
        password,
        row?.passwordHash && row.passwordHash !== "google-only"
          ? row.passwordHash
          : fallback,
      );
      if (!row || row.passwordHash === "google-only" || !matches)
        throw new AuthError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password.",
        );
      return session(publicUser(row));
    },
    async current(token: string) {
      ensureEnabled();
      let id: string;
      try {
        id = verifyAccessToken(token, config);
      } catch {
        throw unauthorized();
      }
      const row = await query(() => users.byId(id));
      if (!row) throw unauthorized();
      return publicUser(row);
    },
  };
}
export type AuthService = ReturnType<typeof authService>;

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Config } from "../../env.js";
import { Prisma, type PrismaClient } from "../../generated/prisma/client.js";
import type { Router } from "express";
import { toPublicRole } from "../../lib/mappings.js";
import { signAccessToken } from "./security.js";
import { cookieValue, sessionCookie } from "./session.js";

const path = "/api/auth/google";
const profileSchema = z.object({
  sub: z.string().min(1).max(255),
  email: z.email().max(254),
  email_verified: z.literal(true),
  name: z.string().optional(),
});
export async function googleAccount(
  db: PrismaClient,
  profile: z.infer<typeof profileSchema>,
) {
  const where = { googleSubject: profile.sub };
  const select = { id: true, email: true, name: true, role: true };
  const existing = await db.user.findUnique({ where, select });
  if (existing) return existing;
  const name = Array.from((profile.name ?? "").replace(/[\p{Cc}]/gu, "").trim())
    .slice(0, 80)
    .join("");
  try {
    return await db.user.create({
      data: {
        googleSubject: profile.sub,
        email: profile.email.toLowerCase(),
        name: name.length >= 2 ? name : "Cricket Fan",
        passwordHash: "google-only",
        role: "FAN",
      },
      select,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      return db.user.findUnique({ where, select });
    throw error;
  }
}
export function googleRoutes(
  router: Router,
  config: Config,
  db: () => PrismaClient,
) {
  const enabled = !!(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET);
  const origin = config.CLIENT_ORIGIN;
  const redirectUri = origin + path + "/callback";
  const options = {
    httpOnly: true,
    secure: origin.startsWith("https:"),
    sameSite: "lax" as const,
    path,
  };
  router.get("/methods", (_req, res) => res.json({ google: enabled }));
  router.get("/google", (_req, res) => {
    if (!enabled) return res.redirect(303, "/login?google=unavailable");
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(32).toString("base64url");
    res.cookie("krikbuzz_google", state + "." + verifier, {
      ...options,
      maxAge: 600000,
    });
    const params = new URLSearchParams({
      client_id: config.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
    });
    res.redirect(303, "https://accounts.google.com/o/oauth2/v2/auth?" + params);
  });
  router.get("/google/callback", async (req, res) => {
    const [state, verifier] =
      cookieValue(req, "krikbuzz_google")?.split(".") ?? [];
    res.clearCookie("krikbuzz_google", options);
    if (
      !enabled ||
      !state ||
      !verifier ||
      req.query.state !== state ||
      typeof req.query.code !== "string"
    )
      return res.redirect(303, "/login?google=failed");
    try {
      const signal = AbortSignal.timeout(8000);
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        signal,
        redirect: "error",
        body: new URLSearchParams({
          code: req.query.code,
          client_id: config.GOOGLE_CLIENT_ID!,
          client_secret: config.GOOGLE_CLIENT_SECRET!,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
          code_verifier: verifier,
        }),
      });
      if (!response.ok) throw Error();
      const token = z
        .object({ access_token: z.string().min(1) })
        .parse(await response.json());
      const identity = await fetch(
        "https://openidconnect.googleapis.com/v1/userinfo",
        {
          signal,
          redirect: "error",
          headers: { Authorization: "Bearer " + token.access_token },
        },
      );
      if (!identity.ok) throw Error();
      const user = await googleAccount(
        db(),
        profileSchema.parse(await identity.json()),
      );
      if (!user) return res.redirect(303, "/login?google=conflict");
      sessionCookie(res, config, {
        token: signAccessToken(user.id, config),
        user: { ...user, role: toPublicRole(user.role) },
      });
      res.redirect(303, "/");
    } catch {
      res.redirect(303, "/login?google=failed");
    }
  });
}

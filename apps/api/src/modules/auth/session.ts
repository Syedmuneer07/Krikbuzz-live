import type { Request, Response } from "express";
import type { AuthResponse } from "@krikbuzz/shared";
import type { Config } from "../../env.js";

export function cookieValue(req: Request, name: string) {
  return req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + "="))
    ?.slice(name.length + 1);
}
export function sessionOptions(config: Config) {
  return {
    httpOnly: true,
    secure:
      config.NODE_ENV === "production" ||
      config.CLIENT_ORIGIN.startsWith("https:"),
    sameSite: "strict" as const,
    path: "/api/auth",
  };
}
export const sessionName = "krikbuzz_session";
export function sessionCookie(
  res: Response,
  config: Config,
  session: AuthResponse,
) {
  res.cookie(sessionName, session.token, {
    ...sessionOptions(config),
    maxAge: config.JWT_EXPIRES_IN * 1000,
  });
  return session;
}

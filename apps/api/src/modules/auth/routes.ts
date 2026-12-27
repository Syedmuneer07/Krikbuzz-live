import { googleRoutes } from "./google.js";
import {
  cookieValue,
  sessionCookie,
  sessionName,
  sessionOptions,
} from "./session.js";
import type { PrismaClient } from "../../generated/prisma/client.js";
import { Router, type RequestHandler } from "express";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import {
  SignupSchema,
  LoginSchema,
  type AuthenticatedUser,
  type UserRole,
} from "@krikbuzz/shared";
import type { Config } from "../../env.js";
import { AuthError, unauthorized, unavailable } from "./repository.js";
import type { AuthService } from "./service.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: AuthenticatedUser;
  }
}
export function authenticate(auth: AuthService): RequestHandler {
  return async (req, _res, next) => {
    const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(
      req.headers.authorization ?? "",
    )?.[1];
    if (!token || req.headersDistinct.authorization?.length !== 1)
      throw unauthorized();
    req.user = await auth.current(token);
    next();
  };
}
export function authorize(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role))
      throw new AuthError(403, "FORBIDDEN", "Insufficient permissions.");
    next();
  };
}
function limiter(limit: number, skipSuccessfulRequests = false) {
  return rateLimit({
    keyGenerator: (req) =>
      ipKeyGenerator(req.ip ?? req.socket.remoteAddress ?? "unknown"),
    windowMs: 900000,
    limit,
    skipSuccessfulRequests,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) =>
      next(
        new AuthError(
          429,
          "RATE_LIMIT_EXCEEDED",
          "Too many attempts. Please try again later.",
        ),
      ),
  });
}
export function authRoutes(
  config: Config,
  auth: AuthService,
  db: () => PrismaClient,
) {
  const router = Router();
  router.use((_req, _res, next) => {
    if (!config.AUTH_ENABLED) throw unavailable();
    next();
  });
  router.post("/signup", limiter(config.SIGNUP_LIMIT), async (req, res) => {
    const input = SignupSchema.safeParse(req.body);
    if (!input.success)
      throw invalid(
        input.error.issues[0]?.path[0],
        input.error.issues[0]?.message,
      );
    res
      .status(201)
      .json(sessionCookie(res, config, await auth.signup(input.data)));
  });
  router.post("/login", limiter(config.LOGIN_LIMIT, true), async (req, res) => {
    const input = LoginSchema.safeParse(req.body);
    if (!input.success)
      throw invalid(
        input.error.issues[0]?.path[0],
        input.error.issues[0]?.message,
      );
    res.json(sessionCookie(res, config, await auth.login(input.data)));
  });
  googleRoutes(router, config, db);
  router.get("/session", async (req, res) => {
    const token = cookieValue(req, sessionName);
    if (!token) throw unauthorized();
    res.json({ token, user: await auth.current(token) });
  });
  router.post("/logout", (req, res) => {
    if (req.headers["x-krikbuzz-session"] !== "logout")
      return res.sendStatus(403);
    res.clearCookie(sessionName, sessionOptions(config)).sendStatus(204);
  });
  router.get("/me", authenticate(auth), (req, res) =>
    res.json({ user: req.user }),
  );
  return router;
}
function invalid(field: PropertyKey | undefined, message?: string) {
  return new AuthError(
    400,
    "VALIDATION_ERROR",
    field ? String(field) + ": " + message : "Invalid or unexpected fields.",
  );
}

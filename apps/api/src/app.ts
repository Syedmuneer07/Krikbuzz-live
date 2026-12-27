import { groq } from "./ai/provider.js";
import { matchRoutes, type Feed } from "./matches/routes.js";
import express, { type ErrorRequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { extname, join } from "node:path";
import helmet from "helmet";
import cors from "cors";
import { pino } from "pino";
import { pinoHttp } from "pino-http";
import {
  HEALTH_PATH,
  type HealthResponse,
  type ApiErrorResponse,
} from "@krikbuzz/shared";
import type { Config } from "./env.js";
import { database, probe } from "./lib/prisma.js";
import { authService } from "./modules/auth/service.js";
import { authRoutes } from "./modules/auth/routes.js";
import { AuthError, repository } from "./modules/auth/repository.js";

const web = fileURLToPath(new URL("../../web/dist/", import.meta.url));
export function createLogger(config: Config) {
  return pino({
    level: config.LOG_LEVEL,
    redact: {
      remove: true,
      paths: [
        "authorization",
        "cookie",
        "password",
        "passwordHash",
        "*.passwordHash",
        "JWT_SECRET",
        "DATABASE_URL",
        "DIRECT_URL",
        "token",
        "apiKey",
        "AI_API_KEY",
        "*.password",
        "*.token",
        "*.apiKey",
        "req.headers",
        "res.headers",
      ],
    },
  });
}
function failure(code: string, message: string): ApiErrorResponse {
  return { error: { code, message } };
}
const errors: ErrorRequestHandler = (err: unknown, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof AuthError) {
    if (err.status === 401) res.set("WWW-Authenticate", "Bearer");
    return res.status(err.status).json(failure(err.code, err.message));
  }
  const status =
    typeof err === "object" && err && "status" in err ? err.status : 500;
  if (status === 400)
    return res.status(400).json(failure("BAD_REQUEST", "Invalid request"));
  if (status === 413)
    return res.status(413).json(failure("TOO_LARGE", "Request too large"));
  if (status === 415)
    return res.status(415).json(failure("UNSUPPORTED", "Unsupported encoding"));
  if (status === 404)
    return res.status(404).json(failure("NOT_FOUND", "Not found"));
  res
    .status(500)
    .json(failure("INTERNAL_SERVER_ERROR", "Internal server error"));
};
export function createApp(
  config: Config,
  logger = createLogger(config),
  check = probe,
  users = repository(() => database(config)),
  feed: Feed = { db: () => database(config), publish: () => {} },
  provider = groq(config),
) {
  const app = express();
  app.disable("x-powered-by");
  // Allowlist log fields so query strings, headers and parser errors stay private.
  app.use(
    pinoHttp({
      logger,
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader("X-Request-Id", id);
        return id;
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method }),
        res: (res) => ({ statusCode: res.statusCode }),
        err: () => ({ message: "Request failed" }),
      },
    }),
  );
  app.use("/api/auth", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(
    helmet(),
    cors({ origin: config.CLIENT_ORIGIN }),
    express.json({ limit: "32kb" }),
  );
  app.get(HEALTH_PATH, (_req, res) =>
    res.status(200).json({ status: "ok" } satisfies HealthResponse),
  );
  app.get("/api/ready", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        check(config),
        new Promise<never>((_, reject) => {
          timer = setTimeout(reject, 5000);
        }),
      ]);
      res.json({ status: "ready", database: "connected" });
    } catch {
      res.status(503).json({ status: "not_ready", database: "disconnected" });
    } finally {
      clearTimeout(timer);
    }
  });
  const auth = authService(config, users);
  app.use("/api/auth", authRoutes(config, auth, feed.db));
  app.use(
    "/api/matches",
    matchRoutes(
      feed,
      auth,
      config.SIMULATOR_INTERVAL_MS,
      config.ASK_LIMIT,
      provider,
    ),
  );
  app.use(["/api", "/ws"], (_req, res) =>
    res.status(404).json(failure("NOT_FOUND", "Route not found")),
  );
  if (config.NODE_ENV === "production") {
    app.use(express.static(web, { redirect: false }));
    app.get("/{*path}", (req, res, next) => {
      if (
        extname(req.path) ||
        req.path.startsWith("/assets/") ||
        !req.accepts("html")
      )
        return next();
      res.sendFile(join(web, "index.html"));
    });
  }
  app.use((_req, res) => res.sendStatus(404));
  app.use(errors);
  return app;
}

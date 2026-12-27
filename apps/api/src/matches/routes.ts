import { completedCycles } from "./archive.js";
import { chatRoutes } from "./chat.js";
import type { ChatEvent } from "@krikbuzz/shared";
import { ask } from "../ai/ask.js";
import { AskSchema } from "@krikbuzz/shared";
import { interactive, type Provider } from "../ai/provider.js";
import {
  PredictionRequestSchema,
  type PredictionSettlement,
} from "@krikbuzz/shared";
import { predictions, submit, leaderboard } from "./predictions.js";
import { Router } from "express";
import { once } from "node:events";
import { z } from "zod";
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import type { BallEvent } from "@krikbuzz/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { authenticate, authorize } from "../modules/auth/routes.js";
import type { AuthService } from "../modules/auth/service.js";
import { history, snapshot, summaries, watermark } from "./read.js";
import { MissingMatch, record } from "../simulator/record.js";

export const cursor = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.int().nonnegative())
  .default(0);
const query = z.strictObject({ since: cursor });
const manual = z.strictObject({ action: z.literal("step").optional() });
export type Feed = {
  db: () => PrismaClient;
  publishChat?: (event: ChatEvent) => void;
  publish: (event: BallEvent, settlement?: PredictionSettlement) => void;
};
export function matchRoutes(
  feed: Feed,
  auth: AuthService,
  interval: number,
  limit = 15,
  provider?: Provider,
) {
  const router = Router();
  const questions = interactive(provider);
  chatRoutes(router, feed, auth, provider);
  router.post(
    "/:id/ask",
    rateLimit({
      limit,
      windowMs: 60000,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
      message: {
        error: { code: "RATE_LIMIT_EXCEEDED", message: "Try again shortly." },
      },
    }),
    async (req, res) => {
      const input = AskSchema.safeParse(req.body);
      if (!input.success || Object.keys(req.query).length)
        throw { status: 400 };
      const controller = new AbortController();
      res.once("close", () => controller.abort());
      const { answer, seq } = await ask(
        feed.db(),
        String(req.params.id),
        input.data.question,
        questions,
        controller.signal,
      );
      res
        .set("Cache-Control", "no-store")
        .set("X-Match-Sequence", String(seq))
        .json({ answer });
    },
  );
  router.get("/:id/leaderboard", async (req, res) => {
    if (Object.keys(req.query).length) throw { status: 400 };
    res
      .set("Cache-Control", "no-store")
      .json(await leaderboard(feed.db(), req.params.id));
  });
  router.use(
    "/:id/predictions",
    (_req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    authenticate(auth),
    authorize("fan"),
  );
  router.get("/:id/predictions", async (req, res) => {
    const query = z
      .strictObject({ before: z.uuid().optional() })
      .safeParse(req.query);
    if (!query.success) throw { status: 400 };
    res.json(
      await predictions(
        feed.db(),
        req.params.id,
        req.user!.id,
        query.data.before,
      ),
    );
  });
  router.post("/:id/predictions", async (req, res) => {
    const body = PredictionRequestSchema.safeParse(req.body);
    if (!body.success || Object.keys(req.query).length) throw { status: 400 };
    res
      .status(201)
      .json(await submit(feed.db(), req.params.id, req.user!.id, body.data));
  });
  router.get("/", async (req, res) => {
    if (Object.keys(req.query).length) throw { status: 400 };
    res.json({ matches: await summaries(feed.db()) });
  });
  router.get("/:id/archive", async (req, res) => {
    const input = z
      .strictObject({
        before: z
          .string()
          .regex(/^\d+$/)
          .transform(Number)
          .pipe(z.int().positive())
          .optional(),
      })
      .safeParse(req.query);
    if (!input.success) throw { status: 400 };
    const db = feed.db();
    if ((await watermark(db, req.params.id)) === undefined)
      throw { status: 404 };
    res.json(await completedCycles(db, req.params.id, input.data.before));
  });
  router.get("/:id/balls", async (req, res) => {
    const input = query.safeParse(req.query);
    if (!input.success) throw { status: 400 };
    const db = feed.db(),
      id = req.params.id;
    const max = await watermark(db, id);
    if (max === undefined) throw { status: 404 };
    if (input.data.since > max) throw { status: 400 };
    res.type("json");
    let first = true;
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    try {
      for await (const ball of history(db, id, input.data.since, max)) {
        if (res.destroyed) return;
        if (!res.write((first ? '{"balls":[' : ",") + JSON.stringify(ball)))
          await once(res, "drain", { signal: controller.signal });
        first = false;
      }
      res.end(first ? '{"balls":[]}' : "]}");
    } catch (error) {
      if (res.headersSent) res.destroy();
      else throw error;
    }
  });
  router.get("/:id/history", async (req, res) => {
    const input = z.strictObject({ before: cursor }).safeParse(req.query);
    if (!input.success || !input.data.before) throw { status: 400 };
    const db = feed.db(),
      max = await watermark(db, req.params.id);
    if (max === undefined) throw { status: 404 };
    const through = Math.min(input.data.before - 1, max);
    const balls = [];
    for await (const b of history(
      db,
      req.params.id,
      Math.max(0, through - 30),
      through,
    ))
      balls.push(b);
    res.json({ balls });
  });
  for (const suffix of ["", "/scorecard"]) {
    router.get("/:id" + suffix, async (req, res) => {
      if (Object.keys(req.query).length) throw { status: 400 };
      const data = await snapshot(feed.db(), String(req.params.id));
      if (!data) throw { status: 404 };
      if (suffix) {
        const { recent, currentOver, ...card } = data;
        void recent;
        void currentOver;
        res.json(card);
      } else res.json(data);
    });
  }
  router.post(
    "/:id/simulate",
    authenticate(auth),
    authorize("admin"),
    rateLimit({
      limit: 30,
      windowMs: 60000,
      keyGenerator: (req) => ipKeyGenerator(req.ip ?? "unknown"),
      message: { error: { code: "RATE_LIMIT_EXCEEDED", message: "Slow down" } },
    }),
    async (req, res) => {
      if (
        Object.keys(req.query).length ||
        !manual.safeParse(req.body === undefined ? {} : req.body).success ||
        (!req.is("application/json") &&
          (req.headers["transfer-encoding"] ||
            Number(req.headers["content-length"]) > 0))
      )
        throw { status: 400 };
      const { ball, settlement } = await record(
        feed.db(),
        String(req.params.id),
        interval,
        true,
      );
      if (!ball) throw Error("Missing delivery");
      feed.publish(ball, settlement);
      res.json(ball);
    },
  );
  router.use(
    (
      error: unknown,
      _req: import("express").Request,
      res: import("express").Response,
      next: import("express").NextFunction,
    ) => {
      if (error instanceof MissingMatch) return next({ status: 404 });
      if (error && typeof error === "object" && "status" in error)
        return next(error);
      res.status(503).json({
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Match data unavailable",
        },
      });
    },
  );
  return router;
}

import { batchCommentary } from "./ai/batch.js";
import { startWorker } from "./ai/worker.js";
import { groq } from "./ai/provider.js";
import { attachHub } from "./realtime/hub.js";
import { record } from "./simulator/record.js";
import { schedule } from "./simulator/schedule.js";
import { createServer } from "node:http";
import { createApp, createLogger } from "./app.js";
import { loadConfig } from "./env.js";
import { disconnect, database } from "./lib/prisma.js";

const config = loadConfig();
const log = createLogger(config);
const db = () => database(config);
const server = createServer();
const origin =
  config.NODE_ENV === "production" &&
  config.CLIENT_ORIGIN === "http://localhost:5173"
    ? "http://localhost:" + config.PORT
    : config.CLIENT_ORIGIN;
const hub = attachHub(server, db, origin);
const provider = groq(config);
server.on(
  "request",
  createApp(
    config,
    log,
    undefined,
    undefined,
    {
      db,
      publish: hub.publish,
      publishChat: hub.publishChat,
    },
    provider,
  ),
);

const stopAi =
  provider && config.DATABASE_ENABLED
    ? startWorker(
        db(),
        batchCommentary(provider, config.AI_CONCURRENCY),
        hub.publishAi,
        config.AI_CONCURRENCY,
        (stats) => log.info(stats, "AI worker metrics"),
      )
    : undefined;
const stop = config.SIMULATOR_ENABLED
  ? schedule(
      () => record(db(), config.DEMO_MATCH_ID, config.SIMULATOR_INTERVAL_MS),
      hub.publish,
      (stats, failed) => {
        if (failed)
          log.warn(
            stats,
            "Simulation failed. Check database, migration and seeded roster",
          );
        else log.debug({ ...stats, feed: hub.metrics }, "Delivery committed");
      },
    )
  : undefined;
server.listen(config.PORT, "0.0.0.0", () =>
  log.info({ port: config.PORT, mode: config.NODE_ENV }, "Listening"),
);
let closing = false;
function shutdown() {
  if (closing) return;
  closing = true;
  log.info("Draining HTTP connections");
  const deadline = setTimeout(() => {
    log.error("Shutdown timed out");
    process.exit(1);
  }, 10000);
  const draining = stopAi?.();
  hub.close();
  server.close(async (err) => {
    try {
      await stop?.();
      await draining;
      await disconnect();
    } catch {
      log.error("Database shutdown failed");
      process.exitCode = 1;
    }
    clearTimeout(deadline);
    if (err) {
      log.error("Shutdown failed");
      process.exitCode = 1;
    }
  });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

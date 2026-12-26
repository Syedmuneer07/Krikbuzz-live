import { createServer } from "node:http";
import { createApp, createLogger } from "./app.js";
import { loadConfig } from "./env.js";
import { disconnect } from "./lib/prisma.js";

const config = loadConfig();
const log = createLogger(config);
const server = createServer(createApp(config, log));
server.listen(config.PORT, () =>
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
  server.close(async (err) => {
    try {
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

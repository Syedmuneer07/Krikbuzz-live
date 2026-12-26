import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { verifiedTarget, secureUrl } from "../src/lib/database-config.js";
import { Client } from "pg";

const envFile = new URL("../.env", import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);
const command = process.argv[2];
const cli = join(
  dirname(createRequire(import.meta.url).resolve("prisma/package.json")),
  "build",
  "index.js",
);
function prisma(url: string, ...args: string[]) {
  const result = spawnSync(
    process.execPath,
    [cli, ...args, "--config", "prisma.config.ts"],
    {
      env: { ...process.env, DIRECT_URL: url },
      stdio: "ignore",
      windowsHide: true,
    },
  );
  if (result.status !== 0) throw Error("Prisma operation failed");
}
async function check(url: string) {
  const client = new Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    query_timeout: 10000,
    enableChannelBinding: true,
  });
  try {
    await client.connect();
    const tables = [
      "User",
      "Team",
      "Player",
      "Match",
      "MatchCycle",
      "Innings",
      "CricketOver",
      "Ball",
      "Prediction",
      "ChatMessage",
      "AiJob",
    ];
    for (const table of tables) {
      const result = await client.query<{ count: string }>(
        `SELECT count(*) FROM public."${table}"`,
      );
      console.log(table, result.rows[0]?.count);
    }
  } finally {
    await client.end();
  }
}
async function main() {
  let url: string;
  try {
    if (command === "check") {
      if (!process.env.DATABASE_URL) throw Error("Missing DATABASE_URL");
      url = secureUrl(process.env.DATABASE_URL);
    } else url = verifiedTarget(process.env, command === "test");
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Invalid database settings",
    );
    process.exitCode = 1;
    return;
  }
  switch (command) {
    case "check":
      return check(url);
    case "seed": {
      const { newClient } = await import("../src/lib/prisma.js");
      const { seed } = await import("./seed.js");
      const db = newClient(url);
      try {
        await seed(db);
        console.log("Seed transaction committed");
      } finally {
        await db.$disconnect();
      }
      break;
    }
    case "studio":
      console.log("Opening Prisma Studio locally on port 5555");
      prisma(url, "studio", "--port", "5555");
      break;
    case "test":
    case "migrate":
    case "deploy":
      // Apply reviewed files only. Never invoke reset prompts or create shadow databases.
      prisma(url, "migrate", "deploy");
      prisma(url, "migrate", "status");
      console.log("Migration history up to date");
      if (command === "test") {
        const { runIntegration } =
          await import("../test/database.integration.js");
        await runIntegration(url);
      }
      break;
    default:
      throw Error("Unknown database command");
  }
}
main().catch(() => {
  console.error(
    "Database command failed. Check connectivity, privileges, migration history and schema.",
  );
  process.exitCode = 1;
});

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { secureUrl } from "./database-config.js";
import type { Config } from "../env.js";

export function newClient(url: string, max = 3) {
  const connectionString = secureUrl(url);
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max,
      connectionTimeoutMillis: 4000,
      idleTimeoutMillis: 10000,
      query_timeout: 5000,
      enableChannelBinding: new URL(connectionString).searchParams.has(
        "channel_binding",
      ),
    }),
    log: [],
  });
}
// Node watch replaces the process. Cache across module reloads within a process too.
const state = globalThis as typeof globalThis & {
  krikbuzzClient?: PrismaClient;
};
export function database(config: Config) {
  if (!config.DATABASE_ENABLED || !config.DATABASE_URL)
    throw Error("Database disabled or DATABASE_URL missing");
  return (state.krikbuzzClient ??= newClient(
    config.DATABASE_URL,
    config.DATABASE_POOL_MAX,
  ));
}
export async function disconnect() {
  const client = state.krikbuzzClient;
  delete state.krikbuzzClient;
  await client?.$disconnect();
}
export async function probe(config: Config) {
  await database(config).$queryRaw`SELECT 1`;
}

import { claim, startWorker } from "../src/ai/worker.js";
import { setTimeout as delay } from "node:timers/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { setTimeout as wait } from "node:timers/promises";
import { WebSocket } from "ws";
import { BallEventSchema } from "@krikbuzz/shared";
import { verifiedTarget, local } from "../src/lib/database-config.js";
import { newClient } from "../src/lib/prisma.js";
import { attachHub } from "../src/realtime/hub.js";
import { record } from "../src/simulator/record.js";
import { schedule } from "../src/simulator/schedule.js";
import { watermark } from "../src/matches/read.js";
import { seed } from "../prisma/seed.js";

async function until(done: () => boolean, timeout = 12000) {
  const start = performance.now();
  while (!done()) {
    if (performance.now() - start > timeout) throw Error("timeout");
    await wait(10);
  }
}
async function main() {
  const file = new URL("../.env", import.meta.url);
  if (existsSync(file)) loadEnvFile(file);
  const url = verifiedTarget(process.env, true);
  const target = new URL(process.env.LOAD_WS_URL ?? "ws://127.0.0.1:0/ws");
  if (
    !local(new URL(url)) ||
    target.protocol !== "ws:" ||
    !["127.0.0.1", "localhost"].includes(target.hostname) ||
    target.pathname !== "/ws"
  )
    throw Error("Local test targets only");
  const db = newClient(url, 8);
  const server = createServer();
  const hub = attachHub(server, () => db, "http://localhost");
  const clients: WebSocket[] = [];
  let stopAi: (() => Promise<void>) | undefined;
  let generated = 0;
  const duration: number[] = [];
  let stop: (() => Promise<void>) | undefined;
  try {
    await seed(db);
    server.listen(Number(target.port) || 0, target.hostname);
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error();
    target.port = String(address.port);
    const mark = await watermark(db, "demo");
    if (mark === undefined) throw Error();
    const base = mark;
    const last = Array<number>(50).fill(base);
    const times: number[] = [],
      latencies: number[] = [];
    let duplicates = 0,
      gaps = 0,
      disordered = 0,
      invalid = 0,
      received = 0,
      replayed = 0;
    const receipts = new Set<string>();
    async function connect(index: number) {
      const ws = new WebSocket(
        target.href + "?matchId=demo&since=" + last[index],
      );
      clients[index] = ws;
      ws.on("error", () => {
        invalid++;
      });
      ws.on("message", (raw) => {
        const at = performance.now();
        const data = JSON.parse(raw.toString());
        if (
          [
            "match_update",
            "prediction_update",
            "leaderboard",
            "commentary",
            "innings_summary",
          ].includes(data.type)
        )
          return;
        const parsed = BallEventSchema.safeParse(data);
        if (!parsed.success) {
          invalid++;
          return;
        }
        const seq = parsed.data.seq;
        if (seq === last[index]) duplicates++;
        if (seq < last[index]!) disordered++;
        if (seq > last[index]! + 1) gaps++;
        last[index] = seq;
        if (seq > base + 20) {
          if (index < 5) replayed++;
          return;
        }
        received++;
        receipts.add(index + "-" + seq);
        const sent = times[seq - base - 1];
        if (sent === undefined) invalid++;
        else latencies.push(at - sent);
      });
      await once(ws, "open");
    }
    await Promise.all(last.map((_, index) => connect(index)));
    await until(() => hub.metrics.active === 50);
    console.log("50 clients connected at common watermark");
    stopAi = startWorker(
      db,
      async (_instruction, facts, signal) => {
        await delay(350, undefined, { signal });
        const data = facts as { choices: string[]; highlights?: string[] };
        return data.highlights
          ? { summary: data.choices[0], highlights: data.highlights }
          : { commentary: data.choices[0] };
      },
      (event) => {
        if (event.type === "commentary") {
          generated++;
          if (
            event.matchId === "demo" &&
            event.ballSeq > base &&
            event.ballSeq <= base + 20
          )
            duration.push(performance.now() - times[event.ballSeq - base - 1]!);
        }
        hub.publishAi(event);
      },
      1,
      undefined,
      async () => {
        // Keep unrelated fixture backlogs out of the measured workload.
        const pending = await db.aiJob.findFirst({
          where: {
            status: "PENDING",
            ball: { matchId: "demo", seq: { gt: base } },
          },
          orderBy: { availableAt: "asc" },
          select: { id: true },
        });
        return pending ? claim(db, pending.id) : undefined;
      },
    );
    stop = schedule(
      async () => {
        if (times.length >= 25)
          return { ball: null, delay: 1000, transactionMs: 0, generationMs: 0 };
        return record(db, "demo", 2000);
      },
      (ball, settlement) => {
        times.push(performance.now());
        hub.publish(ball, settlement);
      },
      (_, failed) => {
        if (failed) invalid++;
      },
    );
    await until(() => times.length === 20, 65000);

    await wait(1050);
    const measured = times.slice(0, 20);
    latencies.sort((a, b) => a - b);
    const percentile = (p: number) =>
      Number(
        latencies[Math.max(0, Math.ceil(latencies.length * p) - 1)]?.toFixed(3),
      );
    const above = latencies.filter((n) => n > 1000).length;
    const interval = Math.max(
      ...measured.slice(1).map((t, i) => t - measured[i]!),
    );
    console.log(
      JSON.stringify({
        connected: hub.metrics.active,
        live: measured.length,
        expected: 1000,
        received,
        missing: 1000 - receipts.size,
        duplicates,
        gaps,
        disordered,
        invalid,
        min: percentile(0),
        median: percentile(0.5),
        p95: percentile(0.95),
        p99: percentile(0.99),
        max: percentile(1),
        above1000: above,
        maxIntervalMs: interval,
      }),
    );
    if (
      received !== 1000 ||
      receipts.size !== 1000 ||
      duplicates + gaps + disordered + invalid + above ||
      interval > 3000
    )
      throw Error();
    for (const ws of clients.slice(0, 5)) ws.close();
    await until(() => hub.metrics.active === 45);
    await until(() => times.length === 25, 16000);
    await stop();
    await Promise.all([0, 1, 2, 3, 4].map(connect));
    await until(() => last.every((n) => n === base + 25));
    if (replayed !== 25 || duplicates + invalid + gaps + disordered)
      throw Error();
    await until(() => duration.length === 20, 30000);
    if (duration.some((value) => !Number.isFinite(value)))
      throw Error("Invalid latency");
    console.log("5 returning clients recovered 25 missed deliveries");
  } finally {
    await stop?.();
    await stopAi?.();
    console.log(
      "Mock worker committed commentary",
      generated,
      "measured",
      duration.length,
      "mean ms",
      duration.length
        ? duration.reduce((sum, v) => sum + v, 0) / duration.length
        : "unavailable",
    );
    for (const ws of clients) ws.terminate();
    hub.close();
    server.close();
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error(
    "Load verification failed. Check local migrated TEST_DATABASE_URL, TEST_DATABASE_HOST and delivery metrics.",
  );
  process.exitCode = 1;
});

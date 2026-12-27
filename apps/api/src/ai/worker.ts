import type { PrismaClient, AiJob } from "../generated/prisma/client.js";
import type { AiEvent } from "@krikbuzz/shared";
import { statistics } from "../engine/statistics.js";
import { history } from "../matches/read.js";
import { commentary, summarize } from "./grounding.js";
import { ProviderError, type Provider } from "./provider.js";

const maxAttempts = 4;
export async function claim(db: PrismaClient, jobId?: string) {
  const [job] = await db.$queryRaw<AiJob[]>`WITH candidate AS (
SELECT id FROM "AiJob"
WHERE (${jobId ?? null}::uuid IS NULL OR id=${jobId ?? null}::uuid) AND ((status='PENDING' AND "availableAt"<=now()) OR
(status='PROCESSING' AND "lockedAt"<now()-interval '90 seconds'))
ORDER BY "availableAt",id LIMIT 1 FOR UPDATE SKIP LOCKED)
UPDATE "AiJob" j SET status='PROCESSING',"lockedAt"=now(),attempts=attempts+1,"updatedAt"=now()
FROM candidate WHERE j.id=candidate.id RETURNING j.*`;
  return job;
}
async function generate(
  db: PrismaClient,
  job: AiJob,
  provider: Provider,
  signal: AbortSignal,
): Promise<AiEvent> {
  if (job.ballId) {
    const { matchId, seq } = await db.ball.findUniqueOrThrow({
      where: { id: job.ballId },
      select: { matchId: true, seq: true },
    });
    for await (const ball of history(db, matchId, seq - 1, seq)) {
      return {
        type: "commentary",
        matchId,
        ballSeq: seq,
        source: "ai",
        commentary: await commentary(provider, ball, signal),
      };
    }
    throw Error("Missing delivery");
  }
  const innings = await db.innings.findUniqueOrThrow({
    where: { id: job.inningsId! },
    include: {
      matchCycle: { include: { match: true } },
      battingTeam: { include: { players: true } },
      bowlingTeam: { include: { players: true } },
      overs: { include: { balls: true } },
    },
  });
  if (innings.status !== "COMPLETED") throw Error("Incomplete innings");
  const { match, cycleNumber } = innings.matchCycle;
  const stats = statistics(
    innings,
    match.oversLimit,
    innings.battingTeam.players,
    innings.bowlingTeam.players,
    innings.overs.flatMap((o) => o.balls),
  );
  const top = Math.max(...stats.batters.map((p) => p.runs));
  const leaders = stats.batters.filter((p) => p.runs === top);
  const best = Math.max(...stats.bowlers.map((p) => p.wickets), 0);
  const bowlers = stats.bowlers.filter((p) => p.wickets === best);
  const boundaries = stats.batters.reduce(
    (sum, p) => sum + p.fours + p.sixes,
    0,
  );
  const highlights = [
    top > 0 && leaders.length === 1
      ? leaders[0]!.name + " led the batting with " + top + " runs."
      : "The team scored " + innings.extras + " extras.",
    best > 0 && bowlers.length === 1
      ? bowlers[0]!.name +
        " took " +
        best +
        (best === 1 ? " wicket." : " wickets.")
      : "The innings lost " +
        innings.wickets +
        (innings.wickets === 1 ? " wicket." : " wickets."),
    "The batters hit " +
      boundaries +
      (boundaries === 1 ? " boundary." : " boundaries."),
  ];
  const result = await summarize(
    provider,
    innings.battingTeam.name +
      " " +
      innings.totalRuns +
      "/" +
      innings.wickets +
      " in " +
      stats.overs +
      " overs",
    highlights,
    signal,
  );
  return {
    type: "innings_summary",
    matchId: match.id,
    cycleNumber,
    innings: innings.id,
    inningsNumber: innings.inningsNumber,
    ...result,
  };
}
export async function processJob(
  db: PrismaClient,
  job: AiJob,
  provider: Provider,
  signal: AbortSignal,
  publish: (event: AiEvent) => void,
) {
  const where = {
    id: job.id,
    attempts: job.attempts,
    status: "PROCESSING" as const,
  };
  let update: AiEvent;
  try {
    if (job.attempts > maxAttempts) throw new ProviderError(true);
    update = await generate(db, job, provider, signal);
    signal.throwIfAborted();
    const committed = await db.$transaction(async (tx) => {
      const changed = await tx.aiJob.updateMany({
        where,
        data: {
          status: "COMPLETED",
          completedAt: new Date(),
          lockedAt: null,
          lastError: null,
        },
      });
      if (!changed.count) return false;
      if (update.type === "commentary")
        await tx.ball.update({
          where: { id: job.ballId! },
          data: { commentary: update.commentary },
        });
      else
        await tx.innings.update({
          where: { id: job.inningsId! },
          data: { summary: update.summary, highlights: update.highlights },
        });
      return true;
    });
    if (!committed) return 0;
  } catch (error) {
    const retryMs = error instanceof ProviderError ? error.retryMs : 0;
    const failed =
      job.attempts >= maxAttempts ||
      (error instanceof ProviderError && error.permanent);
    const delay = Math.max(retryMs, 2000 * 2 ** job.attempts);
    // The claim and retry deadlines must use the same clock.
    await db.$executeRaw`UPDATE "AiJob"
      SET status=${failed ? "FAILED" : "PENDING"}::"AiJobStatus",
          "lockedAt"=NULL, "availableAt"=now()+${delay}*interval '1 millisecond',
          "updatedAt"=now(), "lastError"=${failed ? "Generation failed" : "Retry scheduled"}
      WHERE id=${job.id}::uuid AND attempts=${job.attempts} AND status='PROCESSING'`;
    return retryMs;
  }
  publish(update);
  return 0;
}
export async function metrics(db: PrismaClient) {
  const rows = await db.$queryRaw<
    unknown[]
  >`SELECT count(*) FILTER (WHERE status='PENDING' AND type='BALL_COMMENTARY')::int AS pending,
count(*) FILTER (WHERE status='COMPLETED' AND type='BALL_COMMENTARY')::int AS completed,
count(*) FILTER (WHERE status='FAILED')::int AS failed,
coalesce(sum(greatest(attempts-1,0)),0)::int AS retries,
coalesce(extract(epoch FROM now()-min("createdAt") FILTER (WHERE status='PENDING')),0)::int AS oldestPendingSeconds FROM "AiJob"`;
  return rows[0];
}
export function startWorker(
  db: PrismaClient,
  provider: Provider,
  publish: (event: AiEvent) => void,
  concurrency = 1,
  report?: (stats: object) => void,
  nextJob: () => Promise<AiJob | undefined> = () => claim(db),
) {
  const controller = new AbortController(),
    signal = controller.signal;
  let pauseUntil = 0,
    latencyMs = 0;
  async function loop() {
    while (!signal.aborted) {
      let delay = 1000;
      try {
        if (Date.now() >= pauseUntil) {
          const job = await nextJob();
          if (job) {
            const start = performance.now();
            const retry = await processJob(db, job, provider, signal, publish);
            latencyMs = performance.now() - start;
            pauseUntil = Math.max(pauseUntil, Date.now() + retry);
            delay = 250;
          }
        }
      } catch {
        report?.({ workerError: "Job processing unavailable" });
        delay = 5000;
      }
      await new Promise<void>((resolve) => setTimeout(resolve, delay));
    }
  }
  const workers = Array.from({ length: concurrency }, loop);
  const timer =
    report &&
    setInterval(() => {
      void metrics(db)
        .then((jobs) => report({ jobs, latencyMs }))
        .catch(() => report({ unavailable: true }));
    }, 60000);
  return async () => {
    controller.abort();
    clearInterval(timer);
    await Promise.all(workers);
  };
}

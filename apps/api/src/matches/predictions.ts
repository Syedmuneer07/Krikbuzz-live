import {
  PredictionBucketSchema,
  LeaderboardResponseSchema,
  type PredictionRequest,
} from "@krikbuzz/shared";
import {
  Prisma,
  type PrismaClient,
  type CricketOver,
} from "../generated/prisma/client.js";
import { toDbBucket, toPublicBucket } from "../lib/mappings.js";
import { AuthError } from "../modules/auth/repository.js";

export function winningBucket(runs: number): PredictionRequest["bucket"] {
  return runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+";
}
export function pointsFor(pick: PredictionRequest["bucket"], runs: number) {
  const order = PredictionBucketSchema.options;
  const difference = Math.abs(
    order.indexOf(pick) - order.indexOf(winningBucket(runs)),
  );
  return difference === 0 ? 10 : difference === 1 ? 3 : 0;
}

export async function settle(
  tx: Prisma.TransactionClient,
  overId: string,
  now: Date,
) {
  const claim = await tx.cricketOver.updateMany({
    where: { id: overId, status: "COMPLETED", settledAt: null },
    data: { settledAt: now },
  });
  if (!claim.count) return;
  const { totalRuns } = await tx.cricketOver.findUniqueOrThrow({
    where: { id: overId },
    select: { totalRuns: true },
  });
  for (const bucket of PredictionBucketSchema.options) {
    await tx.prediction.updateMany({
      where: {
        cricketOverId: overId,
        bucket: toDbBucket(bucket),
        points: null,
      },
      data: { points: pointsFor(bucket, totalRuns), scoredAt: now },
    });
  }
  return { actualRuns: totalRuns, winningBucket: winningBucket(totalRuns) };
}

const include = {
  cricketOver: { include: { innings: { include: { matchCycle: true } } } },
};
type Entry = Prisma.PredictionGetPayload<{ include: typeof include }>;
function present(row: Entry) {
  const over = row.cricketOver,
    innings = over.innings,
    cycle = innings.matchCycle;
  const status =
    over.status === "ABANDONED"
      ? "abandoned"
      : row.points === null
        ? "pending"
        : row.points === 10
          ? "correct"
          : "incorrect";
  return {
    id: row.id,
    matchId: cycle.matchId,
    cycleNumber: cycle.cycleNumber,
    innings: innings.id,
    inningsNumber: innings.inningsNumber,
    over: over.overNumber,
    bucket: toPublicBucket(row.bucket),
    status,
    points: row.points,
    actualRuns: row.points === null ? null : over.totalRuns,
  };
}
export async function submit(
  db: PrismaClient,
  matchId: string,
  userId: string,
  input: PredictionRequest,
) {
  try {
    return await db.$transaction(async (tx) => {
      const [match] = await tx.$queryRaw<
        { status: string }[]
      >`SELECT status FROM "Match" WHERE id=${matchId} FOR SHARE`;
      if (!match) throw { status: 404 };
      const [over] = await tx.$queryRaw<
        CricketOver[]
      >`SELECT o.* FROM "CricketOver" o JOIN "Innings" i ON i.id=o."inningsId" JOIN "MatchCycle" c ON c.id=i."matchCycleId" WHERE c."matchId"=${matchId} AND i.id=${input.innings} AND o."overNumber"=${input.over} FOR UPDATE OF o`;
      if (!over) throw { status: 404 };
      const innings = await tx.innings.findUniqueOrThrow({
        where: { id: input.innings },
        include: { matchCycle: true },
      });
      if (
        match.status !== "LIVE" ||
        innings.status !== "LIVE" ||
        innings.matchCycle.status !== "LIVE" ||
        over.status !== "OPEN"
      )
        throw new AuthError(409, "WINDOW_CLOSED", "This over is locked.");
      const row = await tx.prediction.create({
        data: {
          userId,
          cricketOverId: over.id,
          bucket: toDbBucket(input.bucket),
        },
        include,
      });
      return { prediction: present(row) };
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    )
      throw new AuthError(
        409,
        "DUPLICATE_PREDICTION",
        "You already predicted this over.",
      );
    throw error;
  }
}
export async function predictions(
  db: PrismaClient,
  matchId: string,
  userId: string,
  before?: string,
) {
  const where = {
    userId,
    cricketOver: { innings: { matchCycle: { matchId } } },
  };
  if (
    !(await db.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    }))
  )
    throw { status: 404 };
  if (
    before &&
    !(await db.prediction.findFirst({
      where: { ...where, id: before },
      select: { id: true },
    }))
  )
    throw { status: 400 };
  const rows = await db.prediction.findMany({
    where,
    include,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 21,
    ...(before && { cursor: { id: before }, skip: 1 }),
  });
  return {
    predictions: rows.slice(0, 20).map(present),
    nextCursor: rows.length > 20 ? rows[19]!.id : null,
  };
}
export async function leaderboard(
  db: Prisma.TransactionClient,
  matchId: string,
) {
  if (
    !(await db.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    }))
  )
    throw { status: 404 };
  const rows = await db.$queryRaw<unknown[]>`WITH totals AS (
SELECT p."userId",sum(p.points)::int AS points,count(*)::int AS "totalPredictions",
count(*) FILTER (WHERE p.points=10)::int AS "correctPredictions"
FROM "Prediction" p JOIN "CricketOver" o ON o.id=p."cricketOverId"
JOIN "Innings" i ON i.id=o."inningsId" JOIN "MatchCycle" c ON c.id=i."matchCycleId"
WHERE c."matchId"=${matchId} AND p.points IS NOT NULL AND o.status='COMPLETED'
GROUP BY p."userId")
SELECT t.*,u.name,round(100.0*t."correctPredictions"/t."totalPredictions",2)::float8 AS accuracy,
(row_number() OVER (ORDER BY points DESC,"correctPredictions" DESC,"userId"))::int AS rank
FROM totals t JOIN "User" u ON u.id=t."userId" ORDER BY rank`;
  return LeaderboardResponseSchema.parse({ leaderboard: rows });
}

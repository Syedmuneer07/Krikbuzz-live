import {
  BallEventSchema,
  MatchSnapshotSchema,
  type BallEvent,
  type MatchSummary,
} from "@krikbuzz/shared";
import type { PrismaClient, Prisma, Ball } from "../generated/prisma/client.js";
import { statistics } from "../engine/statistics.js";
import { result } from "../engine/scoring.js";

type Person = { id: string; name: string };
type Row = Ball & {
  striker: Person;
  nonStriker: Person;
  bowler: Person;
  cricketOver: {
    overNumber: number;
    innings: {
      id: number;
      inningsNumber: number;
      matchCycle: { cycleNumber: number };
    };
  };
};
// Replay and snapshot windows share an indexed range query and the same serializer.
function batch(
  db: Prisma.TransactionClient,
  id: string,
  after: number,
  through: number,
) {
  return db.$queryRaw<Row[]>`SELECT b.*,
json_build_object('id',s.id,'name',s.name) AS striker,
json_build_object('id',n.id,'name',n.name) AS "nonStriker",
json_build_object('id',p.id,'name',p.name) AS bowler,
json_build_object('overNumber',o."overNumber",'innings',json_build_object(
'id',i.id,'inningsNumber',i."inningsNumber",'matchCycle',json_build_object('cycleNumber',c."cycleNumber"))) AS "cricketOver"
FROM "Ball" b
JOIN "CricketOver" o ON o.id=b."cricketOverId"
JOIN "Innings" i ON i.id=o."inningsId"
JOIN "MatchCycle" c ON c.id=i."matchCycleId"
JOIN "Player" s ON s.id=b."strikerId"
JOIN "Player" n ON n.id=b."nonStrikerId"
JOIN "Player" p ON p.id=b."bowlerId"
WHERE b."matchId"=${id} AND b.seq>${after} AND b.seq<=${through} ORDER BY b.seq LIMIT 128`;
}
export function event(b: Row): BallEvent {
  const { innings, overNumber } = b.cricketOver;
  return BallEventSchema.parse({
    ...b,
    type: "ball",
    cycleNumber: innings.matchCycle.cycleNumber,
    innings: innings.id,
    inningsNumber: innings.inningsNumber,
    over: overNumber,
    score: {
      runs: b.scoreAfter,
      wickets: b.wicketsAfter,
      legalBalls: b.legalBallsAfter,
    },
    createdAt: b.createdAt.toISOString(),
  });
}
export async function watermark(db: PrismaClient, matchId: string) {
  return (
    await db.match.findUnique({
      where: { id: matchId },
      select: { currentSeq: true },
    })
  )?.currentSeq;
}
export async function* history(
  db: PrismaClient,
  matchId: string,
  after: number,
  through: number,
) {
  while (after < through) {
    const rows = await batch(db, matchId, after, through);
    if (!rows.length) throw Error("Missing history");
    for (const row of rows) {
      if (row.seq !== after + 1) throw Error("Noncontiguous history");
      after = row.seq;
      yield event(row);
    }
  }
}
const team = {
  include: { players: { orderBy: { battingOrder: "asc" } } },
} as const;
const current = {
  orderBy: { cycleNumber: "desc" },
  take: 1,
  include: {
    innings: {
      orderBy: { inningsNumber: "asc" },
      include: {
        overs: {
          orderBy: { overNumber: "asc" },
          include: { balls: { orderBy: { seq: "asc" } } },
        },
      },
    },
  },
} as const;
export function summaries(db: PrismaClient) {
  return db.$transaction(
    async (tx) => {
      const matches = await tx.match.findMany({
        include: {
          cycles: {
            orderBy: { cycleNumber: "desc" },
            take: 1,
            include: {
              innings: {
                orderBy: { inningsNumber: "desc" },
                take: 1,
                include: {
                  overs: {
                    where: { status: "OPEN" },
                    orderBy: { overNumber: "asc" },
                    take: 1,
                  },
                },
              },
            },
          },
        },
      });
      const teams = new Map((await tx.team.findMany()).map((t) => [t.id, t]));
      return matches.map((m) => {
        const i = m.cycles[0]?.innings[0];
        return {
          id: m.id,
          title: m.title,
          status: m.status,
          teams: [teams.get(m.teamAId)!, teams.get(m.teamBId)!].map(
            ({ id, name, shortName }) => ({ id, name, shortName }),
          ),
          seq: m.currentSeq,
          oversLimit: m.oversLimit,
          cycleNumber: m.cycles[0]?.cycleNumber ?? 0,
          innings: i?.id ?? null,
          score: i
            ? {
                runs: i.totalRuns,
                wickets: i.wickets,
                legalBalls: i.legalBalls,
              }
            : null,
          nextPredictableOver: i?.overs[0]?.overNumber ?? null,
        } satisfies MatchSummary;
      });
    },
    { isolationLevel: "RepeatableRead" },
  );
}
export function snapshot(db: PrismaClient, id: string) {
  return db.$transaction(
    async (tx) => {
      const m = await tx.match.findUnique({
        where: { id },
        include: { cycles: current },
      });
      if (!m) return null;
      const roster = await tx.team.findMany({
        where: { id: { in: [m.teamAId, m.teamBId] } },
        ...team,
      });
      const teams = [
        roster.find((t) => t.id === m.teamAId)!,
        roster.find((t) => t.id === m.teamBId)!,
      ];
      const recent = await batch(
        tx,
        id,
        Math.max(0, m.currentSeq - 24),
        m.currentSeq,
      );
      const cycle = m.cycles[0],
        active = cycle?.innings.at(-1);
      const cards =
        cycle?.innings.map((i) => {
          const batting = teams.find((t) => t.id === i.battingTeamId)!,
            bowling = teams.find((t) => t.id === i.bowlingTeamId)!;
          return {
            id: i.id,
            inningsNumber: i.inningsNumber,
            teamId: i.battingTeamId,
            runs: i.totalRuns,
            wickets: i.wickets,
            legalBalls: i.legalBalls,
            extras: i.extras,
            target: i.target,
            ...statistics(
              i,
              m.oversLimit,
              batting.players,
              bowling.players,
              i.overs.flatMap((o) => o.balls),
            ),
          };
        }) ?? [];
      const over = active?.overs.find(
        (o) => o.status === "IN_PROGRESS" || o.status === "OPEN",
      );
      const players = new Map(
        teams.flatMap((t) => t.players.map((p) => [p.id, p] as const)),
      );
      function currentBall(b: Ball) {
        if (!active || !cycle || !over) throw Error("Invalid current over");
        return event({
          ...b,
          striker: players.get(b.strikerId)!,
          nonStriker: players.get(b.nonStrikerId)!,
          bowler: players.get(b.bowlerId)!,
          cricketOver: {
            overNumber: over.overNumber,
            innings: {
              id: active.id,
              inningsNumber: active.inningsNumber,
              matchCycle: { cycleNumber: cycle.cycleNumber },
            },
          },
        });
      }
      const last = await tx.matchCycle.findFirst({
        where: { matchId: id, status: "COMPLETED" },
        orderBy: { cycleNumber: "desc" },
        include: { innings: { where: { inningsNumber: 2 } } },
      });
      const chase = last?.innings[0];
      const completed = cycle?.innings
        .flatMap((i) =>
          i.overs
            .filter((o) => o.status === "COMPLETED")
            .map((o) => ({
              inningsNumber: i.inningsNumber,
              over: o.overNumber,
              runs: o.totalRuns,
            })),
        )
        .at(-1);
      const summaries = await tx.innings.findMany({
        where: { matchCycle: { matchId: id }, summary: { not: null } },
        orderBy: { id: "desc" },
        take: 2,
        select: {
          id: true,
          summary: true,
          highlights: true,
          inningsNumber: true,
          matchCycle: { select: { cycleNumber: true } },
        },
      });
      return MatchSnapshotSchema.parse({
        lastOver: completed,
        summaries: summaries.map((i) => ({
          innings: i.id,
          inningsNumber: i.inningsNumber,
          cycleNumber: i.matchCycle.cycleNumber,
          summary: i.summary,
          highlights: i.highlights,
        })),
        id,
        title: m.title,
        status: m.status,
        teams,
        seq: m.currentSeq,
        oversLimit: m.oversLimit,
        cycleNumber: cycle?.cycleNumber ?? 0,
        innings: active?.id ?? null,
        score: cards.at(-1) ?? null,
        cards,
        nextPredictableOver:
          active?.overs.find((o) => o.status === "OPEN")?.overNumber ?? null,
        currentOver: over
          ? {
              number: over.overNumber,
              status: over.status,
              balls: over.balls.map(currentBall),
            }
          : null,
        recent: recent.map(event),
        result:
          last && chase?.target
            ? {
                cycleNumber: last.cycleNumber,
                winner: last.winnerTeamId,
                ...result(chase.target, chase.totalRuns, chase.wickets),
              }
            : null,
      });
    },
    { isolationLevel: "RepeatableRead", timeout: 15000 },
  );
}

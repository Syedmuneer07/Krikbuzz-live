import type { PrismaClient } from "../generated/prisma/client.js";

const pageSize = 10;

export async function completedCycles(
  db: PrismaClient,
  matchId: string,
  before?: number,
) {
  const rows = await db.matchCycle.findMany({
    where: {
      matchId,
      status: "COMPLETED",
      cycleNumber: before === undefined ? undefined : { lt: before },
    },
    orderBy: { cycleNumber: "desc" },
    take: pageSize + 1,
    select: {
      cycleNumber: true,
      endedAt: true,
      winnerTeam: { select: { name: true } },
      innings: {
        orderBy: { inningsNumber: "asc" },
        select: {
          totalRuns: true,
          wickets: true,
          legalBalls: true,
          battingTeam: { select: { name: true } },
        },
      },
    },
  });
  const page = rows.slice(0, pageSize);
  return {
    matches: page.map(({ cycleNumber, endedAt, winnerTeam, innings }) => ({
      cycleNumber,
      endedAt: endedAt?.toISOString() ?? null,
      winner: winnerTeam?.name ?? null,
      innings: innings.map(
        ({ battingTeam, totalRuns, wickets, legalBalls }) => ({
          team: battingTeam.name,
          runs: totalRuns,
          wickets,
          overs: Math.floor(legalBalls / 6) + "." + (legalBalls % 6),
        }),
      ),
    })),
    nextCursor: rows.length > pageSize ? page.at(-1)!.cycleNumber : null,
  };
}

import { settle } from "../matches/predictions.js";
import type {
  PrismaClient,
  Prisma,
  Player,
  CricketOver,
} from "../generated/prisma/client.js";
import { score, targetFor, result, type Outcome } from "../engine/scoring.js";
import { generator } from "../engine/generator.js";
import { event } from "../matches/read.js";
const generate = generator();
type Team = { id: string; players: Player[] };
function bowler(team: Team, number: number) {
  return team.players[10 - ((number - 1) % 5)]!;
}
async function startInnings(
  tx: Prisma.TransactionClient,
  matchCycleId: string,
  bat: Team,
  bowl: Team,
  target: number | null,
) {
  const currentBowlerId = bowler(bowl, 1).id;
  return tx.innings.create({
    data: {
      matchCycleId,
      inningsNumber: target === null ? 1 : 2,
      battingTeamId: bat.id,
      bowlingTeamId: bowl.id,
      status: "LIVE",
      startedAt: new Date(),
      target,
      strikerId: bat.players[0]!.id,
      nonStrikerId: bat.players[1]!.id,
      currentBowlerId,
      overs: { create: { overNumber: 1, bowlerId: currentBowlerId } },
    },
  });
}
export class MissingMatch extends Error {}
export async function record(
  db: PrismaClient,
  matchId: string,
  interval: number,
  manual = false,
  draw: () => Outcome = generate,
) {
  const started = performance.now();
  let generationMs = 0;
  const commit = await db.$transaction(
    async (tx) => {
      const [locked] = await tx.$queryRaw<
        {
          currentSeq: number;
          oversLimit: number;
          teamAId: string;
          teamBId: string;
          nextDeliveryAt: Date | null;
        }[]
      >`SELECT * FROM "Match" WHERE id=${matchId} FOR UPDATE`;
      if (!locked) throw new MissingMatch();
      const [{ now }] = await tx.$queryRaw<
        [{ now: Date }]
      >`SELECT clock_timestamp() AS now`;
      const deadline = locked.nextDeliveryAt?.getTime() ?? now.getTime();
      if (!manual && deadline > now.getTime())
        return { ball: null, delay: deadline - now.getTime() };
      const nextDeliveryAt = new Date(
        manual
          ? now.getTime() + interval
          : Math.max(deadline + interval, now.getTime() + interval * 0.8),
      );
      const teams = await tx.team.findMany({
        where: { id: { in: [locked.teamAId, locked.teamBId] } },
        include: { players: { orderBy: { battingOrder: "asc" } } },
      });
      const a = teams.find((t) => t.id === locked.teamAId),
        b = teams.find((t) => t.id === locked.teamBId);
      if (
        !a ||
        !b ||
        teams.some(
          (t) =>
            t.players.length !== 11 ||
            t.players.some((p, j) => p.battingOrder !== j + 1),
        )
      )
        throw Error("Incomplete roster");
      const latest = await tx.matchCycle.findFirst({
        where: { matchId },
        orderBy: { cycleNumber: "desc" },
      });
      async function startCycle(cycleNumber: number) {
        const cycle = await tx.matchCycle.create({
          data: { matchId, cycleNumber },
        });
        const innings = await startInnings(tx, cycle.id, a!, b!, null);
        return { cycle, innings };
      }
      const { cycle, innings: i } =
        latest?.status === "LIVE"
          ? {
              cycle: latest,
              innings: await tx.innings.findFirstOrThrow({
                where: { matchCycleId: latest.id, status: "LIVE" },
              }),
            }
          : await startCycle((latest?.cycleNumber ?? 0) + 1);
      const [bat, bowl]: [Team, Team] = i.inningsNumber === 1 ? [a, b] : [b, a];
      const number = Math.floor(i.legalBalls / 6) + 1;
      const seq = locked.currentSeq + 1;
      await tx.match.update({
        where: { id: matchId },
        data: { currentSeq: seq, status: "LIVE", nextDeliveryAt },
      });
      const [over] = await tx.$queryRaw<
        CricketOver[]
      >`SELECT * FROM "CricketOver" WHERE "inningsId"=${i.id} AND "overNumber"=${number} FOR UPDATE`;
      if (
        !over ||
        !["OPEN", "IN_PROGRESS"].includes(over.status) ||
        over.legalBalls !== i.legalBalls % 6
      )
        throw Error("Invalid over");
      if (over.status === "OPEN")
        await tx.cricketOver.update({
          where: { id: over.id },
          data: { status: "IN_PROGRESS", startedAt: now },
        });
      const deliveryIndex =
        (await tx.ball.count({ where: { cricketOverId: over.id } })) + 1;
      const before = performance.now();
      const { ball, next, inningsEnd, overEnd } = score(
        i,
        draw(),
        locked.oversLimit,
        bat.players.map((p) => p.id),
      );
      generationMs = performance.now() - before;
      const saved = await tx.ball.create({
        data: {
          ...ball,
          matchId,
          seq,
          cricketOverId: over.id,
          deliveryIndex,
          strikerId: i.strikerId!,
          nonStrikerId: i.nonStrikerId!,
          bowlerId: i.currentBowlerId!,
          createdAt: now,
        },
      });
      await tx.cricketOver.update({
        where: { id: over.id },
        data: {
          totalRuns: over.totalRuns + ball.totalRuns,
          legalBalls: over.legalBalls + Number(ball.isLegal),
          wickets: over.wickets + Number(ball.isWicket),
          ...((inningsEnd || overEnd) && {
            status: "COMPLETED",
            completedAt: now,
          }),
        },
      });
      const settlement =
        inningsEnd || overEnd ? await settle(tx, over.id, now) : undefined;
      const nextBowler = bowler(bowl, number + 1).id;
      await tx.innings.update({
        where: { id: i.id },
        data: {
          ...next,
          currentBowlerId: overEnd ? nextBowler : i.currentBowlerId,
          ...(inningsEnd && {
            status: "COMPLETED",
            endedAt: now,
            strikerId: null,
            nonStrikerId: null,
            currentBowlerId: null,
          }),
        },
      });
      await tx.aiJob.create({
        data: { type: "BALL_COMMENTARY", ballId: saved.id },
      });
      if (inningsEnd) {
        await tx.cricketOver.updateMany({
          where: { inningsId: i.id, status: "OPEN" },
          data: { status: "ABANDONED" },
        });
        await tx.aiJob.create({
          data: { type: "INNINGS_SUMMARY", inningsId: i.id },
        });
        if (i.target === null)
          await startInnings(tx, cycle.id, b, a, targetFor(next.totalRuns));
        else {
          const { by } = result(i.target, next.totalRuns, next.wickets);
          await tx.matchCycle.update({
            where: { id: cycle.id },
            data: {
              status: "COMPLETED",
              endedAt: now,
              winnerTeamId: by === "tie" ? null : by === "runs" ? a.id : b.id,
            },
          });
          await startCycle(cycle.cycleNumber + 1);
        }
      } else if (over.status === "OPEN" && number < locked.oversLimit) {
        await tx.cricketOver.create({
          data: {
            inningsId: i.id,
            overNumber: number + 1,
            bowlerId: nextBowler,
          },
        });
      }
      const participant = (id: string) =>
        teams.flatMap((t) => t.players).find((p) => p.id === id)!;
      return {
        settlement: settlement && {
          ...settlement,
          matchId,
          cycleNumber: cycle.cycleNumber,
          innings: i.id,
          inningsNumber: i.inningsNumber,
          over: number,
        },
        ball: event({
          ...saved,
          striker: participant(saved.strikerId),
          nonStriker: participant(saved.nonStrikerId),
          bowler: participant(saved.bowlerId),
          cricketOver: {
            overNumber: number,
            innings: {
              id: i.id,
              inningsNumber: i.inningsNumber,
              matchCycle: { cycleNumber: cycle.cycleNumber },
            },
          },
        }),
        delay: nextDeliveryAt.getTime() - now.getTime(),
      };
    },
    { timeout: 12000, maxWait: 5000 },
  );
  return {
    ...commit,
    generationMs,
    transactionMs: performance.now() - started,
  };
}

import { SummarySchema, CommentarySchema } from "./ai.js";
import { z } from "zod";
const count = z.int().nonnegative(),
  positive = count.positive();
const player = z.object({ id: z.string(), name: z.string() });
const team = player.extend({ shortName: z.string() });
const score = z.object({
  runs: count,
  wickets: count.max(10),
  legalBalls: count,
});
export const BallEventSchema = z
  .object({
    type: z.literal("ball"),
    commentary: CommentarySchema.nullish(),
    seq: positive,
    matchId: z.string(),
    cycleNumber: positive,
    innings: positive,
    inningsNumber: positive.max(2),
    over: positive,
    deliveryIndex: positive,
    batterRuns: count,
    extraRuns: count,
    totalRuns: count,
    isLegal: z.boolean(),
    isWicket: z.boolean(),
    extraType: z.enum(["NONE", "WIDE", "NO_BALL", "BYE", "LEG_BYE"]),
    wicketType: z
      .enum(["BOWLED", "CAUGHT", "LBW", "RUN_OUT", "STUMPED", "HIT_WICKET"])
      .nullable(),
    striker: player,
    nonStriker: player,
    bowler: player,
    score,
    createdAt: z.iso.datetime(),
  })
  .refine(
    (b) =>
      b.batterRuns + b.extraRuns === b.totalRuns &&
      b.isWicket === !!b.wicketType &&
      b.isLegal === !["WIDE", "NO_BALL"].includes(b.extraType),
  );
export const BallHistoryResponseSchema = z.object({
  balls: z.array(BallEventSchema),
});
export const BatterStatsSchema = player.extend({
  runs: count,
  balls: count,
  fours: count,
  sixes: count,
  strikeRate: z.number(),
  dismissed: z.boolean(),
  striker: z.boolean(),
  nonStriker: z.boolean(),
});
export const BowlerStatsSchema = player.extend({
  legalBalls: count,
  overs: z.string(),
  runs: count,
  wickets: count,
  economy: z.number(),
  wides: count,
  noBalls: count,
  current: z.boolean(),
});
export const CurrentOverSchema = z.object({
  number: positive,
  status: z.enum(["OPEN", "IN_PROGRESS"]),
  balls: z.array(BallEventSchema),
});
export const MatchResultSchema = z.object({
  cycleNumber: positive,
  winner: z.string().nullable(),
  margin: count,
  by: z.enum(["runs", "wickets", "tie"]),
});
const card = score.extend({
  id: positive,
  inningsNumber: positive,
  teamId: z.string(),
  extras: count,
  overs: z.string(),
  target: positive.nullable(),
  currentRate: z.number(),
  requiredRate: z.number(),
  remaining: count,
  needed: count,
  batters: z.array(BatterStatsSchema),
  bowlers: z.array(BowlerStatsSchema),
});
export const MatchSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(["LIVE", "COMPLETED", "SCHEDULED"]),
  teams: z.array(team),
  seq: count,
  cycleNumber: count,
  oversLimit: positive,
  innings: positive.nullable(),
  score: score.nullable(),
  nextPredictableOver: positive.nullable(),
});
export const MatchScorecardSchema = MatchSummarySchema.extend({
  cards: z.array(card),
  summaries: z.array(SummarySchema).optional(),
  lastOver: z
    .object({ inningsNumber: positive, over: positive, runs: count })
    .optional(),
  result: MatchResultSchema.nullable(),
});
export const MatchSnapshotSchema = MatchScorecardSchema.extend({
  currentOver: CurrentOverSchema.nullable(),
  recent: z.array(BallEventSchema),
});
export const MatchUpdateEventSchema = z.object({
  type: z.literal("match_update"),
  snapshot: MatchSnapshotSchema,
});
export const ConnectionStatusSchema = z.enum([
  "Connecting",
  "Live",
  "Reconnecting",
  "Catching up",
  "Offline",
  "Error",
]);
export type ConnectionStatus = z.infer<typeof ConnectionStatusSchema>;
export type BallEvent = z.infer<typeof BallEventSchema>;
export type MatchSummary = z.infer<typeof MatchSummarySchema>;
export type MatchSnapshot = z.infer<typeof MatchSnapshotSchema>;
export type MatchScorecard = z.infer<typeof MatchScorecardSchema>;
export type BatterStats = z.infer<typeof BatterStatsSchema>;
export type BowlerStats = z.infer<typeof BowlerStatsSchema>;
export type BallHistoryResponse = z.infer<typeof BallHistoryResponseSchema>;
export type MatchResult = z.infer<typeof MatchResultSchema>;
export type CurrentOver = z.infer<typeof CurrentOverSchema>;
export type MatchUpdateEvent = z.infer<typeof MatchUpdateEventSchema>;

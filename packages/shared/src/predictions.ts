import { z } from "zod";
export const PredictionBucketSchema = z.enum(["0-5", "6-10", "11+"]);
export type PredictionBucket = z.infer<typeof PredictionBucketSchema>;
const id = z.int().positive().max(2147483647);
export const PredictionRequestSchema = z.strictObject({
  innings: id,
  over: id,
  bucket: PredictionBucketSchema,
});
export const PredictionStatusSchema = z.enum([
  "pending",
  "correct",
  "incorrect",
  "abandoned",
]);
const context = z.object({
  matchId: z.string(),
  cycleNumber: id,
  innings: id,
  inningsNumber: id,
  over: id,
});
export const PredictionSettlementSchema = context.extend({
  actualRuns: z.int().nonnegative(),
  winningBucket: PredictionBucketSchema,
});
const prediction = context.extend({
  id: z.uuid(),
  bucket: PredictionBucketSchema,
  status: PredictionStatusSchema,
  actualRuns: z.int().nonnegative().nullable(),
  points: z.union([z.literal(0), z.literal(3), z.literal(10)]).nullable(),
});
export const PredictionResponseSchema = z.object({ prediction });
export const PredictionHistorySchema = z.object({
  predictions: z.array(prediction),
  nextCursor: z.uuid().nullable(),
});
export const LeaderboardEntrySchema = z.object({
  rank: id,
  userId: z.uuid(),
  name: z.string(),
  points: z.int().nonnegative(),
  totalPredictions: id,
  correctPredictions: z.int().nonnegative(),
  accuracy: z.number().min(0).max(100),
});
export const LeaderboardResponseSchema = z.object({
  leaderboard: z.array(LeaderboardEntrySchema),
});
export const PredictionResultEventSchema = PredictionSettlementSchema.extend({
  type: z.literal("prediction_update"),
});
export const LeaderboardUpdateEventSchema = z.object({
  type: z.literal("leaderboard"),
  matchId: z.string(),
});
export type PredictionRequest = z.infer<typeof PredictionRequestSchema>;
export type PredictionResponse = z.infer<typeof PredictionResponseSchema>;
export type PredictionStatus = z.infer<typeof PredictionStatusSchema>;
export type PredictionSettlement = z.infer<typeof PredictionSettlementSchema>;
export type PredictionHistory = z.infer<typeof PredictionHistorySchema>;
export type LeaderboardEntry = z.infer<typeof LeaderboardEntrySchema>;
export type LeaderboardResponse = z.infer<typeof LeaderboardResponseSchema>;
export type PredictionResultEvent = z.infer<typeof PredictionResultEventSchema>;
export type LeaderboardUpdateEvent = z.infer<
  typeof LeaderboardUpdateEventSchema
>;

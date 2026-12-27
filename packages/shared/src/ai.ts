import { z } from "zod";
export const AskSchema = z.strictObject({
  question: z.string().trim().min(1).max(300),
});
export const AnswerSchema = z.strictObject({ answer: z.string().min(1) });
export const CommentarySchema = z
  .string()
  .trim()
  .min(1)
  .max(180)
  .regex(/^[^\r\n]+$/);
export const CommentaryEventSchema = z.object({
  type: z.literal("commentary"),
  matchId: z.string(),
  ballSeq: z.int().positive(),
  commentary: CommentarySchema,
  source: z.literal("ai"),
});
export const SummarySchema = z.object({
  innings: z.int().positive(),
  inningsNumber: z.int().positive(),
  cycleNumber: z.int().positive(),
  summary: CommentarySchema,
  highlights: z.array(CommentarySchema).length(3),
});
export const SummaryEventSchema = SummarySchema.extend({
  type: z.literal("innings_summary"),
  matchId: z.string(),
});
export type AiEvent =
  z.infer<typeof CommentaryEventSchema> | z.infer<typeof SummaryEventSchema>;
export type InningsSummary = z.infer<typeof SummarySchema>;

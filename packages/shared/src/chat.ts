import { z } from "zod";

export const ChatRequestSchema = z.strictObject({
  text: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .regex(/^[^\p{Cc}]+$/u),
});
export const ChatMessageSchema = z.object({
  id: z.uuid(),
  matchId: z.string(),
  name: z.string(),
  text: z.string(),
  createdAt: z.iso.datetime(),
});
export const ChatHistorySchema = z.object({
  messages: z.array(ChatMessageSchema),
  nextCursor: z.uuid().nullable(),
});
export const ChatEventSchema = ChatMessageSchema.extend({
  type: z.literal("chat"),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;
export type ChatEvent = z.infer<typeof ChatEventSchema>;

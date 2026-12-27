import { z } from "zod";
import { CommentarySchema } from "@krikbuzz/shared";
import type { Provider } from "./provider.js";

const input = z.object({
  matchId: z.string(),
  seq: z.int().positive(),
  choices: z.array(z.string()),
});
const output = z.strictObject({
  lines: z
    .array(
      z.strictObject({
        matchId: z.string(),
        seq: z.int().positive(),
        commentary: CommentarySchema,
      }),
    )
    .max(4),
});
type Pending = {
  facts: z.infer<typeof input>;
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
  signal: AbortSignal;
};

// Only worker loops share this adapter. Each loop awaits its own result before claiming more work.
export function batchCommentary(provider: Provider, limit: number): Provider {
  if (limit <= 1) return provider;
  let pending: Pending[] = [];
  let timer: NodeJS.Timeout | undefined;
  async function flush() {
    clearTimeout(timer);
    const batch = pending;
    pending = [];
    try {
      const first = batch[0]!;
      if (batch.length === 1) {
        first.resolve(
          await provider(
            "Choose one line verbatim from choices. Return {commentary:string}.",
            first.facts,
            first.signal,
          ),
        );
        return;
      }
      const result = output.parse(
        await provider(
          "Choose one line verbatim for each delivery using only its own choices. Return {lines:[{matchId,seq,commentary}]}. Preserve identifiers exactly.",
          batch.map((item) => item.facts),
          first.signal,
        ),
      );
      if (result.lines.length !== batch.length) throw Error("Incomplete batch");
      const lines = batch.map(({ facts }) => {
        const found = result.lines.filter(
          (line) => line.matchId === facts.matchId && line.seq === facts.seq,
        );
        if (found.length !== 1 || !facts.choices.includes(found[0]!.commentary))
          throw Error("Unverified batch");
        return found[0]!.commentary;
      });
      batch.forEach((item, index) =>
        item.resolve({ commentary: lines[index] }),
      );
    } catch (error) {
      batch.forEach((item) => item.reject(error));
    }
  }
  return (instruction, data, signal) => {
    const facts = input.safeParse(data);
    if (!facts.success) return provider(instruction, data, signal);
    return new Promise((resolve, reject) => {
      pending.push({ facts: facts.data, resolve, reject, signal });
      if (pending.length === 1) timer = setTimeout(flush, 100);
      if (pending.length === limit) void flush();
    });
  };
}

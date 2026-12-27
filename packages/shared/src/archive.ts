import { z } from "zod";

export const MatchArchiveSchema = z.object({
  matches: z.array(
    z.object({
      cycleNumber: z.int().positive(),
      endedAt: z.iso.datetime().nullable(),
      winner: z.string().nullable(),
      innings: z.array(
        z.object({
          team: z.string(),
          runs: z.int().nonnegative(),
          wickets: z.int().nonnegative(),
          overs: z.string(),
        }),
      ),
    }),
  ),
  nextCursor: z.int().positive().nullable(),
});

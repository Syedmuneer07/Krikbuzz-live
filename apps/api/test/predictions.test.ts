import { it, expect } from "vitest";
import { PredictionRequestSchema } from "@krikbuzz/shared";
import { winningBucket, pointsFor } from "../src/matches/predictions.js";
it.each([
  [0, "0-5"],
  [5, "0-5"],
  [6, "6-10"],
  [10, "6-10"],
  [11, "11+"],
])("scores boundary %i", (runs, bucket) =>
  expect(winningBucket(Number(runs))).toBe(bucket),
);
it("awards exact, adjacent and distant picks", () => {
  expect(
    ["0-5", "6-10", "11+"].map((p) =>
      pointsFor(
        PredictionRequestSchema.parse({ innings: 1, over: 1, bucket: p })
          .bucket,
        0,
      ),
    ),
  ).toEqual([10, 3, 0]);
});
it.each([
  { innings: -1 },
  { over: 0 },
  { over: 1.2 },
  { innings: "1" },
  { userId: "other" },
  { status: "correct" },
  { actualRuns: 6 },
  { points: 10 },
  { bucket: "11" },
])("rejects invalid input %#", (value) =>
  expect(
    PredictionRequestSchema.safeParse({
      innings: 1,
      over: 2,
      bucket: "11+",
      ...value,
    }).success,
  ).toBe(false),
);

import { it, expect, vi } from "vitest";
import {
  score,
  result,
  targetFor,
  formatOvers,
  calculateCurrentRunRate,
  calculateRequiredRunRate,
  calculateEconomy,
  calculateStrikeRate,
  calculateRemainingBalls,
  calculateRunsNeeded,
  dismissals,
  type State,
  type Outcome,
} from "../src/engine/scoring.js";
import { generator } from "../src/engine/generator.js";
import { statistics } from "../src/engine/statistics.js";
import { schedule } from "../src/simulator/schedule.js";
const lineup = Array.from({ length: 11 }, (_, i) => String(i));
const start: State = {
  totalRuns: 0,
  wickets: 0,
  legalBalls: 0,
  target: null,
  extras: 0,
  strikerId: "0",
  nonStrikerId: "1",
};
const dot: Outcome = {
  batterRuns: 0,
  extraRuns: 0,
  extraType: "NONE",
  wicketType: null,
};
const play = (o: Partial<Outcome>, s: Partial<State> = {}) =>
  score({ ...start, ...s }, { ...dot, ...o }, 20, lineup);
it.each([0, 1, 2, 3, 4, 6])(
  "credits %i and rotates only odd runs",
  (batterRuns) => {
    const { next } = play({ batterRuns });
    expect(next).toMatchObject({
      totalRuns: batterRuns,
      strikerId: batterRuns % 2 ? "1" : "0",
      legalBalls: 1,
    });
  },
);
it.each(["WIDE", "NO_BALL", "BYE", "LEG_BYE"] as const)(
  "scores %s and physical crossing",
  (extraType) => {
    const { next, ball } = play({ extraType, extraRuns: 1 });
    const legal = extraType.endsWith("BYE");
    expect(next).toMatchObject({
      extras: 1,
      totalRuns: 1,
      strikerId: legal ? "1" : "0",
      legalBalls: Number(legal),
    });
    expect(ball.batterRuns).toBe(0);
  },
);
it("credits a no-ball boundary", () =>
  expect(
    play({ extraType: "NO_BALL", extraRuns: 1, batterRuns: 4 }).next,
  ).toMatchObject({ totalRuns: 5, extras: 1, legalBalls: 0, strikerId: "0" }));
it.each(dismissals)("replaces striker for %s", (wicketType) => {
  const { ball, next } = play({ wicketType });
  expect(ball.dismissedPlayerId).toBe("0");
  expect(next).toMatchObject({ strikerId: "2", nonStrikerId: "1", wickets: 1 });
});
it.each(["WIDE", "NO_BALL"] as const)(
  "does not finish over with %s",
  (extraType) => {
    expect(play({ extraType, extraRuns: 1 }, { legalBalls: 5 }).overEnd).toBe(
      false,
    );
  },
);
it("changes ends on six legal balls", () =>
  expect(play({}, { legalBalls: 5 }).next.strikerId).toBe("1"));
it("double rotation on sixth single", () =>
  expect(play({ batterRuns: 1 }, { legalBalls: 5 }).next.strikerId).toBe("0"));
it("incoming batter changes end on sixth ball", () =>
  expect(play({ wicketType: "LBW" }, { legalBalls: 5 }).next.nonStrikerId).toBe(
    "2",
  ));
it("stops at ten wickets", () => {
  const { next, inningsEnd } = play({ wicketType: "BOWLED" }, { wickets: 9 });
  expect(inningsEnd).toBe(true);
  expect(next.wickets).toBe(10);
  expect(() => play({}, next)).toThrow();
});
it("ends on final ball", () => {
  const end = play({ batterRuns: 6 }, { legalBalls: 119 });
  expect(end.inningsEnd).toBe(true);
  expect(() => play({}, end.next)).toThrow();
});
it("sets chase target", () => expect(targetFor(167)).toBe(168));
it.each([
  { batterRuns: 4 },
  { extraType: "WIDE" as const, extraRuns: 1 },
  { extraType: "NO_BALL" as const, extraRuns: 1, batterRuns: 6 },
])("ends chase %#", (delivery) => {
  const end = play(delivery, { target: 1 });
  expect(end.inningsEnd).toBe(true);
  expect(end.next.totalRuns).toBe(delivery.extraType ? 1 : 4);
  expect(() => play({}, end.next)).toThrow();
});
it.each([
  [100, 5, "tie", 0],
  [90, 4, "runs", 10],
  [102, 3, "wickets", 7],
] as const)("result for %i", (runs, wickets, by, margin) =>
  expect(result(101, runs, wickets)).toEqual({ by, margin }),
);
it.each([
  [6, "1.0"],
  [17, "2.5"],
  [94, "15.4"],
  [120, "20.0"],
] as const)("formats %i", (n, text) => expect(formatOvers(n)).toBe(text));
it("handles zero denominators and completed chases", () => {
  expect([
    calculateStrikeRate(2, 0),
    calculateEconomy(3, 0),
    calculateCurrentRunRate(1, 0),
    calculateRequiredRunRate(2, 1, 0),
    calculateRunsNeeded(30, 31),
    calculateRemainingBalls(20, 121),
  ]).toEqual([0, 0, 0, 0, 0, 0]);
});
it("computes rates using balls", () => {
  expect([
    calculateCurrentRunRate(17, 12),
    calculateRequiredRunRate(20, 3, 12),
    calculateEconomy(9, 12),
    calculateStrikeRate(6, 4),
  ]).toEqual([8.5, 8.5, 4.5, 150]);
});
it("excludes byes and run outs from bowler figures", () => {
  const p = { id: "0", name: "Test" };
  const outcomes: Partial<Outcome>[] = [
    { extraType: "WIDE", extraRuns: 1 },
    { extraType: "NO_BALL", extraRuns: 1, batterRuns: 4 },
    { extraType: "BYE", extraRuns: 2 },
    { extraType: "LEG_BYE", extraRuns: 1 },
    { wicketType: "RUN_OUT" },
  ];
  const stats = statistics(
    { ...start, currentBowlerId: "0" },
    20,
    [p],
    [p],
    outcomes.map((o) => ({ ...play(o).ball, strikerId: "0", bowlerId: "0" })),
  );
  expect(stats.bowlers[0]).toMatchObject({
    runs: 6,
    wickets: 0,
    legalBalls: 3,
    wides: 1,
    noBalls: 1,
  });
  expect(stats.batters[0]).toMatchObject({
    runs: 4,
    fours: 1,
    balls: 4,
    dismissed: true,
  });
});
it.each([
  { batterRuns: -1 },
  { extraRuns: 1 },
  { extraType: "WIDE", extraRuns: 1, batterRuns: 1 },
  { extraType: "NO_BALL", extraRuns: 1, wicketType: "LBW" },
  { wicketType: "CAUGHT", batterRuns: 4 },
] as const)("rejects incompatible result %#", (d) =>
  expect(() => play(d)).toThrow(),
);
it("validates generator weights and random source", () => {
  expect(() => generator({ dot: -1 })).toThrow();
  expect(() => generator({ dot: Infinity })).toThrow();
  expect(() => generator({}, () => 1)()).toThrow();
});
it("keeps deterministic invariants through ten complete cycles", () => {
  let seed = 7;
  const generate = generator({}, () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  });
  for (let cycle = 0; cycle < 10; cycle++) {
    let target: number | null = null;
    for (let innings = 0; innings < 2; innings++) {
      let state: State = { ...start, target };
      for (let i = 0; ; i++) {
        expect(i).toBeLessThan(300);
        const previous = state.totalRuns;
        const { next, ball, inningsEnd } = score(state, generate(), 20, lineup);
        expect(next.totalRuns).toBe(
          previous + ball.batterRuns + ball.extraRuns,
        );
        expect(next.wickets).toBeLessThanOrEqual(10);
        expect(next.legalBalls).toBeLessThanOrEqual(120);
        expect(next.strikerId).not.toBe(next.nonStrikerId);
        if (inningsEnd) {
          target = targetFor(next.totalRuns);
          break;
        }
        state = next;
      }
    }
  }
});
it("uses absolute deadlines and never overlaps slow attempts", async () => {
  vi.useFakeTimers();
  try {
    const step = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 300));
      return { ball: null, delay: 2000, transactionMs: 300, generationMs: 0 };
    });
    const stop = schedule(step, vi.fn(), vi.fn(), Date.now);
    await vi.advanceTimersByTimeAsync(1999);
    expect(step).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(301);
    expect(step).toHaveBeenCalledTimes(2);
    await stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(step).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

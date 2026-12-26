export const dismissals = [
  "BOWLED",
  "CAUGHT",
  "LBW",
  "RUN_OUT",
  "STUMPED",
  "HIT_WICKET",
] as const;
export type Outcome = {
  batterRuns: number;
  extraRuns: number;
  extraType: "NONE" | "WIDE" | "NO_BALL" | "BYE" | "LEG_BYE";
  wicketType: (typeof dismissals)[number] | null;
};
export type State = {
  totalRuns: number;
  legalBalls: number;
  wickets: number;
  extras: number;
  target: number | null;
  strikerId: string | null;
  nonStrikerId: string | null;
};
export const formatOvers = (balls: number) =>
  Math.floor(balls / 6) + "." + (balls % 6);
const rate = (n: number, d: number) => (d > 0 ? Number((n / d).toFixed(2)) : 0);
export const calculateCurrentRunRate = (runs: number, balls: number) =>
  rate(6 * runs, balls);
export const calculateEconomy = calculateCurrentRunRate;
export const calculateStrikeRate = (runs: number, balls: number) =>
  rate(100 * runs, balls);
export const calculateRemainingBalls = (limit: number, balls: number) =>
  Math.max(0, limit * 6 - balls);
export const calculateRunsNeeded = (target: number, runs: number) =>
  Math.max(0, target - runs);
export const calculateRequiredRunRate = (
  target: number,
  runs: number,
  left: number,
) => rate(6 * calculateRunsNeeded(target, runs), left);
export const targetFor = (runs: number) => runs + 1;
export function result(target: number, runs: number, wickets: number) {
  if (runs >= target) return { by: "wickets" as const, margin: 10 - wickets };
  if (runs === target - 1) return { by: "tie" as const, margin: 0 };
  return { by: "runs" as const, margin: target - 1 - runs };
}
function finished(s: State, limit: number) {
  return (
    s.wickets >= 10 ||
    s.legalBalls >= limit * 6 ||
    (s.target !== null && s.totalRuns >= s.target)
  );
}
export function score(
  s: State,
  delivery: Outcome,
  limit: number,
  lineup: readonly string[],
) {
  let { strikerId, nonStrikerId } = s;
  if (
    finished(s, limit) ||
    !strikerId ||
    !nonStrikerId ||
    strikerId === nonStrikerId
  )
    throw Error("Invalid innings");
  const { batterRuns: b, extraRuns: x, extraType: e, wicketType: w } = delivery;
  if (
    ![0, 1, 2, 3, 4, 6].includes(b) ||
    !Number.isSafeInteger(x) ||
    x < 0 ||
    !["NONE", "WIDE", "NO_BALL", "BYE", "LEG_BYE"].includes(e) ||
    (e === "NONE") !== (x === 0) ||
    (e === "NO_BALL" && x !== 1) ||
    (b > 0 && e !== "NONE" && e !== "NO_BALL") ||
    (w !== null && (!dismissals.includes(w) || b + x !== 0))
  )
    throw Error("Unsupported outcome");
  const isLegal = e !== "WIDE" && e !== "NO_BALL";
  const isWicket = w !== null;
  // The penalty alone ends a chase before any runs off the bat.
  const winningPenalty = !isLegal && s.target === s.totalRuns + 1;
  const batterRuns = winningPenalty ? 0 : b,
    extraRuns = winningPenalty ? 1 : x;
  const totalRuns = batterRuns + extraRuns;
  const wickets = s.wickets + Number(isWicket),
    legalBalls = s.legalBalls + Number(isLegal);
  const overEnd = isLegal && legalBalls % 6 === 0;
  const dismissedPlayerId = isWicket ? strikerId : null;
  if (isWicket) {
    strikerId = wickets === 10 ? null : (lineup[wickets + 1] ?? null);
    if (
      wickets < 10 &&
      (!strikerId ||
        strikerId === nonStrikerId ||
        strikerId === dismissedPlayerId)
    )
      throw Error("Invalid lineup");
  }
  const physical = totalRuns - Number(!isLegal);
  if ((physical % 2 === 1) !== overEnd)
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
  const next = {
    totalRuns: s.totalRuns + totalRuns,
    wickets,
    legalBalls,
    extras: s.extras + extraRuns,
    strikerId,
    nonStrikerId,
    target: s.target,
  };
  return {
    next,
    overEnd,
    inningsEnd: finished(next, limit),
    ball: {
      ...delivery,
      batterRuns,
      extraRuns,
      totalRuns,
      isLegal,
      isWicket,
      dismissedPlayerId,
      scoreAfter: next.totalRuns,
      wicketsAfter: wickets,
      legalBallsAfter: legalBalls,
    },
  };
}

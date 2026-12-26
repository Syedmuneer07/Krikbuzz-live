import {
  calculateCurrentRunRate,
  calculateRemainingBalls,
  calculateRequiredRunRate,
  calculateRunsNeeded,
  calculateStrikeRate,
  calculateEconomy,
  formatOvers,
  type State,
  type Outcome,
} from "./scoring.js";
type Player = { id: string; name: string };
type Delivery = Outcome & {
  strikerId: string;
  bowlerId: string;
  dismissedPlayerId: string | null;
  isLegal: boolean;
  totalRuns: number;
};
export function statistics(
  s: State & { currentBowlerId: string | null },
  limit: number,
  bat: Player[],
  bowl: Player[],
  balls: Delivery[],
) {
  const remaining = calculateRemainingBalls(limit, s.legalBalls);
  const batters = bat.map(({ id, name }) => {
    const faced = balls.filter((b) => b.strikerId === id);
    const runs = faced.reduce((n, b) => n + b.batterRuns, 0);
    const count = faced.filter((b) => b.extraType !== "WIDE").length;
    return {
      id,
      name,
      runs,
      balls: count,
      fours: faced.filter((b) => b.batterRuns === 4).length,
      sixes: faced.filter((b) => b.batterRuns === 6).length,
      strikeRate: calculateStrikeRate(runs, count),
      dismissed: balls.some((b) => b.dismissedPlayerId === id),
      striker: id === s.strikerId,
      nonStriker: id === s.nonStrikerId,
    };
  });
  const bowlers = bowl
    .map(({ id, name }) => {
      const sent = balls.filter((b) => b.bowlerId === id);
      const legalBalls = sent.filter((b) => b.isLegal).length;
      const runs = sent.reduce(
        (n, b) =>
          n +
          (b.extraType === "BYE" || b.extraType === "LEG_BYE"
            ? 0
            : b.totalRuns),
        0,
      );
      return {
        id,
        name,
        legalBalls,
        overs: formatOvers(legalBalls),
        runs,
        economy: calculateEconomy(runs, legalBalls),
        wickets: sent.filter((b) => b.wicketType && b.wicketType !== "RUN_OUT")
          .length,
        wides: sent.filter((b) => b.extraType === "WIDE").length,
        noBalls: sent.filter((b) => b.extraType === "NO_BALL").length,
        current: s.currentBowlerId === id,
      };
    })
    .filter((b) => b.current || b.legalBalls + b.wides + b.noBalls > 0);
  return {
    batters,
    bowlers,
    remaining,
    needed: calculateRunsNeeded(s.target ?? 0, s.totalRuns),
    overs: formatOvers(s.legalBalls),
    currentRate: calculateCurrentRunRate(s.totalRuns, s.legalBalls),
    requiredRate: calculateRequiredRunRate(
      s.target ?? 0,
      s.totalRuns,
      remaining,
    ),
  };
}

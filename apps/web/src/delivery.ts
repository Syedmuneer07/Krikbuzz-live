import type { BallEvent } from "@krikbuzz/shared";
export function format(b: BallEvent) {
  if (b.isWicket) return "W";
  const suffix = {
    NONE: "",
    WIDE: "wd",
    NO_BALL: "nb",
    BYE: "b",
    LEG_BYE: "lb",
  }[b.extraType];
  return b.totalRuns ? b.totalRuns + suffix : "•";
}
export function describe(b: BallEvent) {
  const label = b.wicketType
    ? "Wicket · " + b.wicketType.toLowerCase().replace("_", " ")
    : b.extraType !== "NONE"
      ? b.extraType.toLowerCase().replace("_", " ") + " · " + b.totalRuns
      : b.batterRuns === 4
        ? "FOUR"
        : b.batterRuns === 6
          ? "SIX"
          : b.totalRuns === 0
            ? "Dot ball"
            : b.totalRuns + " run" + (b.totalRuns === 1 ? "" : "s");
  return b.bowler.name + " to " + b.striker.name + " — " + label;
}

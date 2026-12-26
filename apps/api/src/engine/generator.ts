import { dismissals, type Outcome } from "./scoring.js";
export const weights = {
  dot: 30,
  single: 31,
  double: 10,
  triple: 1,
  four: 12,
  six: 6,
  wicket: 5,
  wide: 3,
  noBall: 2,
  bye: 1,
  legBye: 1,
};
export function generator(
  custom: Partial<typeof weights> = {},
  random = Math.random,
) {
  const entries = Object.entries({ ...weights, ...custom });
  const total = entries.reduce((n, [key, v]) => {
    if (!Object.hasOwn(weights, key) || !Number.isFinite(v) || v < 0)
      throw Error("Invalid weight");
    return n + v;
  }, 0);
  if (!Number.isFinite(total) || total <= 0)
    throw Error("Invalid distribution");
  function draw() {
    const n = random();
    if (!(n >= 0 && n < 1)) throw Error("Invalid sample");
    return n;
  }
  return (): Outcome => {
    let n = draw() * total;
    const kind = entries.find(([, weight]) => (n -= weight) < 0)?.[0];
    const bat: Record<string, number> = {
      dot: 0,
      single: 1,
      double: 2,
      triple: 3,
      four: 4,
      six: 6,
    };
    const extras: Record<string, Outcome["extraType"]> = {
      wide: "WIDE",
      noBall: "NO_BALL",
      bye: "BYE",
      legBye: "LEG_BYE",
    };
    if (!kind) throw Error("Invalid sample");
    const extraType = extras[kind] ?? "NONE";
    return {
      batterRuns: bat[kind] ?? 0,
      extraRuns: Number(extraType !== "NONE"),
      extraType,
      wicketType:
        kind === "wicket"
          ? dismissals[Math.floor(draw() * dismissals.length)]!
          : null,
    };
  };
}

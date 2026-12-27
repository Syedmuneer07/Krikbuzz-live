import { z } from "zod";
import type { MatchSnapshot } from "@krikbuzz/shared";
import type { PrismaClient } from "../generated/prisma/client.js";
import { snapshot } from "../matches/read.js";
import { leaderboard } from "../matches/predictions.js";
import type { Provider } from "./provider.js";

export const refusal = "I cannot answer that from the available match data.";
const intents = {
  scorer:
    /^(?:who (?:is|has) (?:the )?)?(?:top scorer|highest scorer|most runs|scored the most runs)$/,
  score: /^(?:what is (?:the )?)?(?:current |live )?score$/,
  wickets: /^how many wickets (?:have fallen|are down|lost)$/,
  rate: /^(?:what is (?:the )?)?(?:current )?run rate$/,
  required: /^(?:what is (?:the )?)?required run rate$/,
  need: /^how many runs (?:are )?(?:needed|required)(?: to win)?$/,
  left: /^how many balls (?:are )?(?:remaining|left)$/,
  batting: /^who is (?:currently )?batting$/,
  bowling: /^who is (?:currently )?bowling$/,
  bowler: /^who (?:has taken|took|has) (?:the )?most wickets$/,
  boundaries: /^how many boundaries(?: have been (?:hit|scored))?$/,
  sixes: /^how many sixes(?: have been (?:hit|scored))?$/,
  last: /^what happened on the last (?:ball|delivery)$/,
  over: /^what was scored in the last completed over$/,
  winner: /^who won the (?:previous|last) (?:match )?cycle$/,
  target: /^(?:what is (?:the )?)?target$/,
  leader: /^who is leading the (?:prediction )?leaderboard$/,
};
type Intent = keyof typeof intents;
export function classify(question: string) {
  const normalized = question
    .toLowerCase()
    .trim()
    .replace(/[?!.]+$/, "")
    .replace(/\s+/g, " ");
  return (Object.keys(intents) as Intent[]).find((key) =>
    intents[key].test(normalized),
  );
}
function leaders(players: { name: string; value: number }[], unit: string) {
  const max = Math.max(0, ...players.map((p) => p.value));
  if (!max) return "No " + unit + " recorded in this cycle yet.";
  const names = players.filter((p) => p.value === max).map((p) => p.name);
  const quantity = max + " " + (max === 1 ? unit.slice(0, -1) : unit);
  const verb = unit === "runs" ? "scored" : "taken";
  return (
    names.join(", ") +
    (names.length === 1 ? " has " : " have each ") +
    verb +
    " " +
    quantity +
    " in this cycle."
  );
}
export function facts(match: MatchSnapshot, intent: Intent) {
  const active = match.cards.at(-1),
    last = match.recent.at(-1);
  const team = (id: string) => match.teams.find((t) => t.id === id)?.name;
  if (intent === "winner")
    return !match.result
      ? "No previous cycle has finished."
      : match.result.winner
        ? team(match.result.winner) +
          " won cycle " +
          match.result.cycleNumber +
          "."
        : "The previous cycle was tied.";
  if (!active || !match.score) return "No innings has started yet.";
  const batters = match.cards.flatMap((c) => c.batters);
  const bowlers = match.cards.flatMap((c) => c.bowlers);
  const innings = team(active.teamId) + " in innings " + active.inningsNumber;
  switch (intent) {
    case "scorer":
      return leaders(
        batters.map((p) => ({ name: p.name, value: p.runs })),
        "runs",
      );
    case "bowler":
      return leaders(
        bowlers.map((p) => ({ name: p.name, value: p.wickets })),
        "wickets",
      );
    case "score":
      return (
        innings +
        " has " +
        active.runs +
        "/" +
        active.wickets +
        " after " +
        active.overs +
        " overs."
      );
    case "wickets":
      return active.wickets === 1
        ? "One wicket has fallen in the current innings."
        : active.wickets + " wickets have fallen in the current innings.";
    case "rate":
      return active.legalBalls
        ? "Current run rate is " + active.currentRate.toFixed(2) + " per over."
        : "No legal balls yet.";
    case "required":
    case "need":
    case "target":
      if (!active.target) return "The chase has not started yet.";
      if (intent === "target")
        return (
          "The target is " +
          active.target +
          (active.target === 1 ? " run." : " runs.")
        );
      return intent === "need"
        ? active.needed +
            (active.needed === 1
              ? " run needed to win."
              : " runs needed to win.")
        : "Required run rate is " +
            active.requiredRate.toFixed(2) +
            " per over.";
    case "left":
      return (
        active.remaining +
        (active.remaining === 1
          ? " legal ball remaining in this innings."
          : " legal balls remaining in this innings.")
      );
    case "batting":
      return (
        active.batters
          .filter((p) => p.striker || p.nonStriker)
          .map((p) => p.name + (p.striker ? " on strike" : ""))
          .join(" and ") + "."
      );
    case "bowling":
      return active.bowlers.find((p) => p.current)?.name + " is bowling.";
    case "boundaries":
    case "sixes": {
      const count = batters.reduce(
        (total, p) => total + p.sixes + (intent === "boundaries" ? p.fours : 0),
        0,
      );
      const label =
        count === 1 ? (intent === "boundaries" ? "boundary" : "six") : intent;
      return count + " " + label + " in this cycle.";
    }
    case "last":
      return last
        ? last.bowler.name +
            " to " +
            last.striker.name +
            ", " +
            last.totalRuns +
            (last.totalRuns === 1 ? " run" : " runs") +
            (last.extraType === "NONE"
              ? ""
              : ", " + last.extraType.toLowerCase().replace("_", " ")) +
            (last.wicketType
              ? ", wicket by " + last.wicketType.toLowerCase().replace("_", " ")
              : "") +
            "."
        : "No deliveries yet.";
    case "over":
      return match.lastOver
        ? "Innings " +
            match.lastOver.inningsNumber +
            ", over " +
            match.lastOver.over +
            " produced " +
            match.lastOver.runs +
            (match.lastOver.runs === 1 ? " run." : " runs.")
        : "No completed over in this cycle yet.";
    default:
      return refusal;
  }
}
export async function ask(
  db: PrismaClient,
  id: string,
  question: string,
  provider?: Provider,
  signal = AbortSignal.timeout(5000),
) {
  const intent = classify(question);
  if (intent === "leader") {
    return db.$transaction(
      async (tx) => {
        const match = await tx.match.findUnique({
          where: { id },
          select: { currentSeq: true },
        });
        if (!match) throw { status: 404 };
        const leader = (await leaderboard(tx, id)).leaderboard[0];
        return {
          answer: leader
            ? leader.name +
              " leads with " +
              leader.points +
              (leader.points === 1 ? " point." : " points.")
            : "No settled predictions yet.",
          seq: match.currentSeq,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
  const match = await snapshot(db, id);
  if (!match) throw { status: 404 };
  if (!intent) return { answer: refusal, seq: match.seq };
  const answer = facts(match, intent);
  if (provider) {
    try {
      const options = [answer, "From the match data, " + answer];
      const choice = z
        .strictObject({ choice: z.int().min(0).max(1) })
        .parse(
          await provider(
            "Select the clearest verified answer. Return {choice:0} or {choice:1}.",
            { intent, options },
            signal,
          ),
        );
      return { answer: options[choice.choice]!, seq: match.seq };
    } catch {
      /* Preserve the authoritative answer on timeout or invalid output. */
    }
  }
  return { answer, seq: match.seq };
}

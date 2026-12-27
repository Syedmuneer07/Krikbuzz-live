import { z } from "zod";
import { CommentarySchema, type BallEvent } from "@krikbuzz/shared";
import type { Provider } from "./provider.js";

export async function commentary(
  provider: Provider,
  ball: BallEvent,
  signal: AbortSignal,
) {
  const batter = ball.striker.name,
    bowler = ball.bowler.name;
  const runs = ball.batterRuns;
  const outcome = ball.wicketType
    ? batter + " is out, " + ball.wicketType.toLowerCase().replace("_", " ")
    : ball.extraType !== "NONE"
      ? ball.extraType.toLowerCase().replace("_", " ") +
        ", " +
        ball.extraRuns +
        " extra" +
        (ball.extraRuns === 1 ? "" : "s") +
        (runs ? " and " + runs + " off the bat" : "")
      : runs === 0
        ? "dot ball"
        : runs === 4
          ? "four runs"
          : runs === 6
            ? "six runs"
            : runs + " run" + (runs === 1 ? "" : "s");
  // Constrain prose to complete factual alternatives, including the delivery participants.
  const choices = [
    bowler + " to " + batter + " — " + outcome + ".",
    outcome.charAt(0).toUpperCase() +
      outcome.slice(1) +
      " - " +
      bowler +
      " to " +
      batter +
      ".",
    bowler +
      " to " +
      batter +
      " — " +
      outcome +
      ", " +
      ball.score.runs +
      "/" +
      ball.score.wickets +
      ".",
  ];
  const result = z
    .strictObject({ commentary: CommentarySchema })
    .parse(
      await provider(
        "Choose one concise line verbatim from choices. Return {commentary:string}.",
        { matchId: ball.matchId, seq: ball.seq, choices },
        signal,
      ),
    );
  if (!choices.includes(result.commentary))
    throw Error("Unverified commentary");
  return result.commentary;
}
export async function summarize(
  provider: Provider,
  score: string,
  highlights: string[],
  signal: AbortSignal,
) {
  const choices = [
    "Innings complete with " + score + ".",
    "The innings closes at " + score + ".",
  ];
  const result = z
    .strictObject({
      summary: CommentarySchema,
      highlights: z.array(CommentarySchema).length(3),
    })
    .parse(
      await provider(
        "Choose a summary verbatim from choices and order all three highlights verbatim. Return {summary:string,highlights:string[]}.",
        { choices, highlights },
        signal,
      ),
    );
  if (
    !choices.includes(result.summary) ||
    new Set(result.highlights).size !== 3 ||
    !result.highlights.every((line) => highlights.includes(line))
  )
    throw Error("Unverified summary");
  return result;
}

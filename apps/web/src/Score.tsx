import type { MatchSnapshot } from "@krikbuzz/shared";
import { Activity } from "lucide-react";
import { format } from "./delivery";

type Card = MatchSnapshot["cards"][number];
export function Scoreboard({ match }: { match: MatchSnapshot }) {
  const active = match.cards.at(-1);
  const result = match.result;
  return (
    <>
      <section className="score-panel score-hero">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold tracking-widest uppercase text-slate-300">
          <span>
            {match.oversLimit === 20 ? "T20" : match.oversLimit + " overs"} ·
            Cycle {match.cycleNumber || "—"}
          </span>
          <span className="score-state">
            <Activity size={14} aria-hidden />
            {match.status === "LIVE"
              ? "Live"
              : " " +
                (match.status === "COMPLETED" ? "Complete" : "Scheduled")}{" "}
            | {active ? "Innings " + active.inningsNumber : "Awaiting play"}
          </span>
        </div>
        <h1 className="score-title">{match.title}</h1>
        <div className="score-teams">
          {match.teams.map((team, index) => {
            const card = match.cards.find((c) => c.teamId === team.id);
            return (
              <div key={team.id} className={index ? "pl-4 sm:pl-10" : "pr-2"}>
                <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold sm:text-2xl">
                  <span
                    className={
                      "h-5 w-1.5 rounded " +
                      (index ? "bg-amber-300" : "bg-blue-400")
                    }
                  />
                  {team.name}
                  {card && card.id === active?.id && (
                    <span className="text-xs text-emerald-300">BAT</span>
                  )}
                </h2>
                <div className="team-score">
                  {card ? card.runs + "/" + card.wickets : "—"}
                </div>
                <p className="text-sm text-slate-300">
                  {card ? card.overs + " overs" : "Yet to bat"}
                </p>
              </div>
            );
          })}
        </div>
        {active && (
          <>
            <div className="score-metrics">
              {[
                ["Run rate", active.currentRate.toFixed(2)],
                ["Extras", active.extras],
                ["Balls left", active.remaining],
                ...(active.target
                  ? [
                      ["Target", active.target],
                      ["Required rate", active.requiredRate.toFixed(2)],
                    ]
                  : []),
              ].map(([label, value]) => (
                <div key={label}>
                  <div className="text-xs text-slate-400">{label}</div>
                  <strong className="text-lg">{value}</strong>
                </div>
              ))}
            </div>
            {active.target && (
              <p className="mt-4 font-semibold text-emerald-300">
                {match.teams.find((t) => t.id === active.teamId)?.name} need{" "}
                {active.needed} from {active.remaining} balls
              </p>
            )}
          </>
        )}
        {!active && (
          <p className="text-slate-300">Waiting for the first delivery.</p>
        )}
      </section>
      {result && (
        <p className="rounded-xl bg-emerald-300/10 p-3 text-sm text-emerald-200">
          Cycle {result.cycleNumber} ·{" "}
          {result.by === "tie"
            ? "Match tied"
            : match.teams.find((t) => t.id === result.winner)?.name +
              " won by " +
              result.margin +
              " " +
              result.by}
        </p>
      )}
    </>
  );
}
export function CurrentOver({ over }: { over: MatchSnapshot["currentOver"] }) {
  if (!over) return null;
  return (
    <section className="panel">
      <h2>
        Current over <span className="text-emerald-300">{over.number}</span>
      </h2>
      <div className="flex flex-wrap gap-2">
        {over.balls.map((b) => (
          <span
            key={b.seq}
            aria-label={`Delivery ${b.deliveryIndex}, ${b.isWicket ? "wicket" : b.totalRuns + " runs"}`}
            className={
              "grid min-h-9 min-w-9 place-items-center rounded-full px-1 font-bold " +
              (b.isWicket
                ? "bg-rose-400 text-slate-950"
                : b.batterRuns >= 4
                  ? "bg-emerald-300 text-slate-950"
                  : "bg-slate-700")
            }
          >
            {format(b)}
          </span>
        ))}
        {!over.balls.length && (
          <span className="text-sm text-slate-400">New over</span>
        )}
      </div>
    </section>
  );
}
export function Players({ card, all = false }: { card: Card; all?: boolean }) {
  return (
    <section className="panel grid gap-6">
      <div>
        <h2>{all ? "Batting" : "At the crease"}</h2>
        <table aria-label="Batting figures">
          <thead>
            <tr>
              <th scope="col">Batter</th>
              <th scope="col">R</th>
              <th scope="col">B</th>
              <th scope="col">4s</th>
              <th scope="col">6s</th>
              <th scope="col">SR</th>
            </tr>
          </thead>
          <tbody>
            {card.batters
              .filter((p) => all || p.striker || p.nonStriker)
              .map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    {p.name}
                    {p.striker && (
                      <span aria-label="striker" className="text-emerald-300">
                        {" "}
                        *
                      </span>
                    )}
                    {p.dismissed && (
                      <small className="block text-slate-400">out</small>
                    )}
                  </th>
                  <td>{p.runs}</td>
                  <td>{p.balls}</td>
                  <td>{p.fours}</td>
                  <td>{p.sixes}</td>
                  <td>{p.strikeRate.toFixed(1)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <div>
        <h2>{all ? "Bowling" : "Current bowler"}</h2>
        <table>
          <thead>
            <tr>
              <th scope="col">Bowler</th>
              <th scope="col">O</th>
              <th scope="col">R</th>
              <th scope="col">W</th>
              <th scope="col">Econ</th>
            </tr>
          </thead>
          <tbody>
            {card.bowlers
              .filter((p) => all || p.current)
              .map((p) => (
                <tr key={p.id}>
                  <th>
                    {p.name}
                    <small className="block font-normal text-slate-400">
                      {p.wides} wd · {p.noBalls} nb
                    </small>
                  </th>
                  <td>{p.overs}</td>
                  <td>{p.runs}</td>
                  <td>{p.wickets}</td>
                  <td>{p.economy.toFixed(2)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

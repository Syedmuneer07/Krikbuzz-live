import { Predictions, Leaderboard } from "./Predictions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Radio, RefreshCw } from "lucide-react";
import {
  BallHistoryResponseSchema,
  HealthResponseSchema,
  MatchSnapshotSchema,
  type BallEvent,
} from "@krikbuzz/shared";
import { Header } from "./Header";
import { getJson } from "./api";
import { Scoreboard, CurrentOver, Players } from "./Score";
import { describe, format } from "./delivery";
import { useFeed } from "./useFeed";
import "./style.css";

function Feed({ balls, full = false }: { balls: BallEvent[]; full?: boolean }) {
  const [page, setPage] = useState<number[]>([]);
  const before = page.at(-1);
  const history = useQuery({
    queryKey: ["older", before],
    enabled: !!before,
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/demo/history?before=${before}`,
        BallHistoryResponseSchema,
        signal,
      ),
    gcTime: 0,
    retry: false,
  });
  const rows = before
    ? (history.data?.balls ?? [])
    : balls.slice(full ? -30 : -6);
  return (
    <section className="panel">
      <h2>{full ? "Ball-by-ball" : "Recent deliveries"}</h2>
      {history.isFetching ? (
        <p>Loading?</p>
      ) : history.isError ? (
        <button onClick={() => void history.refetch()}>Retry history</button>
      ) : (
        !rows.length && <p className="text-slate-400">No deliveries yet.</p>
      )}
      <ol className="divide-y divide-white/10">
        {[...rows].reverse().map((b) => (
          <li
            key={b.seq}
            data-seq={b.seq}
            className={
              "flex items-center gap-3 py-3 " +
              (b.isWicket || b.batterRuns >= 4 ? "highlight" : "")
            }
          >
            <span
              className={
                "grid min-h-9 min-w-9 place-items-center rounded-lg font-bold " +
                (b.isWicket
                  ? "bg-rose-400/15 text-rose-300"
                  : b.batterRuns >= 4
                    ? "bg-emerald-300/15 text-emerald-300"
                    : "bg-white/5")
              }
            >
              {format(b)}
            </span>
            <div className="text-sm">
              <p className="mb-1 text-xs text-slate-400">
                Cycle {b.cycleNumber} ? Inn {b.inningsNumber} ? Over {b.over} ?
                #{b.seq}
              </p>
              {describe(b)}
            </div>
          </li>
        ))}
      </ol>
      {full && (
        <div className="flex flex-wrap justify-between gap-3 text-sm font-semibold text-emerald-300">
          {before && (
            <button onClick={() => setPage(page.slice(0, -1))}>Newer</button>
          )}
          {rows[0] && rows[0].seq > 1 && (
            <button onClick={() => setPage([...page, rows[0]!.seq])}>
              Older deliveries
            </button>
          )}
          {before && <button onClick={() => setPage([])}>Latest</button>}
        </div>
      )}
    </section>
  );
}
const tabs = ["Live", "Scorecard", "Ball-by-ball"];
export function Dashboard() {
  const [tab, setTab] = useState(0);
  const health = useQuery({
    queryKey: ["/api/health"],
    queryFn: ({ signal }) =>
      getJson("/api/health", HealthResponseSchema, signal),
    refetchInterval: 30000,
    retry: false,
  });
  const initial = useQuery({
    queryKey: ["demo"],
    queryFn: ({ signal }) =>
      getJson("/api/matches/demo", MatchSnapshotSchema, signal),
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
  });
  const { card, status, recent } = useFeed(initial.data);
  const active = card?.cards.at(-1);
  const latest = recent.at(-1);
  return (
    <div className="mx-auto max-w-6xl px-4 pb-6 sm:px-8">
      <Header />
      <main>
        <div className="my-6 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-bold uppercase tracking-widest text-slate-300">
            Match centre ? Demo
          </span>
          <span
            role="status"
            className={
              "flex items-center gap-2 text-sm font-semibold " +
              (status === "Live" ? "text-emerald-300" : "text-amber-200")
            }
          >
            <Radio size={16} />
            {initial.isError
              ? "Error"
              : status === "Live"
                ? card?.status === "LIVE"
                  ? "Live feed"
                  : "Connected"
                : status}
          </span>
        </div>
        {!card ? (
          initial.isError ? (
            <div className="panel" role="alert">
              Match unavailable.{" "}
              <button
                className="text-emerald-300"
                onClick={() => void initial.refetch()}
              >
                Retry
              </button>
            </div>
          ) : (
            <div className="panel h-72 motion-safe:animate-pulse" role="status">
              Loading match?
            </div>
          )
        ) : (
          <>
            <Scoreboard match={card} />
            <p className="sr-only" aria-live="polite">
              {latest && describe(latest)}
            </p>
            <div
              className="my-5 flex border-b border-white/10"
              role="tablist"
              aria-label="Match views"
            >
              {tabs.map((label, index) => (
                <button
                  key={label}
                  id={"tab" + index}
                  role="tab"
                  aria-controls="view"
                  tabIndex={tab === index ? 0 : -1}
                  aria-selected={tab === index}
                  className={
                    "min-h-12 flex-1 border-b-2 text-sm font-bold " +
                    (tab === index
                      ? "border-emerald-300 text-emerald-300"
                      : "border-transparent text-slate-300")
                  }
                  onClick={() => setTab(index)}
                  onKeyDown={(e) => {
                    const n = (
                      {
                        ArrowRight: (index + 1) % 3,
                        ArrowLeft: (index + 2) % 3,
                        Home: 0,
                        End: 2,
                      } as Record<string, number>
                    )[e.key];
                    if (n !== undefined) {
                      e.preventDefault();
                      setTab(n);
                      document.getElementById("tab" + n)?.focus();
                    }
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="view" aria-labelledby={"tab" + tab}>
              {tab === 0 ? (
                <div className="grid items-start gap-4 md:grid-cols-[1.2fr_1fr]">
                  <div className="grid min-w-0 gap-4">
                    <CurrentOver over={card.currentOver} />
                    {active && <Players card={active} />}
                  </div>
                  <div className="grid min-w-0 gap-4">
                    <Predictions match={card} />
                    <Leaderboard matchId={card.id} />
                    <Feed balls={recent} />
                  </div>
                </div>
              ) : tab === 1 ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {!card.cards.length && "No innings yet."}
                  {card.cards.map((c) => (
                    <section key={c.id}>
                      <h2 className="mb-3 font-bold">
                        {card.teams.find((t) => t.id === c.teamId)?.name} ?{" "}
                        {c.runs}/{c.wickets} ({c.overs}) ? {c.extras} extras
                      </h2>
                      <Players card={c} all />
                    </section>
                  ))}
                </div>
              ) : (
                <Feed balls={recent} full />
              )}
            </div>
          </>
        )}
      </main>
      <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 py-5 text-sm text-slate-400">
        Krikbuzz Live ? Simulated cricket
        <button
          className="flex items-center gap-2"
          onClick={() => void health.refetch()}
          disabled={health.isFetching}
        >
          API{" "}
          <span>
            {health.isPending
              ? "Checking?"
              : health.isError
                ? "Retry"
                : "Healthy"}
          </span>
          <RefreshCw size={14} />
        </button>
      </footer>
    </div>
  );
}

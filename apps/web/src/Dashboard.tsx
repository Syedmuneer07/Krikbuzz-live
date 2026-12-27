import { MatchArchive } from "./MatchArchive";
import { FanChat } from "./FanChat";
import { Ask } from "./Ask";
import { Predictions, Leaderboard } from "./Predictions";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Radio,
  RefreshCw,
  Activity,
  List,
  Table2,
  MessageCircle,
  Sparkles,
} from "lucide-react";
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
    <section className="panel delivery-feed">
      <h2>{full ? "Ball-by-ball" : "Recent deliveries"}</h2>
      {history.isFetching ? (
        <p>Loading…</p>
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
            <div className="min-w-0 wrap-anywhere text-sm">
              <p className="mb-1 text-xs text-slate-400">
                Cycle {b.cycleNumber} · Inn {b.inningsNumber} · Over {b.over},
                delivery {b.deliveryIndex} · #{b.seq}
              </p>
              {b.commentary ?? describe(b)}{" "}
              <span
                className={
                  b.commentary ? "delivery-source ai-source" : "delivery-source"
                }
              >
                {b.commentary ? "AI commentary" : "Ball data"}
              </span>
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
function Summaries({
  card,
  status,
}: {
  card: import("@krikbuzz/shared").MatchSnapshot;
  status: import("@krikbuzz/shared").ConnectionStatus;
}) {
  return (
    <section className="panel">
      <h2>Innings summaries</h2>
      {!card.summaries?.length && (
        <p className="text-sm text-slate-300">
          {status === "Offline" || status === "Error"
            ? "Summary updates are temporarily unavailable."
            : card.cards.length > 1 || card.result
              ? "Awaiting a published summary."
              : "Summaries appear after an innings finishes."}
        </p>
      )}
      {card.summaries?.map((item) => (
        <details key={item.innings} className="summary-entry" open>
          <summary>
            Cycle {item.cycleNumber} | Innings {item.inningsNumber}
          </summary>
          <p className="mt-3">{item.summary}</p>
          <ul className="mt-2 list-disc pl-5 text-sm text-slate-300">
            {item.highlights.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      ))}
    </section>
  );
}
const tabs = [
  { label: "Live", Icon: Activity },
  { label: "Scorecard", Icon: Table2 },
  { label: "Ball-by-ball", Icon: List },
];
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
    <div className="mx-auto max-w-[1440px] px-4 sm:px-8 xl:px-12 pb-6 sm:px-8">
      <a
        href="#match"
        className="sr-only focus:not-sr-only focus:block text-emerald-300"
      >
        Skip to match
      </a>
      <Header />
      <main id="match">
        <div className="match-toolbar">
          <span className="text-xs font-bold uppercase tracking-widest text-slate-300">
            Match centre · Demo
          </span>
          <span
            role="status"
            className={
              "connection-pill " +
              (status === "Live" ? "text-emerald-300" : "text-amber-200")
            }
          >
            <Radio size={16} />
            {initial.isError
              ? "Match API unavailable"
              : status === "Live"
                ? card?.status === "LIVE"
                  ? "Live feed"
                  : "Connected"
                : status === "Error" || status === "Offline"
                  ? "Disconnected"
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
            <div className="panel h-64 motion-safe:animate-pulse" role="status">
              Loading match…
            </div>
          )
        ) : (
          <>
            <Scoreboard match={card} />
            <p className="sr-only" aria-live="polite">
              {latest && describe(latest)}
            </p>
            <div className="match-tabs" role="tablist" aria-label="Match views">
              {tabs.map(({ label, Icon }, index) => (
                <button
                  key={label}
                  id={"tab" + index}
                  role="tab"
                  aria-controls="view"
                  tabIndex={tab === index ? 0 : -1}
                  aria-selected={tab === index}
                  className={
                    "match-tab " +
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
                  <Icon size={16} aria-hidden />
                  {label}
                </button>
              ))}
            </div>
            {tab === 0 && (
              <nav aria-label="Match tools" className="match-tools">
                <a href="#fan-chat">
                  <MessageCircle size={15} aria-hidden />
                  Fan chat
                </a>
                <a href="#ask-match">
                  <Sparkles size={15} aria-hidden />
                  Ask the match
                </a>
              </nav>
            )}
            <div
              role="tabpanel"
              id="view"
              tabIndex={0}
              aria-labelledby={"tab" + tab}
            >
              {tab === 0 ? (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                  <div className="grid min-w-0 gap-4">
                    <CurrentOver over={card.currentOver} />
                    {active && <Players card={active} />}
                    <Feed balls={recent} />
                    <Summaries card={card} status={status} />
                  </div>
                  <div className="grid min-w-0 gap-4">
                    <div id="fan-chat">
                      <FanChat matchId={card.id} status={status} />
                    </div>
                    <div id="ask-match">
                      <Ask matchId={card.id} />
                    </div>
                    <Predictions match={card} />
                    <Leaderboard matchId={card.id} />
                    <MatchArchive
                      matchId={card.id}
                      cycleNumber={card.cycleNumber}
                    />
                  </div>
                </div>
              ) : tab === 1 ? (
                <div className="grid gap-4 lg:grid-cols-2">
                  {!card.cards.length && "No innings yet."}
                  {card.cards.map((c) => (
                    <section key={c.id}>
                      <h2 className="mb-3 font-bold">
                        {card.teams.find((t) => t.id === c.teamId)?.name} ·{" "}
                        {c.runs}/{c.wickets} ({c.overs}) · {c.extras}{" "}
                        {c.extras === 1 ? "extra" : "extras"}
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
        Krikbuzz Live · Simulated cricket
        <button
          className="flex items-center gap-2"
          onClick={() => void health.refetch()}
          disabled={health.isFetching}
        >
          API{" "}
          <span>
            {health.isPending
              ? "Checking…"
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

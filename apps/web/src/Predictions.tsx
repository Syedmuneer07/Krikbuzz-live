import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  PredictionBucketSchema,
  PredictionHistorySchema,
  LeaderboardResponseSchema,
  type PredictionBucket,
  type MatchSnapshot,
  type PredictionResponse,
} from "@krikbuzz/shared";
import { getJson, predict, HttpError } from "./api";
import { useSession } from "./session";

type Entry = PredictionResponse["prediction"];
function Choice({
  match,
  submitted,
  save,
}: {
  match: MatchSnapshot;
  submitted?: Entry;
  save: (entry: Entry) => void;
}) {
  const user = useSession((s) => s.user);
  const client = useQueryClient();
  const [pick, setPick] = useState<PredictionBucket>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const { innings, nextPredictableOver: over } = match;
  const open = !!innings && !!over && !error;
  async function submit() {
    if (!pick || !innings || !over || pending.current || submitted || error)
      return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    try {
      const data = await predict(
        match.id,
        { innings, over, bucket: pick },
        controller.signal,
      );
      if (!controller.signal.aborted) save(data.prediction);
    } catch (e) {
      if (controller.signal.aborted) return;
      void client.invalidateQueries({
        queryKey: ["predictions", match.id, user?.id],
      });
      if (e instanceof HttpError && e.status === 409)
        setError("Window closed or already submitted. Check your history.");
      else
        setError(
          "Cannot confirm your prediction. Refresh your history before trying again.",
        );
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  return (
    <>
      <div className="flex flex-wrap justify-between gap-2">
        <h2>Predict over {over ?? match.currentOver?.number ?? "—"}</h2>
        <strong className={open ? "text-emerald-300" : "text-slate-400"}>
          {open ? "OPEN" : "LOCKED"}
        </strong>
      </div>
      <p className="mb-3 text-sm text-slate-300">
        Innings {match.cards.at(-1)?.inningsNumber ?? "—"} · Total runs
        including extras
      </p>
      <fieldset
        className="grid grid-cols-3 gap-2"
        disabled={
          !open || !!submitted || busy || !!error || user?.role !== "fan"
        }
      >
        {PredictionBucketSchema.options.map((bucket) => (
          <button
            key={bucket}
            aria-pressed={(submitted?.bucket ?? pick) === bucket}
            onClick={() => setPick(bucket)}
            className="rounded-xl border border-slate-600 font-semibold aria-pressed:border-emerald-300 aria-pressed:bg-emerald-300/15 aria-pressed:text-emerald-300"
          >
            {bucket}
          </button>
        ))}
      </fieldset>
      {!user ? (
        <p className="mt-4 text-sm">
          <Link className="text-emerald-300 underline" to="/login">
            Log in
          </Link>{" "}
          or{" "}
          <Link className="text-emerald-300 underline" to="/register">
            register
          </Link>{" "}
          to predict.
        </p>
      ) : user.role === "admin" ? (
        <p className="mt-3">Predictions are for fans.</p>
      ) : submitted ? (
        <p role="status" className="mt-3 text-emerald-300">
          Submitted · {submitted.bucket} runs · Pending settlement
        </p>
      ) : error ? (
        <p role="alert" className="mt-3 text-amber-200">
          {error}
        </p>
      ) : (
        <button
          className="mt-4 w-full rounded-xl bg-emerald-300 font-bold text-slate-950 disabled:opacity-50"
          disabled={!open || !pick || busy}
          onClick={submit}
        >
          {busy ? "Submitting…" : "Submit prediction"}
        </button>
      )}
    </>
  );
}
export function Predictions({ match }: { match: MatchSnapshot }) {
  const user = useSession((s) => s.user);
  const client = useQueryClient();
  const [pages, setPages] = useState<string[]>([]);
  useEffect(() => setPages([]), [user?.id]);
  const key = ["predictions", match.id, user?.id];
  const history = useQuery({
    queryKey: key,
    enabled: user?.role === "fan",
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/${match.id}/predictions`,
        PredictionHistorySchema,
        signal,
      ),
    retry: false,
  });
  const before = pages.at(-1);
  const older = useQuery({
    queryKey: [...key, before],
    enabled: !!before && user?.role === "fan",
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/${match.id}/predictions?before=${before}`,
        PredictionHistorySchema,
        signal,
      ),
    retry: false,
  });
  const page = before ? older : history;
  const submitted = history.data?.predictions.find(
    (p) => p.innings === match.innings && p.over === match.nextPredictableOver,
  );
  function save(entry: Entry) {
    client.setQueryData(key, (old) => {
      const data = PredictionHistorySchema.parse(
        old ?? { predictions: [], nextCursor: null },
      );
      return {
        ...data,
        predictions: [
          entry,
          ...data.predictions.filter((p) => p.id !== entry.id),
        ].slice(0, 20),
      };
    });
    setPages([]);
    void client.invalidateQueries({ queryKey: key });
  }
  return (
    <section className="panel">
      {user?.role === "fan" && !history.data ? (
        history.isError ? (
          <button onClick={() => void history.refetch()}>
            Retry predictions
          </button>
        ) : (
          <p>Loading predictions…</p>
        )
      ) : (
        <Choice
          key={match.innings + "-" + match.nextPredictableOver}
          match={match}
          submitted={submitted}
          save={save}
        />
      )}
      {user?.role === "fan" && (
        <details open className="mt-4 border-t border-white/10 pt-3">
          <summary className="cursor-pointer font-semibold">
            My predictions
          </summary>
          {page.isError ? (
            <button onClick={() => void page.refetch()}>Retry history</button>
          ) : page.isPending ? (
            <p>Loading…</p>
          ) : !page.data.predictions.length ? (
            <p className="mt-2 text-sm text-slate-400">No predictions yet.</p>
          ) : (
            page.data.predictions.map((p) => (
              <div className="mt-3 text-sm" key={p.id}>
                <p className="text-slate-400">
                  {match.title} · Cycle {p.cycleNumber} · Innings{" "}
                  {p.inningsNumber} · Over {p.over}
                </p>
                <p>
                  {p.bucket} runs ·{" "}
                  {p.status === "pending"
                    ? "Pending"
                    : p.status === "abandoned"
                      ? "Abandoned"
                      : (p.status === "correct" ? "Correct" : "Incorrect") +
                        " · " +
                        p.actualRuns +
                        " runs · " +
                        p.points +
                        " pts"}
                </p>
              </div>
            ))
          )}
          <div className="flex gap-4 text-emerald-300">
            {before && (
              <button onClick={() => setPages(pages.slice(0, -1))}>
                Newer
              </button>
            )}
            {page.data?.nextCursor && (
              <button
                onClick={() => setPages([...pages, page.data!.nextCursor!])}
              >
                Older
              </button>
            )}
          </div>
        </details>
      )}
    </section>
  );
}
export function Leaderboard({ matchId }: { matchId: string }) {
  const user = useSession((s) => s.user);
  const ranking = useQuery({
    queryKey: ["predictions", matchId, "leaderboard"],
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/${matchId}/leaderboard`,
        LeaderboardResponseSchema,
        signal,
      ),
    retry: false,
  });
  const entries = ranking.data?.leaderboard;
  const mine = entries?.find((row) => row.userId === user?.id);
  return (
    <section className="panel">
      <h2>Leaderboard</h2>
      {mine && (
        <p className="mb-3 text-sm text-emerald-300">Your rank #{mine.rank}</p>
      )}
      {ranking.isError ? (
        <button onClick={() => void ranking.refetch()}>
          Retry leaderboard
        </button>
      ) : !entries ? (
        <div
          role="status"
          className="h-24 rounded-lg bg-slate-800 motion-safe:animate-pulse"
        >
          Loading rankings…
        </div>
      ) : !entries.length ? (
        <p className="text-slate-400">Rankings appear after settlement.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Fan</th>
              <th>Pts</th>
              <th>Correct</th>
              <th>Accuracy</th>
            </tr>
          </thead>
          <tbody>
            {entries.map((row) => (
              <tr
                key={row.userId}
                className={
                  row === mine
                    ? "bg-emerald-300/10 text-emerald-300"
                    : row.rank <= 3
                      ? "text-amber-200"
                      : ""
                }
              >
                <th>
                  #{row.rank} {row.name}
                  {row === mine ? " (you)" : ""}
                </th>
                <td>{row.points}</td>
                <td>
                  {row.correctPredictions}/{row.totalPredictions}
                </td>
                <td>{row.accuracy}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

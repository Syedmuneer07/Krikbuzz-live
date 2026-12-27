import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { MatchArchiveSchema } from "@krikbuzz/shared";
import { getJson } from "./api";

export function MatchArchive({
  matchId,
  cycleNumber,
}: {
  matchId: string;
  cycleNumber: number;
}) {
  const [pages, setPages] = useState<number[]>([]);
  const before = pages.at(-1);
  const archive = useQuery({
    queryKey: ["match-archive", matchId, cycleNumber, before],
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/${encodeURIComponent(matchId)}/archive${before ? "?before=" + before : ""}`,
        MatchArchiveSchema,
        signal,
      ),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  return (
    <section className="panel" aria-labelledby="archive-heading">
      <h2 id="archive-heading">Past matches</h2>
      {archive.isPending && <p role="status">Loading match results...</p>}
      {archive.isError && (
        <p role="alert">
          Match results are unavailable.{" "}
          <button
            type="button"
            className="text-emerald-300 underline"
            onClick={() => void archive.refetch()}
          >
            Retry
          </button>
        </p>
      )}
      {archive.data?.matches.length === 0 && <p>No completed matches yet.</p>}
      {archive.data?.matches.map((match) => (
        <article
          key={match.cycleNumber}
          className="border-b border-white/10 py-3"
        >
          <h3 className="font-semibold">Demo match {match.cycleNumber}</h3>
          {match.endedAt && (
            <time className="text-xs text-slate-300" dateTime={match.endedAt}>
              {new Date(match.endedAt).toLocaleString()}
            </time>
          )}
          <ul className="my-2 text-sm text-slate-200">
            {match.innings.map((innings) => (
              <li key={innings.team}>
                {innings.team} {innings.runs}/{innings.wickets} ({innings.overs}{" "}
                overs)
              </li>
            ))}
          </ul>
          <p className="text-sm font-semibold text-emerald-300">
            {match.winner ? match.winner + " won" : "Tied match"}
          </p>
        </article>
      ))}
      <div className="mt-3 flex flex-wrap gap-4 text-sm text-emerald-300">
        {before && (
          <button
            type="button"
            className="underline"
            disabled={archive.isFetching}
            onClick={() => setPages(pages.slice(0, -1))}
          >
            Newer results
          </button>
        )}
        {archive.data?.nextCursor && (
          <button
            type="button"
            className="underline"
            disabled={archive.isFetching}
            onClick={() => setPages([...pages, archive.data!.nextCursor!])}
          >
            Older results
          </button>
        )}
      </div>
    </section>
  );
}

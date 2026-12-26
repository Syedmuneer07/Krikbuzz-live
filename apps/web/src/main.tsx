import { createRoot } from "react-dom/client";
import { BrowserRouter, Routes, Route } from "react-router";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { create } from "zustand";
import { Activity, ChevronDown, RefreshCw } from "lucide-react";
import { HEALTH_PATH, HealthResponseSchema } from "@krikbuzz/shared";
import { getJson } from "./api";
import "./style.css";

const client = new QueryClient();
const useDetails = create<{ open: boolean; toggle: () => void }>((set) => ({
  open: false,
  toggle: () => set((s) => ({ open: !s.open })),
}));
function Dashboard() {
  const { open, toggle } = useDetails();
  const health = useQuery({
    queryKey: [HEALTH_PATH],
    queryFn: ({ signal }) => getJson(HEALTH_PATH, HealthResponseSchema, signal),
    retry: false,
    refetchInterval: 30000,
  });
  const busy = health.isFetching || health.isPending;
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-6 sm:px-12">
      <header className="flex items-center gap-3 border-b border-white/10 py-6 text-xl font-black tracking-tight">
        <Activity
          aria-hidden
          className="size-9 rounded-xl bg-emerald-300 p-2 text-slate-950"
        />
        <span>
          Krikbuzz <span className="text-emerald-300">Live</span>
        </span>
      </header>
      <main className="my-auto py-16">
        <p className="font-mono text-xs uppercase tracking-[.2em] text-emerald-300">
          01 / Foundation
        </p>
        <h1 className="mt-4 text-4xl font-bold tracking-tight sm:text-6xl">
          Development status
        </h1>
        <p className="mt-5 text-lg text-slate-300">
          The match centre is under development. Scores and commentary aren’t
          available yet.
        </p>
        <section
          aria-label="Backend health"
          className="mt-10 rounded-2xl border border-white/10 bg-slate-900/90 px-6 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-5 py-7">
            <div>
              <h2 className="text-sm text-slate-300">Backend API</h2>
              <p
                role="status"
                className="mt-1 flex items-center gap-3 text-2xl font-semibold"
              >
                <span
                  className={
                    "size-3 rounded-full " +
                    (busy
                      ? "bg-slate-400"
                      : health.isError
                        ? "bg-amber-300"
                        : "bg-emerald-300")
                  }
                />
                {busy
                  ? "Checking…"
                  : health.isError
                    ? "Connection failed"
                    : "Healthy"}
              </p>
            </div>
            <button
              disabled={busy}
              onClick={() => void health.refetch()}
              className="flex items-center gap-2 rounded-lg bg-emerald-300 px-5 py-3 font-semibold text-slate-950 hover:bg-emerald-200 disabled:opacity-70"
            >
              <RefreshCw aria-hidden size={17} />
              {health.isError ? "Retry" : "Check again"}
            </button>
          </div>
          <div className="border-t border-white/10">
            <button
              aria-expanded={open}
              onClick={toggle}
              className="flex w-full items-center justify-between py-4 text-sm text-slate-300"
            >
              Health check details
              <ChevronDown
                aria-hidden
                size={18}
                className={open ? "rotate-180" : ""}
              />
            </button>
            {open && (
              <p className="pb-5 text-sm text-slate-300">
                <code>GET {HEALTH_PATH}</code> checks the HTTP service every 30
                seconds while this tab is active. It does not check a database.
              </p>
            )}
          </div>
        </section>
      </main>
      <footer className="border-t border-white/10 py-6 text-sm text-slate-400">
        India AI Open · Round 2 · Full Stack Developer
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={client}>
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<Dashboard />} />
      </Routes>
    </BrowserRouter>
  </QueryClientProvider>,
);

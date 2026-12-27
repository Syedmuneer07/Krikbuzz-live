import { useState } from "react";
import { Activity, ChevronDown, LogOut } from "lucide-react";
import { Link } from "react-router";
import { signOut, useSession } from "./session";
export function Header({ minimal = false }: { minimal?: boolean }) {
  const [error, setError] = useState(false);
  const user = useSession((s) => s.user);
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 py-5">
      <Link
        to="/"
        className="flex items-center gap-2 font-black tracking-tight sm:text-xl"
      >
        <Activity
          aria-hidden
          className="size-8 rounded-xl bg-emerald-300 p-1.5 text-slate-950"
        />
        <span>
          Krikbuzz <span className="text-emerald-300">Live</span>
        </span>
      </Link>
      {!minimal && (
        <nav aria-label="Account" className="ml-auto text-sm font-semibold">
          {user ? (
            <details
              className="relative"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.currentTarget.open = false;
                  e.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary className="flex cursor-pointer list-none items-center gap-2">
                <span className="grid size-9 place-items-center rounded-full bg-emerald-300 text-slate-950">
                  {user.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((word) => Array.from(word)[0])
                    .join("")
                    .toUpperCase()}
                </span>
                <span className="max-w-32 truncate">{user.name}</span>
                <ChevronDown size={15} />
              </summary>
              <div className="absolute right-0 z-10 mt-3 grid w-48 gap-3 rounded-xl border border-white/15 bg-slate-900 p-4 shadow-xl">
                <Link to="/profile">Profile · {user.role}</Link>
                <button
                  onClick={() => {
                    setError(false);
                    void signOut().catch(() => setError(true));
                  }}
                  className="flex items-center gap-2 text-emerald-300"
                >
                  <LogOut size={16} /> Log out
                </button>
              </div>
              {error && <p role="alert">Could not sign out. Retry.</p>}
            </details>
          ) : (
            <div className="flex items-center gap-4">
              <Link to="/login">Log in</Link>
              <Link
                to="/register"
                className="rounded-lg bg-emerald-300 px-3 py-2 text-slate-950"
              >
                Register
              </Link>
            </div>
          )}
        </nav>
      )}
    </header>
  );
}

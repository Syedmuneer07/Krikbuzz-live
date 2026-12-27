import { useRef, useState, useEffect } from "react";
import { Sparkles, Send } from "lucide-react";
import { ask } from "./api";
const suggestions = [
  "Who is the top scorer?",
  "What is the current score?",
  "What happened on the last ball?",
  "What is the current run rate?",
  "Who has taken the most wickets?",
  "How many runs are needed to win?",
];
export function Ask({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function send(value: string) {
    if (!value.trim() || pending.current) return;
    const control = new AbortController();
    pending.current = control;
    setQuestion(value);
    setBusy(true);
    setAnswer("");
    setError(false);
    try {
      setAnswer((await ask(matchId, value, control.signal)).answer);
    } catch {
      if (!control.signal.aborted) setError(true);
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <h2 className="flex items-center gap-2">
        <Sparkles size={18} className="text-emerald-300" aria-hidden />
        Ask the match
      </h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          aria-label="Match question"
          maxLength={300}
          disabled={busy}
          onChange={(event) => setQuestion(event.target.value)}
          placeholder="Ask about this match"
          className="min-w-0 flex-1 rounded-xl border border-slate-600 bg-slate-950 px-3 text-sm"
        />
        <button
          aria-label="Send question"
          disabled={busy || !question.trim()}
          className="rounded-xl bg-emerald-300 px-4 text-slate-950 disabled:opacity-50"
        >
          <Send size={18} />
        </button>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {suggestions.map((value) => (
          <button
            className="rounded-xl border border-slate-700 px-3 text-left text-xs text-slate-200 hover:border-emerald-300"
            key={value}
            disabled={busy}
            onClick={() => void send(value)}
          >
            {value}
          </button>
        ))}
      </div>
      <div role="status" className="mt-3 text-sm wrap-anywhere">
        {busy
          ? "Checking match data…"
          : answer && (
              <>
                <p>{answer}</p>
                <small className="text-emerald-300">
                  Source · Stored match data
                </small>
              </>
            )}
      </div>
      {error && (
        <div role="alert">
          Match answers are temporarily unavailable.{" "}
          <button
            className="text-emerald-300"
            onClick={() => void send(question)}
          >
            Retry
          </button>
        </div>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router";
import { MessageCircle, Send } from "lucide-react";
import { ChatHistorySchema, type ConnectionStatus } from "@krikbuzz/shared";
import { getJson, HttpError, sendChat } from "./api";
import { useSession } from "./session";

function feedback(error: unknown) {
  if (error instanceof HttpError) {
    if (error.status === 401) return "Sign in again to send a message.";
    if (error.status === 422)
      return "Message rejected. Please keep the discussion respectful.";
    if (error.status === 429)
      return "Too many attempts. Wait 10 seconds before sending again.";
    if (error.status === 503)
      return "Moderation is unavailable. Your message was not posted.";
    if (error.status === 400)
      return "Use a single line of up to 500 characters.";
  }
  return "Could not confirm delivery. Check the chat before retrying.";
}
export function FanChat({
  matchId,
  status,
}: {
  matchId: string;
  status: ConnectionStatus;
}) {
  const user = useSession((s) => s.user);
  const client = useQueryClient();
  const key = ["chat", matchId];
  const [pages, setPages] = useState<string[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const before = pages.at(-1);
  const followLatest = useRef(true);
  const history = useQuery({
    queryKey: before ? [...key, before] : key,
    queryFn: ({ signal }) =>
      getJson(
        `/api/matches/${encodeURIComponent(matchId)}/chat${before ? "?before=" + before : ""}`,
        ChatHistorySchema,
        signal,
      ),
    retry: false,
    staleTime: 0,
    refetchInterval: status === "Live" ? false : 15000,
  });
  useEffect(() => {
    if (!before && end.current && followLatest.current)
      end.current.scrollTop = end.current.scrollHeight;
  }, [history.data, before]);
  useEffect(() => {
    setText("");
    setError("");
    return () => pending.current?.abort();
  }, [user?.id, matchId]);
  async function submit() {
    if (!text.trim() || pending.current || !user) return;
    const control = new AbortController();
    pending.current = control;
    setBusy(true);
    setError("");
    try {
      await sendChat(matchId, text, control.signal);
      if (control.signal.aborted) return;
      setText("");
      followLatest.current = true;
      setPages([]);
      void client.invalidateQueries({ queryKey: key });
    } catch (e) {
      if (!control.signal.aborted) setError(feedback(e));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  return (
    <section className="panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-2">
          <MessageCircle size={18} className="text-emerald-300" aria-hidden />
          Fan Chat
        </h2>
        <span className="text-xs text-slate-300" role="status">
          {status === "Live"
            ? "Connected"
            : status === "Offline"
              ? "Offline"
              : "Reconnecting"}
        </span>
      </div>
      {history.isPending ? (
        <p role="status">Loading messages...</p>
      ) : history.isError ? (
        <div role="alert">
          Chat unavailable.{" "}
          <button
            className="text-emerald-300"
            onClick={() => void history.refetch()}
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-4 text-sm text-emerald-300">
            {history.data.nextCursor && (
              <button
                onClick={() => setPages([...pages, history.data!.nextCursor!])}
              >
                Older messages
              </button>
            )}
            {before && (
              <button onClick={() => setPages(pages.slice(0, -1))}>
                Newer
              </button>
            )}
            {before && <button onClick={() => setPages([])}>Latest</button>}
          </div>
          <div
            ref={end}
            onScroll={(event) => {
              const box = event.currentTarget;
              followLatest.current =
                box.scrollHeight - box.scrollTop - box.clientHeight < 48;
            }}
            role="log"
            aria-label="Fan messages"
            className="max-h-64 overflow-y-auto wrap-anywhere"
          >
            {history.data.messages.length === 0 && (
              <p className="text-sm text-slate-400">No messages yet.</p>
            )}
            {history.data.messages.map((message) => (
              <article
                key={message.id}
                className="border-b border-white/10 py-2 text-sm"
              >
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className="text-emerald-200">{message.name}</strong>
                  <time
                    className="text-xs text-slate-400"
                    dateTime={message.createdAt}
                  >
                    {new Date(message.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                <p>{message.text}</p>
              </article>
            ))}
          </div>
        </>
      )}
      {user ? (
        <form
          className="mt-4 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <input
            className="min-w-0 flex-1 rounded-xl border border-slate-600 bg-slate-950 px-3 text-sm"
            aria-label="Chat message"
            placeholder="Message the fans"
            value={text}
            disabled={busy}
            onChange={(e) => {
              setText(e.target.value);
              setError("");
            }}
            maxLength={500}
          />
          <button
            className="rounded-xl bg-emerald-300 px-4 text-slate-950 disabled:opacity-50"
            aria-label="Send message"
            disabled={!text.trim() || busy || status === "Offline"}
          >
            <Send size={18} />
          </button>
        </form>
      ) : (
        <p className="mt-4 text-sm">
          <Link className="text-emerald-300 underline" to="/login">
            Log in
          </Link>{" "}
          or{" "}
          <Link className="text-emerald-300 underline" to="/register">
            register
          </Link>{" "}
          to join the chat.
        </p>
      )}
      {busy && (
        <p role="status" className="mt-2 text-sm">
          Checking message...
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-amber-200">
          {error}
        </p>
      )}
    </section>
  );
}

import { useQueryClient } from "@tanstack/react-query";
import {
  LeaderboardUpdateEventSchema,
  PredictionResultEventSchema,
} from "@krikbuzz/shared";
import { useEffect, useState } from "react";
import {
  BallEventSchema,
  MatchUpdateEventSchema,
  type ConnectionStatus,
  type MatchSnapshot,
  type BallEvent,
} from "@krikbuzz/shared";

export function useFeed(initial?: MatchSnapshot) {
  const client = useQueryClient();
  const [status, setStatus] = useState<ConnectionStatus>("Connecting");
  const [card, setCard] = useState<MatchSnapshot>();
  const [recent, setRecent] = useState<BallEvent[]>([]);
  useEffect(() => {
    if (!initial) return;
    const refresh = () =>
      void client.invalidateQueries({ queryKey: ["predictions", initial.id] });
    let last = initial.seq,
      attempt = 0,
      disposed = false;
    let socket: WebSocket | undefined,
      timer: number | undefined,
      watch: number | undefined;
    let windowBalls = initial.recent;
    let lastSnapshot = initial;
    let rankingRefreshAt = initial.seq;
    setCard(initial);
    setRecent(windowBalls);
    function cancel() {
      window.clearTimeout(timer);
      window.clearTimeout(watch);
      const old = socket;
      socket = undefined;
      old?.close();
    }
    function retry() {
      cancel();
      if (disposed) return;
      if (!navigator.onLine) {
        setStatus("Offline");
        return;
      }
      setStatus("Reconnecting");
      timer = window.setTimeout(
        connect,
        Math.min(15000, 400 * 2 ** Math.min(6, attempt++)) *
          (0.75 + Math.random() * 0.25),
      );
    }
    function connect() {
      cancel();
      if (disposed || !navigator.onLine) {
        setStatus("Offline");
        return;
      }
      setStatus(attempt ? "Reconnecting" : "Connecting");
      const url = new URL("/ws", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("matchId", initial!.id);
      url.searchParams.set("since", String(last));
      const ws = new WebSocket(url);
      socket = ws;
      watch = window.setTimeout(retry, 20000);
      ws.onopen = () => {
        if (socket === ws) {
          setStatus("Catching up");
          refresh();
        }
      };
      ws.onerror = () => {
        if (socket === ws) setStatus("Error");
      };
      ws.onclose = () => {
        if (socket === ws) retry();
      };
      ws.onmessage = (message) => {
        if (socket !== ws || disposed) return;
        try {
          const raw = JSON.parse(message.data);
          if (raw.type === "prediction_update" || raw.type === "leaderboard") {
            const event =
              raw.type === "prediction_update"
                ? PredictionResultEventSchema.parse(raw)
                : LeaderboardUpdateEventSchema.parse(raw);
            if (event.matchId !== initial!.id) throw Error();
            if (event.type === "leaderboard") {
              rankingRefreshAt = last;
              refresh();
            }
            return;
          }
          if (raw.type === "match_update") {
            const { snapshot } = MatchUpdateEventSchema.parse(raw);
            if (snapshot.id !== initial!.id || snapshot.seq > last)
              return retry();
            if (snapshot.seq < last) return;
            // A reconciled ball can arrive without its original notification.
            if (
              rankingRefreshAt < snapshot.seq &&
              (snapshot.innings !== lastSnapshot.innings ||
                snapshot.currentOver?.number !==
                  lastSnapshot.currentOver?.number)
            ) {
              refresh();
            }
            lastSnapshot = snapshot;
            setCard(snapshot);
            attempt = 0;
            window.clearTimeout(watch);
            setStatus("Live");
            return;
          }
          const ball = BallEventSchema.parse(raw);
          if (ball.matchId !== initial!.id) throw Error();
          if (ball.seq <= last) return;
          if (ball.seq !== last + 1) return retry();
          windowBalls = [...windowBalls.slice(-59), ball];
          setRecent(windowBalls);
          last = ball.seq;
          window.clearTimeout(watch);
          watch = window.setTimeout(retry, 20000);
        } catch {
          retry();
        }
      };
    }
    function offline() {
      cancel();
      setStatus("Offline");
    }
    timer = window.setTimeout(connect, 0);
    window.addEventListener("online", connect);
    window.addEventListener("offline", offline);
    return () => {
      disposed = true;
      cancel();
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", offline);
    };
  }, [initial, client]);
  return { status, card: card ?? initial, recent };
}

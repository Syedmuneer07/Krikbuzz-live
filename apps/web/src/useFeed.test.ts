import { client } from "./session";
import { QueryClientProvider } from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { act, renderHook, cleanup } from "@testing-library/react";
import type { MatchSnapshot } from "@krikbuzz/shared";
import { useFeed } from "./useFeed";

const initial: MatchSnapshot = {
  id: "demo",
  title: "Test match",
  seq: 40,
  cycleNumber: 1,
  oversLimit: 20,
  status: "LIVE",
  teams: [],
  cards: [],
  result: null,
  currentOver: null,
  nextPredictableOver: null,
  innings: null,
  score: null,
  recent: [],
};
const player = { id: "a", name: "Player" };
function ball(seq: number) {
  return {
    type: "ball",
    seq,
    matchId: "demo",
    cycleNumber: 1,
    innings: 1,
    inningsNumber: 1,
    over: 7,
    deliveryIndex: 1,
    batterRuns: 1,
    extraRuns: 0,
    totalRuns: 1,
    isLegal: true,
    isWicket: false,
    extraType: "NONE",
    wicketType: null,
    striker: player,
    nonStriker: { ...player, id: "b" },
    bowler: { ...player, id: "c" },
    score: { runs: seq, wickets: 0, legalBalls: seq },
    createdAt: new Date(0).toISOString(),
  };
}
class Socket {
  static all: Socket[] = [];
  constructor(readonly url: URL) {
    Socket.all.push(this);
  }
  close = vi.fn();
  onmessage?: (event: { data: string }) => void;
  sendFixture(data: unknown) {
    act(() => this.onmessage?.({ data: JSON.stringify(data) }));
  }
}
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Socket.all = [];
});
function setup() {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", Socket);
  const hook = renderHook(() => useFeed(initial), {
    wrapper: ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client, children }),
  });
  act(() => vi.advanceTimersByTime(1));
  return hook;
}
it("reconnects from the last processed event after a gap and ignores stale updates", () => {
  const { result, unmount } = setup();
  const first = Socket.all[0]!;
  expect(first.url.searchParams.get("since")).toBe("40");
  first.sendFixture(ball(41));
  first.sendFixture(ball(41));
  first.sendFixture(ball(43));
  expect(first.close).toHaveBeenCalledOnce();
  expect(result.current.recent.map((b) => b.seq)).toEqual([41]);
  act(() => vi.advanceTimersByTime(500));
  const second = Socket.all[1]!;
  expect(second.url.searchParams.get("since")).toBe("41");
  first.sendFixture(ball(42));
  expect(result.current.recent).toHaveLength(1);
  second.sendFixture(ball(42));
  second.sendFixture(ball(43));
  second.sendFixture({
    type: "match_update",
    snapshot: { ...initial, seq: 43 },
  });
  second.sendFixture({ type: "match_update", snapshot: initial });
  expect(result.current.card?.seq).toBe(43);
  expect(result.current.recent.map((b) => b.seq)).toEqual([41, 42, 43]);
  unmount();
  expect(second.close).toHaveBeenCalledOnce();
});
it("rejects malformed events without advancing the cursor and bounds the visible feed", () => {
  const { result } = setup();
  const first = Socket.all[0]!;
  for (let seq = 41; seq <= 105; seq++) first.sendFixture(ball(seq));
  expect(result.current.recent).toHaveLength(60);
  first.sendFixture({ type: "ball", seq: 106 });
  act(() => vi.advanceTimersByTime(500));
  expect(Socket.all[1]?.url.searchParams.get("since")).toBe("105");
});

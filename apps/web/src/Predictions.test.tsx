// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, vi, expect, afterEach } from "vitest";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { client, logout, signIn } from "./session";
import { Predictions, Leaderboard } from "./Predictions";
import type { MatchSnapshot } from "@krikbuzz/shared";
const user = {
  id: crypto.randomUUID(),
  name: "Cricket Fan",
  email: "fan@example.invalid",
  role: "fan" as const,
};
const match: MatchSnapshot = {
  id: "demo",
  title: "Demo",
  status: "LIVE",
  teams: [],
  cards: [],
  cycleNumber: 1,
  innings: 1,
  score: null,
  nextPredictableOver: 2,
  oversLimit: 20,
  seq: 1,
  result: null,
  currentOver: null,
  recent: [],
};
afterEach(() => {
  cleanup();
  logout();
  vi.unstubAllGlobals();
});
function show(over: number | null) {
  signIn({ token: crypto.randomUUID(), user });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Predictions match={{ ...match, nextPredictableOver: over }} />
        <Leaderboard matchId="demo" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it("disables the locked window and renders the current rank", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url.endsWith("leaderboard")
        ? {
            leaderboard: [
              {
                userId: user.id,
                name: user.name,
                rank: 1,
                points: 10,
                accuracy: 100,
                totalPredictions: 1,
                correctPredictions: 1,
              },
            ],
          }
        : { predictions: [], nextCursor: null },
    ),
  );
  show(null);
  expect(await screen.findByText("Your rank #1")).toBeTruthy();
  expect((await screen.findByText("0-5")).matches(":disabled")).toBe(true);
});
it("submits once and disables repeat selection", async () => {
  const prediction = {
    id: crypto.randomUUID(),
    matchId: "demo",
    cycleNumber: 1,
    innings: 1,
    inningsNumber: 1,
    over: 2,
    bucket: "0-5",
    status: "pending",
    points: null,
    actualRuns: null,
  };
  let count = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      count++;
      return Response.json({ prediction });
    }
    return Response.json(
      url.endsWith("leaderboard")
        ? { leaderboard: [] }
        : { predictions: count ? [prediction] : [], nextCursor: null },
    );
  });
  show(2);
  const ui = userEvent.setup();
  await ui.click(await screen.findByText("0-5"));
  await ui.dblClick(screen.getByText("Submit prediction"));
  expect(await screen.findByText(/Pending settlement/)).toBeTruthy();
  expect(count).toBe(1);
  expect(screen.getByText("0-5").matches(":disabled")).toBe(true);
});

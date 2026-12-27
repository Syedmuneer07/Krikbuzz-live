// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Ask } from "./Ask";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it("shows loading, error and retry with plain text", async () => {
  let finish!: (value: Response) => void;
  const first = new Promise<Response>((resolve) => {
    finish = resolve;
  });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockReturnValueOnce(first)
      .mockResolvedValue(Response.json({ answer: "<b>Four</b>" })),
  );
  render(<Ask matchId="demo" />);
  const ui = userEvent.setup();
  await ui.click(screen.getByText("Who is the top scorer?"));
  expect(screen.getByText("Checking match data…")).toBeTruthy();
  finish(new Response(null, { status: 503 }));
  await ui.click(await screen.findByText("Retry"));
  expect(await screen.findByText("<b>Four</b>")).toBeTruthy();
  expect(document.querySelector("b")).toBeNull();
});

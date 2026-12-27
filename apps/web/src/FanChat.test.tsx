// @vitest-environment jsdom
import { it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { client, signIn, logout } from "./session";
import { FanChat } from "./FanChat";
afterEach(() => {
  cleanup();
  logout();
  vi.unstubAllGlobals();
});
function show() {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <FanChat matchId="demo" status="Live" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
it("shows guests history as text without a composer", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({
      messages: [
        {
          id: crypto.randomUUID(),
          matchId: "demo",
          name: "Guest",
          text: "<b>Six!</b>",
          createdAt: new Date().toISOString(),
        },
      ],
      nextCursor: null,
    }),
  );
  show();
  expect(await screen.findByText("<b>Six!</b>")).toBeTruthy();
  expect(screen.queryByLabelText("Chat message")).toBeNull();
});
it.each([
  [422, "Message rejected"],
  [429, "Too many attempts"],
  [503, "Moderation is unavailable"],
] as const)(
  "displays the %i response and preserves the draft",
  async (status, message) => {
    signIn({
      token: crypto.randomUUID(),
      user: {
        id: crypto.randomUUID(),
        name: "Fan",
        email: "fan@example.invalid",
        role: "fan",
      },
    });
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) =>
      init.method === "POST"
        ? new Response(null, { status })
        : Response.json({ messages: [], nextCursor: null }),
    );
    show();
    const ui = userEvent.setup();
    await ui.type(screen.getByLabelText("Chat message"), "Hello");
    await ui.click(screen.getByLabelText("Send message"));
    expect((await screen.findByRole("alert")).textContent).toContain(message);
    expect(screen.getByDisplayValue("Hello")).toBeTruthy();
  },
);

// @vitest-environment jsdom
import { afterEach, it, expect, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { App } from "./Auth";
import { client, logout, signIn, useSession } from "./session";
import { getJson } from "./api";
import { MeSchema } from "@krikbuzz/shared";

const user = {
  id: crypto.randomUUID(),
  name: "Test Fan",
  email: "test@example.invalid",
  role: "fan" as const,
};
const session = { user, token: crypto.randomUUID() };
function mount(path: string) {
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return userEvent.setup();
}
afterEach(() => {
  cleanup();
  logout();
  vi.unstubAllGlobals();
});
it("keeps the dashboard public", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ status: "ok" }));
  mount("/");
  expect(await screen.findByText("Healthy")).toBeTruthy();
  expect(screen.getByRole("link", { name: "Register" })).toBeTruthy();
});
it("redirects guests from profile to login", () => {
  mount("/profile");
  expect(screen.getByRole("heading", { name: "Welcome back" })).toBeTruthy();
  expect(screen.getByLabelText("Email")).toBeTruthy();
});
it("renders registration and rejects confirmation mismatch", async () => {
  const ui = mount("/register");
  expect(screen.getByLabelText("Full name")).toBeTruthy();
  await ui.type(screen.getByLabelText("Password"), "sample phrase");
  await ui.type(screen.getByLabelText("Confirm password"), "other");
  await ui.click(screen.getByRole("button", { name: "Create account" }));
  expect(screen.getByText("Passwords do not match.")).toBeTruthy();
});
it("shows invalid input and allows password reveal", async () => {
  const ui = mount("/login");
  await ui.click(screen.getByRole("button", { name: "Log in" }));
  expect(screen.getAllByRole("alert").length).toBe(2);
  await ui.click(screen.getByRole("button", { name: "Show password" }));
  expect(screen.getByLabelText("Password").getAttribute("type")).toBe("text");
});
async function fill(path: string) {
  const ui = mount(path);
  if (path === "/register") {
    await ui.type(screen.getByLabelText("Full name"), user.name);
    await ui.type(screen.getByLabelText("Confirm password"), "sample phrase");
  }
  await ui.type(screen.getByLabelText("Email"), user.email);
  await ui.type(screen.getByLabelText("Password"), "sample phrase");
  await ui.click(
    screen.getByRole("button", {
      name: path === "/register" ? "Create account" : "Log in",
    }),
  );
  return ui;
}
it.each(["/login", "/register"])(
  "authenticates through %s and clears state on logout",
  async (path) => {
    vi.stubGlobal("fetch", async (url: string) =>
      Response.json(url === "/api/health" ? { status: "ok" } : session),
    );
    const ui = await fill(path);
    await ui.click(await screen.findByText(user.name));
    client.setQueryData(["private"], user);
    await ui.click(screen.getByText("Log out"));
    expect(useSession.getState().token).toBeNull();
    expect(client.getQueryData(["private"])).toBeUndefined();
    expect(screen.queryByText(user.name)).toBeNull();
  },
);
it("disables while a request is pending", async () => {
  vi.stubGlobal("fetch", () => new Promise(() => {}));
  await fill("/login");
  expect(screen.getByText("Please wait…").matches(":disabled")).toBe(true);
});
it("announces failed login", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 401 }));
  await fill("/login");
  await waitFor(() =>
    expect(screen.getByRole("alert").textContent).toMatch(
      /Invalid email or password/,
    ),
  );
});
it.each([401, 403])("handles HTTP %i", async (status) => {
  signIn(session);
  let authorized = false;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    authorized =
      new Headers(init.headers).get("Authorization") ===
      "Bearer " + session.token;
    return new Response(null, { status });
  });
  await expect(getJson("/api/auth/me", MeSchema)).rejects.toMatchObject({
    status,
  });
  expect(authorized).toBe(true);
  expect(useSession.getState().user !== null).toBe(status === 403);
});

it("returns to the protected profile after login", async () => {
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(url === "/api/auth/me" ? { user } : session),
  );
  await fill("/profile");
  expect(await screen.findByText(user.email)).toBeTruthy();
});
it("restricts credentialed fetch to same-origin requests without redirects", async () => {
  signIn(session);
  const send = vi.fn().mockResolvedValue(Response.json({ user }));
  vi.stubGlobal("fetch", send);
  await getJson("/api/health", MeSchema);
  expect(send).toHaveBeenCalledWith(
    "/api/health",
    expect.objectContaining({ mode: "same-origin", redirect: "error" }),
  );
});

import { AuthResponseSchema } from "@krikbuzz/shared";
import { create } from "zustand";
import { QueryClient } from "@tanstack/react-query";
import type { PublicUser, AuthResponse } from "@krikbuzz/shared";

export const client = new QueryClient();
export const useSession = create<{
  token: string | null;
  user: PublicUser | null;
}>(() => ({ token: null, user: null }));
export function logout() {
  useSession.setState({ token: null, user: null });
  client.clear();
}
export function signIn({ token, user }: AuthResponse) {
  client.clear();
  useSession.setState({ token, user });
}

export async function restoreSession() {
  try {
    const res = await fetch("/api/auth/session", {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) signIn(AuthResponseSchema.parse(await res.json()));
  } catch {
    /* A failed restore leaves the public site accessible. */
  }
}
export async function signOut() {
  const res = await fetch("/api/auth/logout", {
    method: "POST",
    headers: { "X-Krikbuzz-Session": "logout" },
  });
  if (!res.ok && res.status !== 401) throw Error("Could not sign out");
  logout();
}

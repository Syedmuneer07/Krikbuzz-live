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

import { ChatMessageSchema } from "@krikbuzz/shared";
import { z } from "zod";
import { AnswerSchema } from "@krikbuzz/shared";
import {
  PredictionResponseSchema,
  type PredictionRequest,
} from "@krikbuzz/shared";
import {
  AuthResponseSchema,
  MeSchema,
  type SignupRequest,
  type LoginRequest,
} from "@krikbuzz/shared";
import { useSession, logout } from "./session";

export class HttpError extends Error {
  constructor(readonly status: number) {
    super("HTTP " + status);
  }
}
async function request<T>(
  path: `/api/${string}`,
  schema: { parse: (data: unknown) => T },
  signal?: AbortSignal,
  body?:
    LoginRequest | PredictionRequest | { question: string } | { text: string },
) {
  if (!path.startsWith("/api/")) throw Error("Expected a local API path");
  const { token } = useSession.getState();
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token && (!body || !path.startsWith("/api/auth/")))
    headers.Authorization = "Bearer " + token;
  if (body) headers["Content-Type"] = "application/json";
  const response = await fetch(path, {
    headers,
    signal,
    mode: "same-origin",
    redirect: "error",
    ...(body ? { method: "POST", body: JSON.stringify(body) } : {}),
  });
  if (response.status === 401 && token === useSession.getState().token)
    logout();
  if (!response.ok) throw new HttpError(response.status);
  const result = schema.parse(await response.json());
  if (token !== useSession.getState().token) throw Error("Session changed");
  return result;
}
export function getJson<T>(
  path: `/api/${string}`,
  schema: { parse: (data: unknown) => T },
  signal?: AbortSignal,
) {
  return request(path, schema, signal);
}
export const authApi = {
  login: (data: LoginRequest, signal: AbortSignal) =>
    request("/api/auth/login", AuthResponseSchema, signal, data),
  signup: (data: SignupRequest, signal: AbortSignal) =>
    request("/api/auth/signup", AuthResponseSchema, signal, data),
  me: (signal: AbortSignal) => getJson("/api/auth/me", MeSchema, signal),
};

export function predict(
  matchId: string,
  body: PredictionRequest,
  signal: AbortSignal,
) {
  return request(
    `/api/matches/${encodeURIComponent(matchId)}/predictions`,
    PredictionResponseSchema,
    signal,
    body,
  );
}

export function ask(matchId: string, question: string, signal: AbortSignal) {
  return request(
    `/api/matches/${encodeURIComponent(matchId)}/ask`,
    AnswerSchema,
    signal,
    { question },
  );
}

export function sendChat(matchId: string, text: string, signal: AbortSignal) {
  return request(
    `/api/matches/${encodeURIComponent(matchId)}/chat`,
    z.object({ message: ChatMessageSchema }),
    signal,
    { text },
  );
}

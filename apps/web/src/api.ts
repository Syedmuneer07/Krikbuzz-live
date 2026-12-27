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
  body?: LoginRequest | PredictionRequest,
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

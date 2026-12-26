import { it, expect, vi, afterEach } from "vitest";
import { HealthResponseSchema, HEALTH_PATH } from "@krikbuzz/shared";
import { getJson } from "./api";
afterEach(() => {
  vi.unstubAllGlobals();
});
it("forwards cancellation and validates health", async () => {
  const fetchMock = vi.fn().mockResolvedValue(Response.json({ status: "ok" }));
  vi.stubGlobal("fetch", fetchMock);
  const { signal } = new AbortController();
  await expect(
    getJson(HEALTH_PATH, HealthResponseSchema, signal),
  ).resolves.toEqual({ status: "ok" });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/health",
    expect.objectContaining({ signal }),
  );
});
it("rejects unsuccessful HTTP responses", async () => {
  vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
  await expect(
    getJson(HEALTH_PATH, HealthResponseSchema),
  ).rejects.toMatchObject({ status: 503 });
});

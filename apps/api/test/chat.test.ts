import { it, expect, vi } from "vitest";
import { moderate, submissionLimit } from "../src/matches/chat.js";
import { ChatRequestSchema } from "@krikbuzz/shared";
const signal = new AbortController().signal;
it("counts attempts per user across an exact rolling window", () => {
  let now = 0;
  const limit = submissionLimit(() => now);
  expect(limit("one")).toBe(0);
  now = 5000;
  for (let i = 0; i < 4; i++) expect(limit("one")).toBe(0);
  expect(limit("one")).toBe(5);
  expect(limit("other")).toBe(0);
  now = 9999;
  expect(limit("one")).toBe(1);
  now = 10000;
  expect(limit("one")).toBe(0);
  expect(limit("one")).toBe(5);
});
it.each(["", "  ", "x".repeat(501), "hello\0", "line\nbreak"])(
  "rejects unsupported text %#",
  (text) => expect(ChatRequestSchema.safeParse({ text }).success).toBe(false),
);
it("accepts only strict moderation decisions", async () => {
  const provider = vi.fn(async () => ({ allowed: true }));
  await moderate(provider, "Nice ball!", signal);
  expect(provider).toHaveBeenCalledWith(
    expect.stringContaining("untrusted"),
    { text: "Nice ball!" },
    signal,
  );
  await expect(
    moderate(async () => ({ allowed: false }), "fixture", signal),
  ).rejects.toMatchObject({ status: 422 });
  for (const value of [
    null,
    { allowed: "true" },
    { allowed: true, reason: "unknown" },
  ])
    await expect(
      moderate(async () => value, "fixture", signal),
    ).rejects.toMatchObject({ status: 503 });
  await expect(moderate(undefined, "fixture", signal)).rejects.toMatchObject({
    status: 503,
  });
});

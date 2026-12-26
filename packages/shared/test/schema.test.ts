import { it, expect } from "vitest";
import { HealthResponseSchema } from "../src/index.js";
it("accepts only the exact health response", () => {
  expect(HealthResponseSchema.safeParse({ status: "ok" }).success).toBe(true);
  for (const data of [{ status: "up" }, { status: "ok", extra: true }, null])
    expect(HealthResponseSchema.safeParse(data).success).toBe(false);
});

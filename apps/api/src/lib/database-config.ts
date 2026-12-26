import { z } from "zod";

export function local(u: URL) {
  return ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
}
export function directHost(u: URL) {
  return u.hostname.replace(/-pooler\./, ".");
}
export const databaseUrl = z.string().refine((value) => {
  const u = URL.parse(value);
  if (
    !u ||
    !["postgresql:", "postgres:"].includes(u.protocol) ||
    !u.username ||
    !u.password ||
    !u.hostname ||
    !/^\/[\w-]+$/.test(u.pathname) ||
    u.hash
  )
    return false;
  const params = u.searchParams;
  if (
    [...params.keys()].some(
      (k) =>
        !["sslmode", "channel_binding"].includes(k) ||
        params.getAll(k).length !== 1,
    )
  )
    return false;
  if (
    params.has("channel_binding") &&
    params.get("channel_binding") !== "require"
  )
    return false;
  return (
    (local(u) && !u.search) ||
    ["require", "verify-full"].includes(params.get("sslmode") ?? "")
  );
});
export const optionalUrl = z.preprocess(
  (v) => (v === "" ? undefined : v),
  databaseUrl.optional(),
);
export function secureUrl(value: string) {
  const result = databaseUrl.safeParse(value);
  if (!result.success) throw Error("Invalid database configuration");
  const u = new URL(result.data);
  if (!local(u) || u.search) u.searchParams.set("sslmode", "verify-full");
  return u.href;
}
export function verifiedTarget(env: NodeJS.ProcessEnv, test = false) {
  const key = test ? "TEST_DATABASE_URL" : "DIRECT_URL";
  if (!env[key]) throw Error("Missing " + key);
  const u = new URL(secureUrl(env[key]));
  if (
    (env.NODE_ENV !== undefined &&
      env.NODE_ENV !== "development" &&
      !(test && env.NODE_ENV === "test")) ||
    u.hostname !== directHost(u) ||
    u.hostname !== env[test ? "TEST_DATABASE_HOST" : "DEV_DATABASE_HOST"]
  )
    throw Error("Unverified database host or production environment");
  if (test) {
    if (!/^\/[\w-]+_test$/.test(u.pathname))
      throw Error("Dedicated _test database required");
    for (const value of [env.DATABASE_URL, env.DIRECT_URL]) {
      if (!value) continue;
      const other = new URL(secureUrl(value));
      if (
        (!local(u) && directHost(other) === u.hostname) ||
        (local(u) && local(other) && other.pathname === u.pathname)
      )
        throw Error("Test target overlaps application database");
    }
  } else if (env.DATABASE_URL) {
    const runtime = new URL(secureUrl(env.DATABASE_URL));
    if (
      directHost(runtime) !== u.hostname ||
      runtime.pathname !== u.pathname ||
      (local(u) && runtime.port !== u.port)
    )
      throw Error("Mismatched development targets");
  }
  return u.href;
}

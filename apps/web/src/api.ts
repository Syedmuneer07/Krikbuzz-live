export class HttpError extends Error {
  constructor(readonly status: number) {
    super("HTTP " + status);
  }
}
export async function getJson<T>(
  path: `/api/${string}`,
  schema: { parse: (data: unknown) => T },
  signal?: AbortSignal,
) {
  const response = await fetch(path, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new HttpError(response.status);
  return schema.parse(await response.json());
}

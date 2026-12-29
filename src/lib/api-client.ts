type ErrorBody = { error?: { message?: string } };

/** Sends a change to the API. Throws an Error whose message can be shown to the user. */
export async function sendJson(method: "POST" | "PATCH", path: string, body: unknown): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach the server. Check your connection and try again.");
  }

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error((result as ErrorBody | null)?.error?.message ?? "Something went wrong. Please try again.");
  }
  return result;
}

type ErrorBody = { error?: { message?: string; details?: { fields?: { path: string; message: string }[] } } };

/** The message can be shown to the user. `fields` holds one message per wrong field. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

type Options = { idempotencyKey?: string };

/** Reads from the API. Throws an ApiError when that fails. */
export async function getJson<Result>(path: string, signal?: AbortSignal): Promise<Result> {
  const response = await fetch(path, { signal });
  if (!response.ok) throw new ApiError("This could not be loaded. Please try again.");
  return (await response.json()) as Result;
}

/** Sends a change to the API. Throws an ApiError when it was refused or could not be sent. */
export async function sendJson<Result = unknown>(
  method: "POST" | "PATCH",
  path: string,
  body: unknown,
  { idempotencyKey }: Options = {},
): Promise<Result> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { "content-type": "application/json", ...(idempotencyKey && { "idempotency-key": idempotencyKey }) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Could not reach the server. Check your connection and try again.");
  }

  if (!response.ok) throw await readError(response);
  return (await response.json().catch(() => null)) as Result;
}

/** Sends a question and passes on the answer line by line. Every line is a JSON value. */
export async function* streamJson<Line>(path: string, body: unknown, signal: AbortSignal): AsyncGenerator<Line> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok || !response.body) throw await readError(response);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (rest + value).split("\n");
    // The last line may continue in the next piece.
    rest = lines.pop()!;
    for (const line of lines) if (line) yield JSON.parse(line) as Line;
  }
}

async function readError(response: Response): Promise<ApiError> {
  const error = ((await response.json().catch(() => null)) as ErrorBody | null)?.error;
  // Reversed, so that the first message about a field wins.
  const fields = [...(error?.details?.fields ?? [])].reverse().map(({ path, message }) => [path, message]);
  return new ApiError(error?.message ?? "Something went wrong. Please try again.", Object.fromEntries(fields));
}

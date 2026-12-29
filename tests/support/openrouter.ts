import { vi } from "vitest";

type Call = { name: string; args?: unknown };
type Request = { url: string; key: string | null; body: Sent; signal: AbortSignal };
type Sent = {
  models: string[];
  tool_choice: string;
  tools: { function: { name: string; description: string } }[];
  messages: { role: string; content: string; tool_calls?: unknown[]; reasoning_details?: unknown[] }[];
};
type Reply = Response | ((request: Request) => Response | Promise<Response>);

/**
 * Takes the place of OpenRouter: answers with the given replies in order and remembers what
 * was sent. No test ever reaches the real service. A request without a reply fails the test.
 */
export function fakeOpenRouter(...replies: Reply[]) {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const request: Request = {
      url,
      key: new Headers(init.headers).get("authorization"),
      body: JSON.parse(String(init.body)) as Sent,
      signal: init.signal!,
    };
    requests.push(request);
    const reply = replies[requests.length - 1];
    if (!reply) throw new Error("The test did not expect another request to OpenRouter.");
    return typeof reply === "function" ? reply(request) : reply;
  });
  return requests;
}

const USAGE = { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 };
const ending = (reason: string) => [
  { model: "maker/answered", choices: [{ delta: { content: "" }, finish_reason: reason }] },
  // The real service repeats the finish reason in the chunk that carries the usage.
  { model: "maker/answered", choices: [{ delta: { content: "" }, finish_reason: reason }], usage: USAGE },
];

/** Sends the lines cut into pieces of 7 bytes, so that no line or character arrives whole. */
export function sse(chunks: object[], { done = true } = {}): Response {
  const text = `: OPENROUTER PROCESSING\n\n${chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("")}${done ? "data: [DONE]\n\n" : ""}`;
  const bytes = new TextEncoder().encode(text);
  let at = 0;
  return new Response(
    new ReadableStream({
      pull(controller) {
        if (at >= bytes.length) return controller.close();
        controller.enqueue(bytes.slice(at, (at += 7)));
      },
    }),
  );
}

export const says = (...pieces: string[]) =>
  sse([...pieces.map((content) => ({ choices: [{ delta: { content } }] })), ...ending("stop")]);

/** Asks for tools the way real models do: the name first, the arguments in two halves. */
export const wants = (...calls: Call[]) =>
  sse([
    { choices: [{ delta: { reasoning_details: [{ type: "reasoning.encrypted", data: "secret-thoughts" }] } }] },
    ...calls.flatMap(({ name, args = {} }, index) => {
      const text = typeof args === "string" ? args : JSON.stringify(args);
      const piece = (tool: object) => ({ choices: [{ delta: { tool_calls: [{ index, ...tool }] } }] });
      return [
        piece({ id: `call-${index}`, type: "function", function: { name, arguments: "" } }),
        piece({ function: { arguments: text.slice(0, 3) } }),
        piece({ function: { arguments: text.slice(3) } }),
      ];
    }),
    ...ending("tool_calls"),
  ]);

export const refuses = (status: number, message = "Provider says no") =>
  Response.json({ error: { code: status, message } }, { status });

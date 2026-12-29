import "server-only";
import { getEnv } from "@/config/env";
import type { AssistantEvent } from "@/lib/assistant";
import { AppError } from "@/server/errors/app-error";

const URL = "https://openrouter.ai/api/v1/chat/completions";
const MAX_ANSWER_TOKENS = 2000;

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; tool_calls?: ToolCall[]; reasoning_details?: unknown[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ToolDefinition = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

/** What the model produced in one request: text, a wish to use tools, or both. */
export type Turn = {
  message: Extract<ChatMessage, { role: "assistant" }>;
  model: string;
  usage: { promptTokens: number; completionTokens: number; totalTokens: number };
};

type Chunk = {
  model?: string;
  error?: { code?: number | string; message?: string };
  choices?: {
    finish_reason?: string | null;
    delta?: {
      content?: string | null;
      reasoning_details?: unknown[];
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
  }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
};

export const isConfigured = () => Boolean(getEnv().OPENROUTER_API_KEY);

type Options = { mayUseTools: boolean; signal: AbortSignal };

/**
 * Sends the conversation to OpenRouter, passes text on as it arrives, and returns the whole
 * turn. Whatever goes wrong on the way there and back becomes an AppError.
 */
export async function* streamTurn(
  messages: ChatMessage[],
  tools: ToolDefinition[],
  options: Options,
): AsyncGenerator<AssistantEvent, Turn> {
  try {
    return yield* requestTurn(messages, tools, options);
  } catch (error) {
    if (error instanceof AppError || options.signal.aborted) throw error;
    throw providerError(0, String(error));
  }
}

async function* requestTurn(
  messages: ChatMessage[],
  tools: ToolDefinition[],
  { mayUseTools, signal }: Options,
): AsyncGenerator<AssistantEvent, Turn> {
  const env = getEnv();
  const response = await fetch(URL, {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      // In this order: OpenRouter moves on when a model is down or over its limit.
      models: [env.OPENROUTER_MODEL, ...env.OPENROUTER_FALLBACK_MODELS],
      messages,
      tools,
      tool_choice: mayUseTools ? "auto" : "none",
      max_tokens: MAX_ANSWER_TOKENS,
      temperature: 0,
      stream: true,
    }),
    signal,
  });
  if (!response.ok || !response.body) {
    const body = (await response.json().catch(() => null)) as Chunk | null;
    throw providerError(response.status, body?.error?.message);
  }

  const turn: Turn = {
    message: { role: "assistant", content: "" },
    model: "",
    usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
  };
  const calls: ToolCall[] = [];
  const reasoning: unknown[] = [];
  let finished = false;

  for await (const chunk of readChunks(response.body)) {
    // The status was already 200 when this went wrong.
    if (chunk.error) throw providerError(Number(chunk.error.code), chunk.error.message);
    const choice = chunk.choices?.[0];
    if (chunk.model) turn.model = chunk.model;
    if (choice?.finish_reason) finished = true;
    if (chunk.usage) {
      const { prompt_tokens = 0, completion_tokens = 0, total_tokens = prompt_tokens + completion_tokens } = chunk.usage;
      turn.usage = { promptTokens: prompt_tokens, completionTokens: completion_tokens, totalTokens: total_tokens };
    }
    // A call arrives in pieces: first its name, then its arguments bit by bit.
    for (const { index, id, function: part } of choice?.delta?.tool_calls ?? []) {
      const call = (calls[index] ??= { id: "", type: "function", function: { name: "", arguments: "" } });
      if (id) call.id = id;
      call.function.name += part?.name ?? "";
      call.function.arguments += part?.arguments ?? "";
    }
    // Some models refuse to go on after a tool unless they get their own reasoning back.
    reasoning.push(...(choice?.delta?.reasoning_details ?? []));
    const text = choice?.delta?.content;
    if (text) {
      turn.message.content += text;
      yield { type: "text", text };
    }
  }

  if (!finished) throw providerError(502, "The stream ended early.");
  const complete = calls.filter(Boolean);
  if (complete.length > 0) turn.message.tool_calls = complete;
  if (reasoning.length > 0) turn.message.reasoning_details = reasoning;
  return turn;
}

/** Server-sent events: "data: {json}" lines. Lines starting with ":" only keep the connection open. */
async function* readChunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const decoder = new TextDecoder();
  let rest = "";
  for await (const bytes of body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split("\n");
    // The last line may continue in the next piece.
    rest = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data === "[DONE]") return;
      if (data) yield JSON.parse(data) as Chunk;
    }
  }
}

/** The user gets a plain sentence. What OpenRouter said goes to the server log. */
function providerError(status: number, message = ""): AppError {
  console.error({ service: "openrouter", status, message: message.slice(0, 300) });
  if (status === 429) {
    return new AppError("RATE_LIMITED", "The AI service has reached its limit. Please try again in a few minutes.");
  }
  if (status === 402) return new AppError("SERVICE_UNAVAILABLE", "The AI service has no credit left.");
  if ([400, 401, 403, 404].includes(status)) {
    return new AppError("SERVICE_UNAVAILABLE", "The assistant is not set up correctly. Please tell your administrator.");
  }
  return new AppError("SERVICE_UNAVAILABLE", "The AI service is not answering properly. Please try again.");
}

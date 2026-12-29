import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { askSchema } from "@/server/modules/assistant/schema";
import { ask } from "@/server/modules/assistant/service";

/** Seconds. The assistant itself stops a little earlier. */
export const maxDuration = 60;

/** Answers with one JSON event per line, as they happen. */
export const POST = authedHandler(async ({ request, context }) => {
  const left = new AbortController();
  const input = await readJson(request, askSchema);
  const events = await ask(context, input, AbortSignal.any([request.signal, left.signal]));
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      const { done, value } = await events.next();
      if (done) controller.close();
      else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
    },
    // The reader closed the page or pressed Stop: stop the model too.
    async cancel() {
      left.abort();
      await events.return();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "x-accel-buffering": "no" } });
});

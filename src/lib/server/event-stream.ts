import { StreamEventSchema, type StreamEvent } from "@/lib/map-schema";
import { AgentError } from "@/lib/server/agent-error";

export type SendEvent = (event: StreamEvent) => void;

const GENERIC_ERROR = "Something went wrong while building your map. Please try again.";

/**
 * Runs `work` and streams its events as Server-Sent Events.
 * Every event is checked against StreamEventSchema before it is sent.
 * If `work` throws, one friendly `error` event is sent and the stream closes.
 */
export function eventStreamResponse(
  work: (send: SendEvent, signal: AbortSignal) => Promise<void>,
  requestSignal?: AbortSignal,
): Response {
  const abort = new AbortController();
  requestSignal?.addEventListener("abort", () => abort.abort(), { once: true });
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (event: StreamEvent) => {
        if (abort.signal.aborted) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
      };

      try {
        await work((event) => write(StreamEventSchema.parse(event)), abort.signal);
      } catch (error) {
        if (!abort.signal.aborted) {
          console.error("generate stream failed", error instanceof AgentError ? error.cause : error);
          write(
            error instanceof AgentError
              ? { type: "error", message: error.message, retryable: error.retryable }
              : { type: "error", message: GENERIC_ERROR, retryable: true },
          );
        }
      } finally {
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() {
      abort.abort();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

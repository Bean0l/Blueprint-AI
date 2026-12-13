import { ApiErrorSchema, StreamEventSchema, type GenerateRequest, type StreamEvent } from "@/lib/map-schema";

export type StreamEventHandler = (event: StreamEvent) => void;

/** Shared by the real stream and the fake stream so pages can swap one for the other. */
export type BuildStreamReader = (
  request: GenerateRequest,
  onEvent: StreamEventHandler,
  signal?: AbortSignal,
) => Promise<void>;

export const STREAM_MESSAGES = {
  network: "We couldn't reach the server. Check your connection and try again.",
  badEvent: "Something went wrong while building your map. Please try again.",
  endedEarly: "The build stopped before your map was finished. Please try again.",
  server: "Something went wrong on our side. Please try again in a moment.",
  badRequest: "Your plan couldn't be used. Please check it and try again.",
  limit: "You've reached today's map limit. Try again tomorrow.",
} as const;

function errorEvent(message: string, retryable: boolean): StreamEvent {
  return { type: "error", message, retryable };
}

/** Turns a non-200 response into one friendly error event. */
async function errorFromResponse(response: Response): Promise<StreamEvent> {
  let message: string | undefined;
  try {
    const body = ApiErrorSchema.safeParse(await response.json());
    if (body.success) message = body.data.error;
  } catch {
    // The body wasn't JSON; fall back to a generic message below.
  }

  if (response.status === 429) return errorEvent(message ?? STREAM_MESSAGES.limit, false);
  if (response.status >= 400 && response.status < 500) {
    return errorEvent(message ?? STREAM_MESSAGES.badRequest, false);
  }
  // Server errors may be passing; their bodies are not guaranteed to be safe to show.
  return errorEvent(STREAM_MESSAGES.server, true);
}

/**
 * Parses one Server-Sent Events block (the text between blank lines).
 * Returns null for blocks with no data (comments, keep-alives), "invalid" when the data is not a valid event.
 */
function parseBlock(block: string): StreamEvent | null | "invalid" {
  const dataLines = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""));
  if (dataLines.length === 0) return null;

  try {
    const parsed = StreamEventSchema.safeParse(JSON.parse(dataLines.join("\n")));
    return parsed.success ? parsed.data : "invalid";
  } catch {
    return "invalid";
  }
}

/**
 * Starts a build with POST /api/generate and calls onEvent for each event as it arrives.
 * Every failure becomes a single friendly `error` event; the promise never rejects.
 * When the signal aborts, reading stops quietly with no further events.
 */
export const readBuildStream: BuildStreamReader = async (request, onEvent, signal) => {
  let finished = false;
  const emit = (event: StreamEvent) => {
    if (finished || signal?.aborted) return;
    onEvent(event);
    if (event.type === "map_complete" || event.type === "error") finished = true;
  };

  let response: Response;
  try {
    response = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
      body: JSON.stringify(request),
      signal,
    });
  } catch {
    emit(errorEvent(STREAM_MESSAGES.network, true));
    return;
  }

  if (!response.ok) {
    emit(await errorFromResponse(response));
    return;
  }
  if (response.body === null) {
    emit(errorEvent(STREAM_MESSAGES.badEvent, true));
    return;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const handleBlocks = (flush: boolean) => {
    buffer = buffer.replace(/\r\n/g, "\n");
    const blocks = buffer.split("\n\n");
    buffer = flush ? "" : (blocks.pop() ?? "");
    for (const block of blocks) {
      const event = parseBlock(block);
      if (event === null) continue;
      emit(event === "invalid" ? errorEvent(STREAM_MESSAGES.badEvent, true) : event);
      if (finished) return;
    }
  };

  try {
    while (!finished && !signal?.aborted) {
      const { done, value } = await reader.read();
      if (done) {
        buffer += decoder.decode();
        handleBlocks(true);
        break;
      }
      buffer += decoder.decode(value, { stream: true });
      handleBlocks(false);
    }
  } catch {
    emit(errorEvent(STREAM_MESSAGES.network, true));
  } finally {
    // Stop the download once we're done with it (after an error, a complete map or an abort).
    reader.cancel().catch(() => {});
  }

  emit(errorEvent(STREAM_MESSAGES.endedEarly, true));
};

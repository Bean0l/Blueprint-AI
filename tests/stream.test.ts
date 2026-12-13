import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectMapSchema, type StreamEvent } from "@/lib/map-schema";
import { readBuildStream, STREAM_MESSAGES } from "@/lib/stream";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);
const request = { plan: "x".repeat(60) };
const domains = weather.nodes.filter((n) => n.level === "domain");

const sse = (event: unknown) => `data: ${JSON.stringify(event)}\n\n`;

/** A 200 response whose body arrives in the given chunks. */
function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
  return new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function mockFetch(response: Response | (() => Promise<Response>)) {
  const fn = vi.fn(typeof response === "function" ? response : async () => response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function collect(signal?: AbortSignal): Promise<StreamEvent[]> {
  const events: StreamEvent[] = [];
  await readBuildStream(request, (event) => events.push(event), signal);
  return events;
}

afterEach(() => vi.unstubAllGlobals());

const started = { type: "agent_started", agent: "architecture", task: "Finding the main parts" };
const finished = { type: "agent_finished", agent: "architecture", nodes: domains, edges: [] };
const complete = { type: "map_complete", projectId: "abc123", map: weather };

describe("readBuildStream", () => {
  it("POSTs the plan to /api/generate", async () => {
    const fetchMock = mockFetch(streamResponse([sse(complete)]));
    await collect();
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/generate");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(request);
  });

  it("reads events in order", async () => {
    mockFetch(streamResponse([sse(started), sse(finished), sse(complete)]));
    const events = await collect();
    expect(events.map((e) => e.type)).toEqual(["agent_started", "agent_finished", "map_complete"]);
  });

  it("parses an event split across two chunks", async () => {
    const whole = sse(finished) + sse(complete);
    const cut = Math.floor(sse(finished).length / 2);
    mockFetch(streamResponse([whole.slice(0, cut), whole.slice(cut)]));
    const events = await collect();
    expect(events.map((e) => e.type)).toEqual(["agent_finished", "map_complete"]);
    expect(events[0]).toEqual(finished);
  });

  it("parses events split one character at a time, with CRLF line endings", async () => {
    const whole = (sse(started) + sse(complete)).replaceAll("\n", "\r\n");
    mockFetch(streamResponse([...whole]));
    const events = await collect();
    expect(events.map((e) => e.type)).toEqual(["agent_started", "map_complete"]);
  });

  it("ignores comments and keep-alive lines", async () => {
    mockFetch(streamResponse([": keep-alive\n\n", sse(started), "\n\n", sse(complete)]));
    const events = await collect();
    expect(events.map((e) => e.type)).toEqual(["agent_started", "map_complete"]);
  });

  it("turns bad JSON into one friendly retryable error", async () => {
    mockFetch(streamResponse([sse(started), "data: {not json\n\n", sse(complete)]));
    const events = await collect();
    expect(events).toEqual([started, { type: "error", message: STREAM_MESSAGES.badEvent, retryable: true }]);
  });

  it("turns an event that fails the schema into one friendly error", async () => {
    mockFetch(streamResponse([sse({ type: "agent_started", agent: "robot", task: "" })]));
    const events = await collect();
    expect(events).toEqual([{ type: "error", message: STREAM_MESSAGES.badEvent, retryable: true }]);
  });

  it("passes a server error event through and stops", async () => {
    const error = { type: "error", message: "The AI is busy. Try again.", retryable: true };
    mockFetch(streamResponse([sse(started), sse(error), sse(complete)]));
    const events = await collect();
    expect(events).toEqual([started, error]);
  });

  it("reports a stream that ends before the map is complete", async () => {
    mockFetch(streamResponse([sse(started)]));
    const events = await collect();
    expect(events).toEqual([started, { type: "error", message: STREAM_MESSAGES.endedEarly, retryable: true }]);
  });

  it("shows the friendly message from a 400, without Try again", async () => {
    mockFetch(Response.json({ error: "Your plan needs at least 50 characters." }, { status: 400 }));
    expect(await collect()).toEqual([
      { type: "error", message: "Your plan needs at least 50 characters.", retryable: false },
    ]);
  });

  it("shows the daily limit message from a 429, without Try again", async () => {
    const message = "You've reached today's limit of 5 maps. Try again tomorrow.";
    mockFetch(Response.json({ error: message }, { status: 429 }));
    expect(await collect()).toEqual([{ type: "error", message, retryable: false }]);
  });

  it("falls back to friendly messages when an error body is not JSON", async () => {
    mockFetch(new Response("<html>oops</html>", { status: 429 }));
    expect(await collect()).toEqual([{ type: "error", message: STREAM_MESSAGES.limit, retryable: false }]);
  });

  it("hides the details of a 500 and offers Try again", async () => {
    mockFetch(Response.json({ error: "TypeError: x is undefined at line 4" }, { status: 500 }));
    expect(await collect()).toEqual([{ type: "error", message: STREAM_MESSAGES.server, retryable: true }]);
  });

  it("reports a network failure as retryable", async () => {
    mockFetch(async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await collect()).toEqual([{ type: "error", message: STREAM_MESSAGES.network, retryable: true }]);
  });

  it("stops quietly when aborted mid-stream", async () => {
    const controller = new AbortController();
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        stream.enqueue(encoder.encode(sse(started)));
        // Never closes, like a slow agent.
      },
    });
    mockFetch(new Response(body, { status: 200 }));

    const events: StreamEvent[] = [];
    await readBuildStream(request, (event) => {
      events.push(event);
      controller.abort();
    }, controller.signal);
    expect(events).toEqual([started]);
  });

  it("stops quietly when aborted before the response arrives", async () => {
    const controller = new AbortController();
    controller.abort();
    mockFetch(async () => {
      throw new DOMException("Aborted", "AbortError");
    });
    expect(await collect(controller.signal)).toEqual([]);
  });
});

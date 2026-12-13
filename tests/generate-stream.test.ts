import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectMapSchema, StreamEventSchema, type StreamEvent } from "@/lib/map-schema";
import { runFakePipeline } from "@/lib/server/fake-pipeline";
import { eventStreamResponse } from "@/lib/server/event-stream";
import { POST } from "@/app/api/generate/route";

async function readEvents(response: Response): Promise<StreamEvent[]> {
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => StreamEventSchema.parse(JSON.parse(chunk.slice("data: ".length))));
}

const PLAN = "A web app where people search for a city and see the weather forecast for the week.";

function post(body: unknown, query = ""): Request {
  return new Request(`http://localhost/api/generate${query}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("POST /api/generate (fake pipeline)", () => {
  it("streams the events in contract order and a full map at the end", async () => {
    const response = eventStreamResponse((send, signal) => runFakePipeline(send, signal, { stepMs: 0 }));
    expect(response.headers.get("Content-Type")).toContain("text/event-stream");

    const events = await readEvents(response);
    expect(events.map((e) => `${e.type}:${"agent" in e ? e.agent : ""}`)).toEqual([
      "agent_started:manager",
      "agent_finished:manager",
      "agent_started:architecture",
      "agent_finished:architecture",
      "agent_started:features",
      "agent_finished:features",
      "agent_started:tech",
      "agent_finished:tech",
      "map_complete:",
    ]);

    const last = events.at(-1);
    if (last?.type !== "map_complete") throw new Error("expected map_complete");
    expect(ProjectMapSchema.safeParse(last.map).success).toBe(true);

    // Each node and edge arrives exactly once across the agent events.
    const sentNodes = events.flatMap((e) => (e.type === "agent_finished" ? e.nodes : []));
    const sentEdges = events.flatMap((e) => (e.type === "agent_finished" ? e.edges : []));
    expect(sentNodes).toHaveLength(last.map.nodes.length);
    expect(sentEdges).toHaveLength(last.map.edges.length);
  });

  it("ends with one friendly error event when a step fails", async () => {
    const response = eventStreamResponse((send, signal) =>
      runFakePipeline(send, signal, { stepMs: 0, failAfter: "features" }),
    );
    const events = await readEvents(response);
    expect(events.at(-1)).toMatchObject({ type: "error", retryable: true });
    expect(events.some((e) => e.type === "map_complete")).toBe(false);
  });

  it("rejects a plan that is too short with a friendly 400", async () => {
    const response = await POST(post({ plan: "too short" }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.stringContaining("at least") });
  });

  it("rejects a body that isn't JSON", async () => {
    const response = await POST(post("{oops"));
    expect(response.status).toBe(400);
  });

  it("streams for a valid plan", async () => {
    const response = await POST(post({ plan: PLAN }));
    expect(response.status).toBe(200);
    const events = await readEvents(response);
    expect(events.at(-1)?.type).toBe("map_complete");
  });
});

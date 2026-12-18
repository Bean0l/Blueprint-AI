import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectMapSchema, StreamEventSchema, type MapNode, type StreamEvent } from "@/lib/map-schema";
import type { ConverseFn } from "@/lib/server/bedrock";
import { eventStreamResponse } from "@/lib/server/event-stream";
import { runPipeline } from "@/lib/server/pipeline";
import weatherApp from "../public/examples/weather-app.json";
import { jsonReply, stubBedrockEnv } from "./helpers/fake-bedrock";

const example = ProjectMapSchema.parse(weatherApp);
const PLAN = "WeatherNow is a web app where people search for any city to see the weather and save favorites.";

const levelOf = new Map(example.nodes.map((n) => [n.id, n.level]));
const draftFields = (n: MapNode) => ({
  id: n.id,
  label: n.label,
  summary: n.summary,
  explanation: n.explanation,
  sourceQuote: n.sourceQuote,
  suggested: false,
});
const edgesAt = (level: string) =>
  example.edges
    .filter((e) => levelOf.get(e.source) === level && levelOf.get(e.target) === level)
    .map(({ source, target, label }) => ({ source, target, label }));
const nodesAt = (level: string) => example.nodes.filter((n) => n.level === level);

// What each agent would reply for the weather example.
const replies = {
  architecture: {
    kind: "map",
    project: example.project,
    domains: nodesAt("domain").map((n) => ({ ...draftFields(n), color: n.color })),
    edges: edgesAt("domain"),
  },
  features: {
    services: nodesAt("service").map((n) => ({ ...draftFields(n), domainId: n.parentId })),
    edges: edgesAt("service"),
  },
  tech: {
    tools: nodesAt("tool").map((n) => ({ ...draftFields(n), serviceId: n.parentId })),
    edges: edgesAt("tool"),
  },
};

/** Answers as whichever agent the system prompt is for. */
function agentConverse(overrides: Partial<Record<keyof typeof replies, () => unknown>> = {}) {
  return vi.fn<ConverseFn>(async (input) => {
    const system = input.system?.[0].text ?? "";
    const agent = (["architecture", "features", "tech"] as const).find((a) => system.includes(`the ${a} agent`));
    if (!agent) throw new Error("unknown agent");
    const override = overrides[agent];
    return jsonReply(override ? override() : replies[agent]);
  });
}

async function runAndCollect(converse: ConverseFn, title?: string): Promise<StreamEvent[]> {
  const response = eventStreamResponse((send, signal) => runPipeline(send, signal, { plan: PLAN, title, converse }).then(() => {}));
  const text = await response.text();
  return text
    .split("\n\n")
    .filter((chunk) => chunk.startsWith("data: "))
    .map((chunk) => StreamEventSchema.parse(JSON.parse(chunk.slice(6))));
}

beforeEach(() => {
  stubBedrockEnv();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("agent pipeline", () => {
  it("runs the agents in order and streams a complete, valid map", async () => {
    const converse = agentConverse();
    const events = await runAndCollect(converse);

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
    expect(converse).toHaveBeenCalledTimes(3);

    const last = events.at(-1);
    if (last?.type !== "map_complete") throw new Error("expected map_complete");
    expect(last.map.nodes).toHaveLength(example.nodes.length);
    expect(last.map.edges).toHaveLength(example.edges.length);
    expect(last.projectId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("passes the user's title through to the map", async () => {
    const events = await runAndCollect(agentConverse(), "My Weather");
    const last = events.at(-1);
    expect(last?.type === "map_complete" && last.map.project.name).toBe("My Weather");
  });

  it("stops with one friendly error if an agent fails, and sends no map", async () => {
    const converse = agentConverse({ features: () => ({ services: [], edges: [] }) });
    const events = await runAndCollect(converse);

    expect(events.at(-1)).toMatchObject({ type: "error", retryable: true });
    expect(events.some((e) => e.type === "map_complete")).toBe(false);
    expect(events.some((e) => e.type === "agent_started" && e.agent === "tech")).toBe(false);
  });

  it("does not call later agents after the user leaves", async () => {
    const abort = new AbortController();
    const converse = agentConverse({
      architecture: () => {
        abort.abort();
        return replies.architecture;
      },
    });
    const send = vi.fn();
    await runPipeline(send, abort.signal, { plan: PLAN, converse }).catch(() => {});
    // The architecture call finished, but nothing after it should run.
    expect(converse).toHaveBeenCalledTimes(1);
    expect(send.mock.calls.some(([e]) => e.type === "map_complete")).toBe(false);
  });
});

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { applyStreamEvent } from "@/lib/apply-stream-event";
import { fakeBuildStream, splitMapByAgent } from "@/lib/fake-stream";
import { ProjectMapSchema, type StreamEvent } from "@/lib/map-schema";
import { useMapStore, type AgentStatus } from "@/store/map-store";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);
const store = () => useMapStore.getState();
const request = { plan: "x".repeat(60) };
const fast = { delayMs: [0, 0] } as const;

beforeEach(() => store().reset());

describe("splitMapByAgent", () => {
  it("gives every node and edge to exactly one agent, by level", () => {
    const slices = splitMapByAgent(weather);
    expect(slices.manager).toEqual({ nodes: [], edges: [] });
    expect(slices.architecture.nodes.every((n) => n.level === "domain")).toBe(true);
    expect(slices.features.nodes.every((n) => n.level === "service")).toBe(true);
    expect(slices.tech.nodes.every((n) => n.level === "tool")).toBe(true);
    const all = Object.values(slices);
    expect(all.reduce((sum, s) => sum + s.nodes.length, 0)).toBe(weather.nodes.length);
    expect(all.reduce((sum, s) => sum + s.edges.length, 0)).toBe(weather.edges.length);
  });

  it("only sends edges whose ends already exist", () => {
    const slices = splitMapByAgent(weather);
    const known = new Set<string>();
    for (const agent of ["architecture", "features", "tech"] as const) {
      for (const node of slices[agent].nodes) known.add(node.id);
      for (const edge of slices[agent].edges) {
        expect(known.has(edge.source) && known.has(edge.target)).toBe(true);
      }
    }
  });
});

describe("fakeBuildStream", () => {
  it("drives every agent through working and done, ending with the full map in the store", async () => {
    const seen: string[] = [];
    let projectId: string | undefined;
    await fakeBuildStream(request, (event) => {
      const outcome = applyStreamEvent(event);
      if (outcome.kind === "complete") projectId = outcome.projectId;
      if (event.type === "agent_started" || event.type === "agent_finished") {
        seen.push(`${event.agent}:${store().agents[event.agent].status}`);
      }
    }, undefined, fast);

    expect(seen).toEqual([
      "manager:working", "manager:done",
      "architecture:working", "architecture:done",
      "features:working", "features:done",
      "tech:working", "tech:done",
    ]);
    expect(projectId).toBeDefined();
    expect(new Set(store().nodes.map((n) => n.id))).toEqual(new Set(weather.nodes.map((n) => n.id)));
    expect(store().edges).toHaveLength(weather.edges.length);
  });

  it("can end with a retryable error at a chosen agent", async () => {
    const events: StreamEvent[] = [];
    await fakeBuildStream(request, (event) => {
      events.push(event);
      applyStreamEvent(event);
    }, undefined, { ...fast, failAt: "features" });

    expect(events.at(-1)).toMatchObject({ type: "error", retryable: true });
    const statuses: Record<string, AgentStatus> = Object.fromEntries(
      Object.entries(store().agents).map(([name, state]) => [name, state.status]),
    );
    expect(statuses).toEqual({ manager: "done", architecture: "done", features: "error", tech: "waiting" });
  });

  it("stops quietly when aborted", async () => {
    const controller = new AbortController();
    const events: StreamEvent[] = [];
    const run = fakeBuildStream(request, (event) => {
      events.push(event);
      if (event.type === "agent_started" && event.agent === "architecture") controller.abort();
    }, controller.signal, { delayMs: [5, 5] });
    await run;
    expect(events.map((e) => e.type)).toEqual(["agent_started", "agent_finished", "agent_started"]);
  });

  it("waits a realistic time per agent by default", async () => {
    const controller = new AbortController();
    const events: StreamEvent[] = [];
    const run = fakeBuildStream(request, (event) => events.push(event), controller.signal);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(events).toHaveLength(1);
    controller.abort();
    await run;
  });
});

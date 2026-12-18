import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { applyStreamEvent } from "@/lib/apply-stream-event";
import { ProjectMapSchema } from "@/lib/map-schema";
import { useMapStore } from "@/store/map-store";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);
const store = () => useMapStore.getState();
const domains = weather.nodes.filter((n) => n.level === "domain");

beforeEach(() => store().reset());

describe("applyStreamEvent", () => {
  it("marks an agent working with its task", () => {
    const outcome = applyStreamEvent({ type: "agent_started", agent: "architecture", task: "Finding parts" });
    expect(outcome).toEqual({ kind: "progress" });
    expect(store().agents.architecture).toEqual({ status: "working", task: "Finding parts" });
  });

  it("adds nodes and marks the agent done when it finishes", () => {
    applyStreamEvent({ type: "agent_started", agent: "architecture", task: "Finding parts" });
    applyStreamEvent({ type: "agent_finished", agent: "architecture", nodes: domains, edges: [] });
    expect(store().nodes).toHaveLength(domains.length);
    expect(store().agents.architecture.status).toBe("done");
  });

  it("does not reload the map on map_complete, and passes the project id", () => {
    applyStreamEvent({ type: "agent_finished", agent: "architecture", nodes: domains, edges: [] });
    store().toggleExpand(domains[0].id);
    const outcome = applyStreamEvent({ type: "map_complete", projectId: "abc123", map: weather });
    expect(outcome).toEqual({ kind: "complete", projectId: "abc123" });
    expect(store().nodes).toHaveLength(domains.length);
    expect(store().expandedIds.has(domains[0].id)).toBe(true);
    expect(store().project).toEqual(weather.project);
  });

  it("marks the working agent as error and returns the message", () => {
    applyStreamEvent({ type: "agent_started", agent: "manager", task: "Reading" });
    applyStreamEvent({ type: "agent_finished", agent: "manager", nodes: [], edges: [] });
    applyStreamEvent({ type: "agent_started", agent: "features", task: "Breaking down" });
    const outcome = applyStreamEvent({ type: "error", message: "Oops, try again.", retryable: true });
    expect(outcome).toEqual({ kind: "error", message: "Oops, try again.", retryable: true });
    expect(store().agents.features.status).toBe("error");
    expect(store().agents.manager.status).toBe("done");
    expect(store().agents.tech.status).toBe("waiting");
  });

  it("handles an error before any agent started", () => {
    const outcome = applyStreamEvent({ type: "error", message: "Limit reached.", retryable: false });
    expect(outcome).toEqual({ kind: "error", message: "Limit reached.", retryable: false });
    expect(Object.values(store().agents).every((a) => a.status === "waiting")).toBe(true);
  });
});

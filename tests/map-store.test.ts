import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { ProjectMapSchema } from "@/lib/map-schema";
import { getDomainColor, useMapStore } from "@/store/map-store";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);
const store = () => useMapStore.getState();

beforeEach(() => store().reset());

describe("map store", () => {
  it("loads a map collapsed and unselected", () => {
    store().selectNode("frontend");
    store().toggleExpand("frontend");
    store().loadMap(weather);
    expect(store().nodes).toHaveLength(weather.nodes.length);
    expect(store().expandedIds.size).toBe(0);
    expect(store().selectedId).toBeNull();
  });

  it("toggles a node open and closed", () => {
    store().toggleExpand("frontend");
    expect(store().expandedIds.has("frontend")).toBe(true);
    store().toggleExpand("frontend");
    expect(store().expandedIds.has("frontend")).toBe(false);
  });

  it("expand all opens every node with children, and only those", () => {
    store().loadMap(weather);
    store().expandAll();
    const ids = store().expandedIds;
    expect(ids.has("frontend")).toBe(true);
    expect(ids.has("city-search")).toBe(true);
    expect(ids.has("react-search")).toBe(false);
    store().collapseAll();
    expect(store().expandedIds.size).toBe(0);
  });

  it("adds agent slices and replaces nodes with the same id", () => {
    const domains = weather.nodes.filter((n) => n.level === "domain");
    store().addNodes(domains, []);
    store().addNodes([{ ...domains[0], label: "Renamed" }], []);
    expect(store().nodes).toHaveLength(domains.length);
    expect(store().nodes[0].label).toBe("Renamed");
  });

  it("tracks agent status and resets it", () => {
    store().setAgentStatus("architecture", "working", "Finding the main parts");
    expect(store().agents.architecture).toEqual({ status: "working", task: "Finding the main parts" });
    store().reset();
    expect(store().agents.architecture.status).toBe("waiting");
  });

  it("finds a tool's domain color", () => {
    const tool = weather.nodes.find((n) => n.id === "react-search");
    expect(tool && getDomainColor(weather.nodes, tool)).toBe("blue");
  });
});

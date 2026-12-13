import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ProjectMapSchema, type MapEdge, type MapNode } from "@/lib/map-schema";
import { getVisibleGraph } from "@/lib/visible-graph";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);

function node(id: string, level: MapNode["level"], parentId: string | null): MapNode {
  return {
    id,
    label: id,
    level,
    parentId,
    ...(level === "domain" ? { color: "blue" as const } : {}),
    summary: `${id} summary`,
    explanation: `${id} explanation`,
    createdBy: "architecture",
  };
}

function edge(source: string, target: string, label?: string): MapEdge {
  return { id: `${source}-to-${target}`, source, target, ...(label === undefined ? {} : { label }) };
}

// Two domains, each with two services, each service with one tool.
const nodes: MapNode[] = [
  node("a", "domain", null),
  node("b", "domain", null),
  node("a1", "service", "a"),
  node("a2", "service", "a"),
  node("b1", "service", "b"),
  node("b2", "service", "b"),
  node("a1-tool", "tool", "a1"),
  node("a2-tool", "tool", "a2"),
  node("b1-tool", "tool", "b1"),
  node("b2-tool", "tool", "b2"),
];

const ids = (graph: ReturnType<typeof getVisibleGraph>) => graph.nodes.map((n) => n.node.id).sort();
const pairs = (graph: ReturnType<typeof getVisibleGraph>) => graph.edges.map((e) => `${e.source}>${e.target}`).sort();

describe("visible nodes", () => {
  it("shows only domains at start", () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set());
    expect(ids(graph)).toEqual(["auth", "backend", "database", "frontend"]);
    expect(graph.nodes.every((n) => n.parentId === null && !n.expanded && n.hasChildren)).toBe(true);
  });

  it("shows services inside an expanded domain with that domain as parent", () => {
    const graph = getVisibleGraph(nodes, [], new Set(["a"]));
    expect(ids(graph)).toEqual(["a", "a1", "a2", "b"]);
    expect(graph.nodes.find((n) => n.node.id === "a1")?.parentId).toBe("a");
    expect(graph.nodes.find((n) => n.node.id === "a")?.expanded).toBe(true);
  });

  it("nests tools inside services inside domains", () => {
    const graph = getVisibleGraph(nodes, [], new Set(["a", "a1"]));
    expect(ids(graph)).toEqual(["a", "a1", "a1-tool", "a2", "b"]);
    expect(graph.nodes.find((n) => n.node.id === "a1-tool")?.parentId).toBe("a1");
    expect(graph.nodes.find((n) => n.node.id === "a1-tool")?.hasChildren).toBe(false);
  });

  it("hides the whole subtree when a domain collapses, even if a service inside stays expanded", () => {
    const graph = getVisibleGraph(nodes, [], new Set(["a1"]));
    expect(ids(graph)).toEqual(["a", "b"]);
  });

  it("lists parents before their children", () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set(weather.nodes.map((n) => n.id)));
    const seen = new Set<string>();
    for (const n of graph.nodes) {
      if (n.parentId !== null) expect(seen.has(n.parentId)).toBe(true);
      seen.add(n.node.id);
    }
    expect(graph.nodes).toHaveLength(weather.nodes.length);
  });

  it("hides nodes whose parent has not arrived yet", () => {
    const graph = getVisibleGraph([node("a", "domain", null), node("x1", "service", "x")], [], new Set(["a", "x"]));
    expect(ids(graph)).toEqual(["a"]);
  });

  it("does not mark a node without children as expanded", () => {
    const graph = getVisibleGraph([node("a", "domain", null)], [], new Set(["a"]));
    expect(graph.nodes[0]).toMatchObject({ expanded: false, hasChildren: false });
  });
});

describe("visible edges", () => {
  it("reroutes a hidden line to the nearest visible ancestors", () => {
    const graph = getVisibleGraph(nodes, [edge("a1-tool", "b2-tool", "Sends data")], new Set());
    expect(graph.edges).toEqual([{ id: "a1-tool-to-b2-tool", source: "a", target: "b", label: "Sends data" }]);

    const opened = getVisibleGraph(nodes, [edge("a1-tool", "b2-tool")], new Set(["a", "b", "b2"]));
    expect(pairs(opened)).toEqual(["a1>b2-tool"]);
  });

  it("keeps one line when several end up between the same two nodes and joins their labels", () => {
    const graph = getVisibleGraph(
      nodes,
      [edge("a", "b", "First"), edge("a1", "b1", "Second"), edge("a2", "b2", "First")],
      new Set(),
    );
    expect(graph.edges).toEqual([{ id: "a-to-b", source: "a", target: "b", label: "First · Second" }]);
  });

  it("treats lines in opposite directions as the same pair", () => {
    const graph = getVisibleGraph(nodes, [edge("a1", "b1"), edge("b2", "a2")], new Set());
    expect(pairs(graph)).toEqual(["a>b"]);
  });

  it("turns many labels into a count", () => {
    const graph = getVisibleGraph(
      nodes,
      [edge("a1", "b1", "One"), edge("a1", "b2", "Two"), edge("a2", "b1", "Three")],
      new Set(),
    );
    expect(graph.edges[0]?.label).toBe("3 connections");
  });

  it("drops lines that land on the same node", () => {
    const graph = getVisibleGraph(nodes, [edge("a1", "a2"), edge("a1-tool", "a2-tool")], new Set());
    expect(graph.edges).toEqual([]);
  });

  it("drops lines where one end sits inside the other", () => {
    const graph = getVisibleGraph(nodes, [edge("a1-tool", "a"), edge("b", "b1")], new Set(["a", "b"]));
    expect(graph.edges).toEqual([]);
  });

  it("draws lines between the real nodes once they are visible", () => {
    const graph = getVisibleGraph(nodes, [edge("a1", "a2", "Calls")], new Set(["a"]));
    expect(graph.edges).toEqual([{ id: "a1-to-a2", source: "a1", target: "a2", label: "Calls" }]);
  });

  it("dedupes the weather example down to one line per domain pair when collapsed", () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set());
    expect(pairs(graph)).toEqual(["auth>database", "backend>auth", "backend>database", "frontend>auth", "frontend>backend"].sort());
  });
});

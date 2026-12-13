import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { HEADER_HEIGHT, LEAF_SIZE, layoutGraph, type NodeBox } from "@/lib/layout";
import { ProjectMapSchema } from "@/lib/map-schema";
import { getVisibleGraph, type VisibleGraph } from "@/lib/visible-graph";

const weather = ProjectMapSchema.parse(
  JSON.parse(readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8")),
);
const allParents = new Set(weather.nodes.flatMap((n) => (n.parentId === null ? [] : [n.parentId])));

function overlaps(a: NodeBox, b: NodeBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Siblings never overlap, and every child sits inside its parent, below the header. */
function expectNoOverlaps(graph: VisibleGraph, boxes: Map<string, NodeBox>) {
  const siblings = new Map<string | null, string[]>();
  for (const n of graph.nodes) {
    expect(boxes.has(n.node.id), `missing box for ${n.node.id}`).toBe(true);
    siblings.set(n.parentId, [...(siblings.get(n.parentId) ?? []), n.node.id]);
  }

  for (const group of siblings.values()) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = boxes.get(group[i]!)!;
        const b = boxes.get(group[j]!)!;
        expect(overlaps(a, b), `${group[i]} overlaps ${group[j]}`).toBe(false);
      }
    }
  }

  for (const n of graph.nodes) {
    if (n.parentId === null) continue;
    const child = boxes.get(n.node.id)!;
    const parent = boxes.get(n.parentId)!;
    // Child coordinates are relative to the parent.
    expect(child.x).toBeGreaterThanOrEqual(0);
    expect(child.y).toBeGreaterThanOrEqual(HEADER_HEIGHT);
    expect(child.x + child.width).toBeLessThanOrEqual(parent.width);
    expect(child.y + child.height).toBeLessThanOrEqual(parent.height);
  }
}

describe("layout", () => {
  it("places only domains at their collapsed size at start", async () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set());
    const boxes = await layoutGraph(graph);
    expect(boxes.size).toBe(4);
    for (const box of boxes.values()) expect(box).toMatchObject(LEAF_SIZE.domain);
    expectNoOverlaps(graph, boxes);
  });

  it("grows an expanded domain to fit its services", async () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set(["frontend"]));
    const boxes = await layoutGraph(graph);
    const frontend = boxes.get("frontend")!;
    expect(frontend.width).toBeGreaterThan(LEAF_SIZE.service.width);
    expect(frontend.height).toBeGreaterThan(HEADER_HEIGHT + LEAF_SIZE.service.height);
    expectNoOverlaps(graph, boxes);
  });

  it("never overlaps with one service open", async () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, new Set(["backend", "weather-api"]));
    expectNoOverlaps(graph, await layoutGraph(graph));
  });

  it("never overlaps with everything expanded", async () => {
    const graph = getVisibleGraph(weather.nodes, weather.edges, allParents);
    expect(graph.nodes).toHaveLength(weather.nodes.length);
    expectNoOverlaps(graph, await layoutGraph(graph));
  });

  it("never overlaps top to bottom either, for phones", async () => {
    for (const expanded of [new Set<string>(), new Set(["frontend"]), allParents]) {
      const graph = getVisibleGraph(weather.nodes, weather.edges, expanded);
      expectNoOverlaps(graph, await layoutGraph(graph, "DOWN"));
    }
  });

  it("never overlaps with each domain expanded on its own", async () => {
    for (const domain of weather.nodes.filter((n) => n.level === "domain")) {
      const graph = getVisibleGraph(weather.nodes, weather.edges, new Set([domain.id]));
      expectNoOverlaps(graph, await layoutGraph(graph));
    }
  });
});

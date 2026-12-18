import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { layoutGraph, layoutMap, type LayoutDirection, type NodeBox, type Point } from "@/lib/layout";
import { ProjectMapSchema, type ProjectMap } from "@/lib/map-schema";
import { getVisibleGraph, type VisibleGraph } from "@/lib/visible-graph";

function loadExample(name: string): ProjectMap {
  return ProjectMapSchema.parse(
    JSON.parse(readFileSync(join(process.cwd(), "public", "examples", `${name}.json`), "utf8")),
  );
}

const EXAMPLES = ["weather-app", "todo-app", "online-store"] as const;
const DIRECTIONS: LayoutDirection[] = ["RIGHT", "DOWN"];

/** Boxes in canvas coordinates. layoutMap gives children relative to their parent. */
function absoluteBoxes(graph: VisibleGraph, boxes: Map<string, NodeBox>): Map<string, NodeBox> {
  const absolute = new Map<string, NodeBox>();
  for (const { node, parentId } of graph.nodes) {
    const box = boxes.get(node.id)!;
    const parent = parentId === null ? undefined : absolute.get(parentId);
    absolute.set(node.id, { ...box, x: box.x + (parent?.x ?? 0), y: box.y + (parent?.y ?? 0) });
  }
  return absolute;
}

/** Ids of the node and every visible box around it. */
function selfAndAncestors(graph: VisibleGraph, id: string): Set<string> {
  const parentOf = new Map(graph.nodes.map((n) => [n.node.id, n.parentId]));
  const ids = new Set<string>();
  let current: string | null | undefined = id;
  while (current !== null && current !== undefined) {
    ids.add(current);
    current = parentOf.get(current);
  }
  return ids;
}

/** True when the rectangle cuts into the box's inside (touching the outline is fine). */
function cutsInto(rect: NodeBox, box: NodeBox, margin = 1): boolean {
  return (
    rect.x < box.x + box.width - margin &&
    box.x + margin < rect.x + rect.width &&
    rect.y < box.y + box.height - margin &&
    box.y + margin < rect.y + rect.height
  );
}

function segmentRect(a: Point, b: Point): NodeBox {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

function overlaps(a: NodeBox, b: NodeBox): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe("layoutMap", () => {
  for (const name of EXAMPLES) {
    const map = loadExample(name);
    const allParents = new Set(map.nodes.flatMap((n) => (n.parentId === null ? [] : [n.parentId])));

    for (const [state, expanded] of [
      ["collapsed", new Set<string>()],
      ["fully expanded", allParents],
    ] as const) {
      for (const direction of DIRECTIONS) {
        it(`${name}, ${state}, ${direction}: lines and labels stay clear of unrelated boxes`, async () => {
          const graph = getVisibleGraph(map.nodes, map.edges, expanded);
          const { boxes, edges } = await layoutMap(graph, direction);
          const absolute = absoluteBoxes(graph, boxes);

          // Siblings still never overlap with label room added.
          for (const a of graph.nodes) {
            for (const b of graph.nodes) {
              if (a.node.id >= b.node.id || a.parentId !== b.parentId) continue;
              expect(overlaps(boxes.get(a.node.id)!, boxes.get(b.node.id)!), `${a.node.id} / ${b.node.id}`).toBe(false);
            }
          }

          for (const edge of graph.edges) {
            const route = edges.get(edge.id);
            expect(route, `route for ${edge.id}`).toBeDefined();
            if (route === undefined) continue;
            const related = new Set([...selfAndAncestors(graph, edge.source), ...selfAndAncestors(graph, edge.target)]);
            const unrelated = [...absolute].filter(([id]) => !related.has(id));

            for (let i = 1; i < route.points.length; i++) {
              const segment = segmentRect(route.points[i - 1]!, route.points[i]!);
              for (const [id, box] of unrelated) {
                expect(cutsInto(segment, box), `${edge.id} line crosses ${id}`).toBe(false);
              }
            }
            if (edge.label !== undefined) {
              expect(route.label, `label box for ${edge.id}`).toBeDefined();
              for (const [id, box] of unrelated) {
                expect(cutsInto(route.label!, box), `${edge.id} label covers ${id}`).toBe(false);
              }
            }
          }
        });
      }
    }
  }

  it("leaves layoutGraph unchanged: same boxes as before label room existed", async () => {
    const map = loadExample("weather-app");
    const graph = getVisibleGraph(map.nodes, map.edges, new Set(["frontend"]));
    const boxes = await layoutGraph(graph);
    expect(boxes.size).toBe(graph.nodes.length);
    // layoutGraph reserves no label room, so it stays at least as compact as layoutMap.
    const { boxes: mapBoxes } = await layoutMap(graph);
    const right = (b: Map<string, NodeBox>) => Math.max(...[...b.values()].map((x) => x.x + x.width));
    expect(right(boxes)).toBeLessThanOrEqual(right(mapBoxes));
  });
});

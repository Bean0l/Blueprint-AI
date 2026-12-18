import ELK, { type ElkExtendedEdge, type ElkNode } from "elkjs/lib/elk.bundled.js";
import type { Level } from "@/lib/map-schema";
import type { VisibleGraph } from "@/lib/visible-graph";

export type Size = { width: number; height: number };

/** Where a node goes. x and y are relative to its parent box (or the canvas for domains). */
export type NodeBox = Size & { x: number; y: number };

/** Size of a collapsed box. MapNode renders at exactly this size so the layout stays true. */
export const LEAF_SIZE: Record<Level, Size> = {
  domain: { width: 240, height: 96 },
  service: { width: 220, height: 88 },
  tool: { width: 200, height: 80 },
};

/** RIGHT suits wide screens, DOWN suits tall phone screens. */
export type LayoutDirection = "RIGHT" | "DOWN";

/** Room at the top of an expanded box for its label and summary. */
export const HEADER_HEIGHT = 84;
const SIDE_PADDING = 16;
const MIN_EXPANDED_WIDTH = 260;

const elk = new ELK();

const ROOT_OPTIONS: Record<string, string> = {
  "elk.algorithm": "layered",
  "elk.hierarchyHandling": "INCLUDE_CHILDREN",
  "elk.spacing.nodeNode": "40",
  "elk.layered.spacing.nodeNodeBetweenLayers": "80",
  "elk.spacing.edgeNode": "24",
  "elk.layered.spacing.edgeNodeBetweenLayers": "24",
  "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
  "elk.padding": "[top=24,left=24,bottom=24,right=24]",
};

const EXPANDED_OPTIONS: Record<string, string> = {
  "elk.padding": `[top=${HEADER_HEIGHT},left=${SIDE_PADDING},bottom=${SIDE_PADDING},right=${SIDE_PADDING}]`,
  "elk.nodeSize.constraints": "MINIMUM_SIZE",
  "elk.nodeSize.minimum": `(${MIN_EXPANDED_WIDTH}, ${HEADER_HEIGHT + 2 * SIDE_PADDING})`,
  "elk.spacing.nodeNode": "24",
  "elk.layered.spacing.nodeNodeBetweenLayers": "48",
};

/** A point on the canvas, in the same frame React Flow uses for absolute positions. */
export type Point = { x: number; y: number };

/** How ELK drew one line: its corner points from start to end, and where its label goes. Canvas coordinates. */
export type EdgeRoute = {
  points: Point[];
  label?: NodeBox;
};

export type MapLayout = {
  boxes: Map<string, NodeBox>;
  edges: Map<string, EdgeRoute>;
};

/** Room ELK keeps for a line label. MapEdge truncates text wider than this. */
export const EDGE_LABEL_MAX_WIDTH = 176;
const EDGE_LABEL_HEIGHT = 20;
const EDGE_LABEL_CHAR_WIDTH = 6.2;
const EDGE_LABEL_PADDING = 14;

function labelWidth(text: string): number {
  return Math.min(EDGE_LABEL_MAX_WIDTH, Math.ceil(text.length * EDGE_LABEL_CHAR_WIDTH) + EDGE_LABEL_PADDING);
}

/** Lay out the visible graph with nested boxes. Expanded boxes grow to fit their children. */
export async function layoutGraph(
  graph: VisibleGraph,
  direction: LayoutDirection = "RIGHT",
): Promise<Map<string, NodeBox>> {
  return (await runLayout(graph, direction, false)).boxes;
}

/**
 * Like layoutGraph, but also returns ELK's route for every line, so lines go around boxes
 * instead of through them. Labels get room in the layout, so they don't cover boxes.
 */
export async function layoutMap(graph: VisibleGraph, direction: LayoutDirection = "RIGHT"): Promise<MapLayout> {
  return runLayout(graph, direction, true);
}

async function runLayout(graph: VisibleGraph, direction: LayoutDirection, withRoutes: boolean): Promise<MapLayout> {
  const elkNodes = new Map<string, ElkNode>();
  const root: ElkNode = {
    id: "__root__",
    layoutOptions: {
      ...ROOT_OPTIONS,
      "elk.direction": direction,
      ...(withRoutes ? { "elk.json.edgeCoords": "ROOT", "elk.edgeLabels.inline": "false" } : {}),
    },
    children: [],
  };

  // Parents come before children in graph.nodes, so each parent exists when its children arrive.
  for (const visible of graph.nodes) {
    const { id, level } = visible.node;
    const elkNode: ElkNode = visible.expanded
      ? { id, layoutOptions: EXPANDED_OPTIONS, children: [] }
      : { id, ...LEAF_SIZE[level] };
    elkNodes.set(id, elkNode);
    const parent = visible.parentId === null ? root : elkNodes.get(visible.parentId);
    (parent ?? root).children?.push(elkNode);
  }

  const edges: ElkExtendedEdge[] = graph.edges.map((edge) => ({
    id: edge.id,
    sources: [edge.source],
    targets: [edge.target],
    ...(withRoutes && edge.label !== undefined && edge.label.length > 0
      ? {
          labels: [
            {
              text: edge.label,
              width: labelWidth(edge.label),
              height: EDGE_LABEL_HEIGHT,
              layoutOptions: { "elk.edgeLabels.placement": "CENTER" },
            },
          ],
        }
      : {}),
  }));
  root.edges = edges;

  const result = await elk.layout(root);

  const boxes = new Map<string, NodeBox>();
  const routes = new Map<string, EdgeRoute>();
  const collect = (node: ElkNode) => {
    for (const child of node.children ?? []) {
      boxes.set(child.id, {
        x: child.x ?? 0,
        y: child.y ?? 0,
        width: child.width ?? 0,
        height: child.height ?? 0,
      });
      collect(child);
    }
    if (!withRoutes) return;
    for (const edge of node.edges ?? []) {
      const points = (edge.sections ?? []).flatMap((section) => [
        section.startPoint,
        ...(section.bendPoints ?? []),
        section.endPoint,
      ]);
      if (points.length < 2) continue;
      const label = edge.labels?.[0];
      routes.set(edge.id, {
        points: points.map(({ x, y }) => ({ x, y })),
        ...(label === undefined
          ? {}
          : { label: { x: label.x ?? 0, y: label.y ?? 0, width: label.width ?? 0, height: label.height ?? 0 } }),
      });
    }
  };
  collect(result);
  return { boxes, edges: routes };
}

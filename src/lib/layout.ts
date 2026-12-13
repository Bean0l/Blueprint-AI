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

/** Lay out the visible graph with nested boxes. Expanded boxes grow to fit their children. */
export async function layoutGraph(
  graph: VisibleGraph,
  direction: LayoutDirection = "RIGHT",
): Promise<Map<string, NodeBox>> {
  const elkNodes = new Map<string, ElkNode>();
  const root: ElkNode = {
    id: "__root__",
    layoutOptions: { ...ROOT_OPTIONS, "elk.direction": direction },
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
  }));
  root.edges = edges;

  const result = await elk.layout(root);

  const boxes = new Map<string, NodeBox>();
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
  };
  collect(result);
  return boxes;
}

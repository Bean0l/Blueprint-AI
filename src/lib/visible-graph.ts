import type { MapEdge, MapNode } from "@/lib/map-schema";

/** A node that is on screen right now. */
export type VisibleNode = {
  node: MapNode;
  /** The visible node this one sits inside, or null for domains. */
  parentId: string | null;
  /** True when the node is expanded and its children are showing. */
  expanded: boolean;
  /** True when the node has children it could show. */
  hasChildren: boolean;
};

/** A line between two visible nodes. */
export type VisibleEdge = {
  id: string;
  source: string;
  target: string;
  label?: string;
};

export type VisibleGraph = {
  /** Parents always come before their children. */
  nodes: VisibleNode[];
  edges: VisibleEdge[];
};

/**
 * Work out what is on screen. A node shows when every ancestor is expanded.
 * Lines whose ends are hidden move to the nearest visible ancestor, then duplicates and
 * lines that would loop back into the same box are dropped.
 */
export function getVisibleGraph(
  nodes: readonly MapNode[],
  edges: readonly MapEdge[],
  expandedIds: ReadonlySet<string>,
): VisibleGraph {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const childrenOf = new Map<string | null, MapNode[]>();
  for (const node of nodes) {
    const list = childrenOf.get(node.parentId) ?? [];
    list.push(node);
    childrenOf.set(node.parentId, list);
  }

  // Walk down from the domains so parents always come first and orphans (parent not loaded yet) stay hidden.
  const visibleNodes: VisibleNode[] = [];
  const visibleIds = new Set<string>();
  const visit = (node: MapNode) => {
    const hasChildren = (childrenOf.get(node.id)?.length ?? 0) > 0;
    const expanded = hasChildren && expandedIds.has(node.id);
    visibleNodes.push({ node, parentId: node.parentId, expanded, hasChildren });
    visibleIds.add(node.id);
    if (expanded) for (const child of childrenOf.get(node.id) ?? []) visit(child);
  };
  for (const root of childrenOf.get(null) ?? []) visit(root);

  /** Ids from the node up to its domain, the node itself first. */
  const ancestry = (id: string): string[] => {
    const chain: string[] = [];
    const seen = new Set<string>();
    let current = byId.get(id);
    while (current !== undefined && !seen.has(current.id)) {
      seen.add(current.id);
      chain.push(current.id);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
    return chain;
  };

  const nearestVisible = (id: string): string | undefined => ancestry(id).find((a) => visibleIds.has(a));

  const merged = new Map<string, VisibleEdge & { labels: string[] }>();
  for (const edge of edges) {
    const source = nearestVisible(edge.source);
    const target = nearestVisible(edge.target);
    if (source === undefined || target === undefined || source === target) continue;
    // One end inside the other: the line would point into its own box.
    if (ancestry(source).includes(target) || ancestry(target).includes(source)) continue;

    // Same two endpoints in either direction count as one line; the first one keeps its direction.
    const key = source < target ? `${source}\u0000${target}` : `${target}\u0000${source}`;
    const existing = merged.get(key);
    if (existing === undefined) {
      merged.set(key, { id: edge.id, source, target, labels: edge.label === undefined ? [] : [edge.label] });
    } else if (edge.label !== undefined && !existing.labels.includes(edge.label)) {
      existing.labels.push(edge.label);
    }
  }

  const visibleEdges = [...merged.values()].map(({ labels, ...edge }): VisibleEdge => {
    const label = joinLabels(labels);
    return label === undefined ? edge : { ...edge, label };
  });

  return { nodes: visibleNodes, edges: visibleEdges };
}

/** One label stays as is, two are joined, more than two become a count so the line stays readable. */
function joinLabels(labels: readonly string[]): string | undefined {
  if (labels.length === 0) return undefined;
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} · ${labels[1]}`;
  return `${labels.length} connections`;
}

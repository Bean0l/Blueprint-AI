import { create } from "zustand";
import type { AgentName, Color, MapEdge, MapNode, ProjectInfo, ProjectMap } from "@/lib/map-schema";

export type AgentStatus = "waiting" | "working" | "done" | "error";

export type AgentState = {
  status: AgentStatus;
  /** The line shown while the agent is working, like "Finding the main parts of your project". */
  task?: string;
};

export type MapState = {
  project: ProjectInfo | null;
  nodes: MapNode[];
  edges: MapEdge[];
  /** Ids of domains and services whose children are showing. */
  expandedIds: ReadonlySet<string>;
  selectedId: string | null;
  agents: Record<AgentName, AgentState>;
};

export type MapActions = {
  /** Show a complete map (example or saved). Collapses everything and clears the selection. */
  loadMap: (map: ProjectMap) => void;
  /** Add one agent's slice during a live build. Nodes or edges with an existing id replace the old one. */
  addNodes: (nodes: MapNode[], edges: MapEdge[]) => void;
  setProject: (project: ProjectInfo) => void;
  toggleExpand: (id: string) => void;
  expandAll: () => void;
  collapseAll: () => void;
  selectNode: (id: string | null) => void;
  setAgentStatus: (agent: AgentName, status: AgentStatus, task?: string) => void;
  /** Back to an empty map with every agent waiting. */
  reset: () => void;
};

export type MapStore = MapState & MapActions;

const AGENT_NAMES: readonly AgentName[] = ["manager", "architecture", "features", "tech"];

function initialAgents(): Record<AgentName, AgentState> {
  return Object.fromEntries(AGENT_NAMES.map((name) => [name, { status: "waiting" }])) as Record<
    AgentName,
    AgentState
  >;
}

function initialState(): MapState {
  return {
    project: null,
    nodes: [],
    edges: [],
    expandedIds: new Set(),
    selectedId: null,
    agents: initialAgents(),
  };
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()];
}

/** Ids of every node that can expand (has at least one child). */
function expandableIds(nodes: MapNode[]): Set<string> {
  return new Set(nodes.flatMap((node) => (node.parentId === null ? [] : [node.parentId])));
}

export const useMapStore = create<MapStore>()((set) => ({
  ...initialState(),

  loadMap: (map) =>
    set({
      project: map.project,
      nodes: map.nodes,
      edges: map.edges,
      expandedIds: new Set(),
      selectedId: null,
    }),

  addNodes: (nodes, edges) =>
    set((state) => ({
      nodes: mergeById(state.nodes, nodes),
      edges: mergeById(state.edges, edges),
    })),

  setProject: (project) => set({ project }),

  toggleExpand: (id) =>
    set((state) => {
      const next = new Set(state.expandedIds);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return { expandedIds: next };
    }),

  expandAll: () => set((state) => ({ expandedIds: expandableIds(state.nodes) })),

  collapseAll: () => set({ expandedIds: new Set() }),

  selectNode: (id) => set({ selectedId: id }),

  setAgentStatus: (agent, status, task) =>
    set((state) => ({ agents: { ...state.agents, [agent]: { status, task } } })),

  reset: () => set(initialState()),
}));

// ---------- Helpers for components ----------

/** The domain color a node inherits (domains carry their own). */
export function getDomainColor(nodes: MapNode[], node: MapNode): Color | undefined {
  let current: MapNode | undefined = node;
  while (current !== undefined && current.level !== "domain") {
    const parentId: string | null = current.parentId;
    current = parentId === null ? undefined : nodes.find((n) => n.id === parentId);
  }
  return current?.color;
}

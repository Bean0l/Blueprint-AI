import weatherApp from "../../public/examples/weather-app.json";
import {
  ProjectMapSchema,
  type AgentName,
  type GenerateRequest,
  type Level,
  type MapEdge,
  type MapNode,
  type ProjectMap,
  type StreamEvent,
} from "@/lib/map-schema";
import type { StreamEventHandler } from "@/lib/stream";

export type FakeStreamOptions = {
  /** The map to replay. Defaults to the weather app example. */
  map?: ProjectMap;
  /** Shortest and longest pause per agent, in milliseconds. Defaults to 1.5 to 3 seconds. */
  delayMs?: readonly [number, number];
  /** End with a retryable error while this agent is working, for testing the error state. */
  failAt?: AgentName;
};

export const FAKE_TASKS: Record<AgentName, string> = {
  manager: "Reading your plan and assigning jobs",
  architecture: "Finding the main parts of your project",
  features: "Breaking each part into services",
  tech: "Picking the tools for each service",
};

export const FAKE_ERROR_MESSAGE = "Something went wrong while building your map. Please try again.";

const LEVEL_BY_AGENT: Record<Exclude<AgentName, "manager">, Level> = {
  architecture: "domain",
  features: "service",
  tech: "tool",
};

const LEVEL_RANK: Record<Level, number> = { domain: 0, service: 1, tool: 2 };

/** Splits a map into the slices each agent would send: an edge goes with its deepest end. */
export function splitMapByAgent(map: ProjectMap): Record<AgentName, { nodes: MapNode[]; edges: MapEdge[] }> {
  const levelById = new Map(map.nodes.map((node) => [node.id, node.level]));
  const edgeLevel = (edge: MapEdge): Level => {
    const ends = [levelById.get(edge.source), levelById.get(edge.target)].map((level) => LEVEL_RANK[level ?? "tool"]);
    return (["domain", "service", "tool"] as const)[Math.max(...ends)];
  };

  const slice = (level: Level) => ({
    nodes: map.nodes.filter((node) => node.level === level),
    edges: map.edges.filter((edge) => edgeLevel(edge) === level),
  });

  return {
    manager: { nodes: [], edges: [] },
    architecture: slice(LEVEL_BY_AGENT.architecture),
    features: slice(LEVEL_BY_AGENT.features),
    tech: slice(LEVEL_BY_AGENT.tech),
  };
}

/** Waits, resolving early (with false) if the signal aborts. */
function wait(ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve(true);
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      resolve(false);
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

const AGENT_ORDER: readonly AgentName[] = ["manager", "architecture", "features", "tech"];

/**
 * Stands in for readBuildStream without a backend: replays an example map agent by agent
 * with realistic pauses. Stops quietly when the signal aborts.
 */
export async function fakeBuildStream(
  _request: GenerateRequest,
  onEvent: StreamEventHandler,
  signal?: AbortSignal,
  options: FakeStreamOptions = {},
): Promise<void> {
  const map = options.map ?? ProjectMapSchema.parse(weatherApp);
  const [minDelay, maxDelay] = options.delayMs ?? [1500, 3000];
  const slices = splitMapByAgent(map);

  const emit = (event: StreamEvent) => {
    if (!signal?.aborted) onEvent(event);
  };
  const pause = () => wait(minDelay + Math.random() * (maxDelay - minDelay), signal);

  for (const agent of AGENT_ORDER) {
    emit({ type: "agent_started", agent, task: FAKE_TASKS[agent] });
    if (!(await pause())) return;

    if (options.failAt === agent) {
      emit({ type: "error", message: FAKE_ERROR_MESSAGE, retryable: true });
      return;
    }
    emit({ type: "agent_finished", agent, ...slices[agent] });
  }

  emit({ type: "map_complete", projectId: "fake-project", map });
}

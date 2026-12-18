import { randomUUID } from "node:crypto";
import weatherApp from "../../../public/examples/weather-app.json";
import { ProjectMapSchema, type Level, type MapEdge, type NodeCreator, type ProjectMap } from "@/lib/map-schema";
import { AgentError } from "@/lib/server/agent-error";
import { AGENT_TASKS } from "@/lib/server/agent-tasks";
import type { SendEvent } from "@/lib/server/event-stream";

/*
 * Stand-in for the real agent pipeline. Streams the weather example map in the same
 * event order the real agents will use, so the live agent panel can be built against it.
 */

export interface FakePipelineOptions {
  /** Pause between steps, to feel like real agents working. */
  stepMs?: number;
  /** Fail after this agent finishes, to test the error state. */
  failAfter?: NodeCreator;
  /** Stores the map and returns its id, as the real pipeline does. */
  save?: (map: ProjectMap) => Promise<string>;
}

const CREATORS: readonly NodeCreator[] = ["architecture", "features", "tech"];
const LEVEL_RANK: Record<Level, number> = { domain: 0, service: 1, tool: 2 };
const CREATOR_BY_RANK: readonly NodeCreator[] = ["architecture", "features", "tech"];

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(signal.reason);
      },
      { once: true },
    );
  });
}

export async function runFakePipeline(send: SendEvent, signal: AbortSignal, options: FakePipelineOptions = {}) {
  const { stepMs = 1200, failAfter, save } = options;
  const map = ProjectMapSchema.parse(weatherApp);
  const levelById = new Map(map.nodes.map((node) => [node.id, node.level]));

  // An edge belongs to the agent that creates the deeper of its two ends.
  const edgeOwner = (edge: MapEdge): NodeCreator => {
    const rank = Math.max(LEVEL_RANK[levelById.get(edge.source)!], LEVEL_RANK[levelById.get(edge.target)!]);
    return CREATOR_BY_RANK[rank];
  };

  send({ type: "agent_started", agent: "manager", task: AGENT_TASKS.manager });
  await sleep(stepMs / 2, signal);
  send({ type: "agent_finished", agent: "manager", nodes: [], edges: [] });

  for (const agent of CREATORS) {
    send({ type: "agent_started", agent, task: AGENT_TASKS[agent] });
    await sleep(stepMs, signal);
    send({
      type: "agent_finished",
      agent,
      nodes: map.nodes.filter((node) => node.createdBy === agent),
      edges: map.edges.filter((edge) => edgeOwner(edge) === agent),
    });
    if (failAfter === agent) {
      throw new AgentError("Our AI is busy right now. Please try again in a minute.", true, {
        cause: `simulated failure after ${agent}`,
      });
    }
  }

  const projectId = save ? await save(map) : `demo-${randomUUID()}`;
  send({ type: "map_complete", projectId, map });
}

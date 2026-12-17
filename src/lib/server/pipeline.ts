import { randomUUID } from "node:crypto";
import { MAP_VERSION, ProjectMapSchema, type MapEdge, type MapNode, type ProjectMap } from "@/lib/map-schema";
import { AgentError } from "@/lib/server/agent-error";
import { AGENT_TASKS } from "@/lib/server/agent-tasks";
import { runArchitectureAgent } from "@/lib/server/agents/architecture";
import { runFeaturesAgent } from "@/lib/server/agents/features";
import { runTechAgent } from "@/lib/server/agents/tech";
import type { ConverseFn, TokenUsage } from "@/lib/server/bedrock";
import type { SendEvent } from "@/lib/server/event-stream";
import { formatIssues } from "@/lib/server/json-reply";

/*
 * The manager. Runs the three agents in order, because each needs the one before it,
 * streams each agent's slice of the map as it finishes, then checks the whole map.
 */

export interface PipelineInput {
  plan: string;
  title?: string;
  converse?: ConverseFn;
  /** Stores the finished map and returns its id. Without it the id is a random one that isn't stored. */
  save?: (map: ProjectMap) => Promise<string>;
}

export interface PipelineResult {
  projectId: string;
  map: ProjectMap;
  usage: Record<"architecture" | "features" | "tech", TokenUsage>;
}

export async function runPipeline(send: SendEvent, signal: AbortSignal, input: PipelineInput): Promise<PipelineResult> {
  const { plan, title, converse, save } = input;
  const started = Date.now();

  // The manager's job is simple enough to be plain code: hand each specialist its task.
  send({ type: "agent_started", agent: "manager", task: AGENT_TASKS.manager });
  send({ type: "agent_finished", agent: "manager", nodes: [], edges: [] });

  // Edge ids already used, so later agents never reuse one.
  const takenIds = new Set<string>();
  const finish = (agent: "architecture" | "features" | "tech", nodes: MapNode[], edges: MapEdge[]) => {
    edges.forEach((e) => takenIds.add(e.id));
    send({ type: "agent_finished", agent, nodes, edges });
  };

  // Stop before each paid call if the user has left the page.
  signal.throwIfAborted();
  send({ type: "agent_started", agent: "architecture", task: AGENT_TASKS.architecture });
  const architecture = await runArchitectureAgent({ plan, title, signal, converse });
  finish("architecture", architecture.nodes, architecture.edges);

  signal.throwIfAborted();
  send({ type: "agent_started", agent: "features", task: AGENT_TASKS.features });
  const features = await runFeaturesAgent({
    plan,
    project: architecture.project,
    domains: architecture.nodes,
    takenIds,
    signal,
    converse,
  });
  finish("features", features.nodes, features.edges);

  signal.throwIfAborted();
  send({ type: "agent_started", agent: "tech", task: AGENT_TASKS.tech });
  const tech = await runTechAgent({
    plan,
    domains: architecture.nodes,
    services: features.nodes,
    takenIds,
    signal,
    converse,
  });
  finish("tech", tech.nodes, tech.edges);

  // Each agent checked its own slice; this checks that the slices fit together.
  const parsed = ProjectMapSchema.safeParse({
    version: MAP_VERSION,
    project: architecture.project,
    nodes: [...architecture.nodes, ...features.nodes, ...tech.nodes],
    edges: [...architecture.edges, ...features.edges, ...tech.edges],
  });
  if (!parsed.success) {
    throw new AgentError("The AI returned a map we couldn't read. Please try again.", true, {
      cause: `assembled map failed validation:\n${formatIssues(parsed.error.issues)}`,
    });
  }

  const usage = { architecture: architecture.usage, features: features.usage, tech: tech.usage };
  const total = Object.values(usage).reduce(
    (sum, u) => ({ inputTokens: sum.inputTokens + u.inputTokens, outputTokens: sum.outputTokens + u.outputTokens }),
    { inputTokens: 0, outputTokens: 0 },
  );
  console.log(
    JSON.stringify({
      event: "generation_complete",
      nodes: parsed.data.nodes.length,
      ms: Date.now() - started,
      ...total,
      byAgent: usage,
    }),
  );

  signal.throwIfAborted();
  const projectId = save ? await saveMap(save, parsed.data) : randomUUID();
  send({ type: "map_complete", projectId, map: parsed.data });
  return { projectId, map: parsed.data, usage };
}

async function saveMap(save: (map: ProjectMap) => Promise<string>, map: ProjectMap): Promise<string> {
  try {
    return await save(map);
  } catch (error) {
    throw new AgentError("Your map was built, but we couldn't save it. Please try again.", true, {
      cause: `saving the map failed: ${error instanceof Error ? error.message : String(error)}`,
    });
  }
}

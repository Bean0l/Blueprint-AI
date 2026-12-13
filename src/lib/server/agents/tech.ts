import { z } from "zod";
import { IdSchema, MAP_LIMITS, MapNodeSchema, type MapEdge, type MapNode } from "@/lib/map-schema";
import { callAgent, type ConverseFn, type TokenUsage } from "@/lib/server/bedrock";
import {
  EdgeDraftSchema,
  NodeDraftFields,
  SHARED_RULES,
  buildEdges,
  checkChildren,
  checkEdges,
  formatPlan,
  renameTakenIds,
  labelSuggestion,
  verifiedQuote,
} from "@/lib/server/agents/shared";

/*
 * Tech agent: picks the tools (languages, frameworks, libraries, products) inside each
 * service. Uses the tools the plan names, and suggests a common choice where it names none.
 */

const { min: MIN_TOOLS, max: MAX_TOOLS } = MAP_LIMITS.toolsPerService;

const ToolDraftSchema = MapNodeSchema.pick({
  id: true,
  label: true,
  summary: true,
  explanation: true,
  sourceQuote: true,
}).extend({ serviceId: IdSchema, ...NodeDraftFields });

const TechDraftSchema = z.object({
  tools: z.array(ToolDraftSchema).min(1),
  edges: z.array(EdgeDraftSchema),
});

/** Builds the reply schema for one map, so it can check the tools against its services. */
export function techReplySchema(serviceIds: readonly string[], existingIds: ReadonlySet<string>) {
  return TechDraftSchema.transform((draft) => {
    const fixed = renameTakenIds(draft.tools, draft.edges, existingIds, "tool");
    // Tool edges are optional, so drop any that don't join two of the new tools instead of retrying.
    const toolIds = new Set(fixed.children.map((t) => t.id));
    const edges = fixed.edges.filter((e) => toolIds.has(e.source) && toolIds.has(e.target));
    return { tools: fixed.children, edges };
  }).superRefine((draft, ctx) => {
    const ids = checkChildren(
      draft.tools.map((t) => ({ id: t.id, parentId: t.serviceId })),
      {
        listKey: "tools",
        parentKey: "serviceId",
        childKind: "tool",
        parentKind: "service",
        parentIds: serviceIds,
        existingIds,
        limits: MAP_LIMITS.toolsPerService,
      },
      ctx,
    );
    checkEdges(draft.edges, ids, "tool", ctx);
  });
}

export const TECH_SYSTEM_PROMPT = `You are the tech agent in Blueprint AI, an app that turns a software project plan into an interactive map for beginners.

Other agents already split the project into domains and filled each domain with services. Your job: list the tools each service uses.

A tool is one concrete technology: a language, framework, library, database, cloud product or outside API, such as React, Node.js, PostgreSQL, OpenWeatherMap or bcrypt.
Every service needs ${MIN_TOOLS} to ${MAX_TOOLS} tools. Use the service ids exactly as given.
Use the tools the plan names. Then think about what each service needs to actually work. When the plan describes a job but names no tool for it (a chart needs a charting library, caching needs a cache, passwords need hashing), add one common, beginner-friendly tool for that job and set "suggested": true.
Do not pad: only add a tool when the service clearly needs it.

Ids: every tool gets a new id that is not a domain or service id. If the same tool is used by two services, give each its own node with a different id, like "react-search" and "react-forecast".
The tool explanation says what the tool is in plain words and what job it does in this service.

Edges between tools are optional. Only add one when two tools pass data directly, like a weather API client saving results into a cache. Most maps need few or none.

${SHARED_RULES}

Reply in this shape:
{
  "tools": [
    {
      "id": "react-search",
      "serviceId": "city-search",
      "label": "React",
      "summary": "A library for building the search box out of reusable pieces.",
      "explanation": "React is a popular JavaScript library for building user interfaces. Here it draws the search box and updates it as the user types.",
      "sourceQuote": "The frontend is built with React",
      "suggested": false
    }
  ],
  "edges": [
    { "source": "openweathermap", "target": "memory-cache", "label": "Fresh data is saved" }
  ]
}`;

export interface TechInput {
  plan: string;
  /** Domain nodes from the architecture agent. */
  domains: readonly MapNode[];
  /** Service nodes from the features agent. */
  services: readonly MapNode[];
  /** Node and edge ids already in the map, so new edge ids don't clash. */
  takenIds?: ReadonlySet<string>;
  signal?: AbortSignal;
  converse?: ConverseFn;
}

export interface TechResult {
  nodes: MapNode[];
  edges: MapEdge[];
  usage: TokenUsage;
}

function describeServices(domains: readonly MapNode[], services: readonly MapNode[]): string {
  return domains
    .map((domain) => {
      const lines = services
        .filter((s) => s.parentId === domain.id)
        .map((s) => `  - ${s.id}: ${s.label}. ${s.summary}`);
      return [`${domain.label} (domain "${domain.id}"):`, ...lines].join("\n");
    })
    .join("\n");
}

export async function runTechAgent(input: TechInput): Promise<TechResult> {
  const { plan, domains, services, takenIds, signal, converse } = input;
  const existingIds = new Set([...domains, ...services].map((n) => n.id));

  const userContent = `Services by domain (use these service ids):
${describeServices(domains, services)}

${formatPlan(plan)}`;

  const { data, usage } = await callAgent({
    name: "tech",
    systemPrompt: TECH_SYSTEM_PROMPT,
    userContent,
    schema: techReplySchema(
      services.map((s) => s.id),
      existingIds,
    ),
    maxTokens: 10_000,
    signal,
    converse,
  });

  const nodes: MapNode[] = data.tools.map((tool) => ({
    id: tool.id,
    label: tool.label,
    level: "tool",
    parentId: tool.serviceId,
    summary: tool.summary,
    explanation: labelSuggestion(tool.explanation, tool.suggested),
    sourceQuote: verifiedQuote(tool.sourceQuote, plan),
    createdBy: "tech",
  }));

  return { nodes, edges: buildEdges(data.edges, takenIds), usage };
}

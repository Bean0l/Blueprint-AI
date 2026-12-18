import { z } from "zod";
import {
  ColorSchema,
  MAP_LIMITS,
  MapNodeSchema,
  ProjectInfoSchema,
  type MapEdge,
  type MapNode,
  type ProjectInfo,
} from "@/lib/map-schema";
import { callAgent, type ConverseFn, type TokenUsage } from "@/lib/server/bedrock";
import {
  EdgeDraftSchema,
  NotAPlanSchema,
  NodeDraftFields,
  SHARED_RULES,
  buildEdges,
  checkEdges,
  formatPlan,
  labelSuggestion,
  notAPlanError,
  verifiedQuote,
} from "@/lib/server/agents/shared";

/*
 * Architecture agent: reads the plan and finds the project's main parts (domains)
 * and how they connect. The model returns only what it must decide; code fills in
 * the fixed fields (level, parentId, createdBy) and the edge ids.
 */

const { min: MIN_DOMAINS, max: MAX_DOMAINS } = MAP_LIMITS.domains;

const DomainDraftSchema = MapNodeSchema.pick({
  id: true,
  label: true,
  summary: true,
  explanation: true,
  sourceQuote: true,
}).extend({ color: ColorSchema, ...NodeDraftFields });

const ArchitectureDraftSchema = z
  .object({
    kind: z.literal("map"),
    project: ProjectInfoSchema.extend({ name: z.string().min(1).max(60), summary: z.string().min(1).max(300) }),
    domains: z.array(DomainDraftSchema).min(MIN_DOMAINS).max(MAX_DOMAINS),
    edges: z.array(EdgeDraftSchema),
  })
  .superRefine((draft, ctx) => {
    const ids = new Set<string>();
    const colors = new Set<string>();
    draft.domains.forEach((domain, i) => {
      if (ids.has(domain.id)) {
        ctx.addIssue({ code: "custom", path: ["domains", i, "id"], message: `Duplicate domain id "${domain.id}".` });
      }
      if (colors.has(domain.color)) {
        ctx.addIssue({
          code: "custom",
          path: ["domains", i, "color"],
          message: `Color "${domain.color}" is already used. Give every domain a different color.`,
        });
      }
      ids.add(domain.id);
      colors.add(domain.color);
    });

    checkEdges(draft.edges, ids, "domain", ctx);
  });

export const ArchitectureReplySchema = z.discriminatedUnion("kind", [ArchitectureDraftSchema, NotAPlanSchema]);
export type ArchitectureReply = z.infer<typeof ArchitectureReplySchema>;

export const ARCHITECTURE_SYSTEM_PROMPT = `You are the architecture agent in Blueprint AI, an app that turns a software project plan into an interactive map for beginners.

Your job: read the plan and find the project's ${MIN_DOMAINS} to ${MAX_DOMAINS} main parts, called domains, and how they connect.
Other agents will later fill each domain with services and tools, so stay at the big-picture level.

Good domains are broad areas such as Frontend, Backend, Database, Accounts and Sign-in, Payments, AI, Outside Services (third-party APIs), Hosting.
Pick the ones this plan needs and name them in plain words. Do not make a domain for a single tool (say "Database", not "PostgreSQL").
If the plan names fewer than ${MIN_DOMAINS} parts, add the most obvious missing ones as suggestions.

Colors: give every domain a different color from: ${ColorSchema.options.join(", ")}.
Prefer: frontend blue, backend green, database orange, accounts and sign-in purple, outside services teal, AI pink, payments yellow, hosting red.

Edges: connect domains that talk to each other. Point each edge from the part that starts the request to the part that answers (Frontend -> Backend).
The label says in a few words what flows along the line, like "Asks for weather". Every domain should have at least one edge.
Draw at most one edge between the same two parts in the same direction. If several things flow, sum them up in one label.

Also write a project name (use the given title if there is one) and a one or two sentence summary of the whole project.

If the text is not a plan for software (for example a recipe, a story or random text), reply exactly {"kind":"not_a_plan"}.

${SHARED_RULES}

Reply in this shape:
{
  "kind": "map",
  "project": { "name": "WeatherNow", "summary": "A web app where people search for a city to see its weather." },
  "domains": [
    {
      "id": "frontend",
      "label": "Frontend",
      "color": "blue",
      "summary": "Everything the user sees and clicks in the browser.",
      "explanation": "The frontend is the part of the app that runs in the user's browser. It shows the search box and the weather, and asks the backend for data.",
      "sourceQuote": "The frontend is built with React",
      "suggested": false
    }
  ],
  "edges": [
    { "source": "frontend", "target": "backend", "label": "Asks for weather" }
  ]
}`;

export interface ArchitectureInput {
  plan: string;
  title?: string;
  signal?: AbortSignal;
  converse?: ConverseFn;
}

export interface ArchitectureResult {
  project: ProjectInfo;
  nodes: MapNode[];
  edges: MapEdge[];
  usage: TokenUsage;
}

export async function runArchitectureAgent(input: ArchitectureInput): Promise<ArchitectureResult> {
  const { plan, title, signal, converse } = input;
  const titleLine = title ? `Project title chosen by the user: ${title}\n\n` : "";

  const { data, usage } = await callAgent({
    name: "architecture",
    systemPrompt: ARCHITECTURE_SYSTEM_PROMPT,
    userContent: `${titleLine}${formatPlan(plan)}`,
    schema: ArchitectureReplySchema,
    maxTokens: 4096,
    signal,
    converse,
  });

  if (data.kind === "not_a_plan") throw notAPlanError();

  const nodes: MapNode[] = data.domains.map((domain) => ({
    id: domain.id,
    label: domain.label,
    level: "domain",
    parentId: null,
    color: domain.color,
    summary: domain.summary,
    explanation: labelSuggestion(domain.explanation, domain.suggested),
    sourceQuote: verifiedQuote(domain.sourceQuote, plan),
    createdBy: "architecture",
  }));

  return {
    project: { name: title ?? data.project.name, summary: data.project.summary },
    nodes,
    edges: buildEdges(data.edges),
    usage,
  };
}

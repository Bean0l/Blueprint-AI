import { z } from "zod";
import { IdSchema, MAP_LIMITS, MapNodeSchema, type MapEdge, type MapNode, type ProjectInfo } from "@/lib/map-schema";
import { callAgent, type ConverseFn, type TokenUsage } from "@/lib/server/bedrock";
import {
  EdgeDraftSchema,
  SHARED_RULES,
  buildEdges,
  checkEdges,
  formatPlan,
  verifiedQuote,
} from "@/lib/server/agents/shared";

/*
 * Features agent: fills each domain with the services (features and building blocks)
 * the plan describes, and connects the services that work together.
 */

const { min: MIN_SERVICES, max: MAX_SERVICES } = MAP_LIMITS.servicesPerDomain;

const ServiceDraftSchema = MapNodeSchema.pick({
  id: true,
  label: true,
  summary: true,
  explanation: true,
  sourceQuote: true,
}).extend({ domainId: IdSchema });

const FeaturesDraftSchema = z.object({
  services: z.array(ServiceDraftSchema).min(1),
  edges: z.array(EdgeDraftSchema),
});
export type FeaturesDraft = z.infer<typeof FeaturesDraftSchema>;

/** Builds the reply schema for one map, so it can check the services against its domains. */
export function featuresReplySchema(domainIds: readonly string[]) {
  const domains = new Set(domainIds);
  return FeaturesDraftSchema.superRefine((draft, ctx) => {
    const ids = new Set<string>();
    const perDomain = new Map<string, number>();

    draft.services.forEach((service, i) => {
      if (domains.has(service.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["services", i, "id"],
          message: `"${service.id}" is already a domain id. Give the service its own id.`,
        });
      } else if (ids.has(service.id)) {
        ctx.addIssue({ code: "custom", path: ["services", i, "id"], message: `Duplicate service id "${service.id}".` });
      }
      ids.add(service.id);

      if (!domains.has(service.domainId)) {
        ctx.addIssue({
          code: "custom",
          path: ["services", i, "domainId"],
          message: `"${service.domainId}" is not a domain id. Use one of: ${domainIds.join(", ")}.`,
        });
      }
      perDomain.set(service.domainId, (perDomain.get(service.domainId) ?? 0) + 1);
    });

    for (const domainId of domainIds) {
      const count = perDomain.get(domainId) ?? 0;
      if (count < MIN_SERVICES || count > MAX_SERVICES) {
        ctx.addIssue({
          code: "custom",
          path: ["services"],
          message: `Domain "${domainId}" needs ${MIN_SERVICES} to ${MAX_SERVICES} services, found ${count}.`,
        });
      }
    }

    checkEdges(draft.edges, ids, "service", ctx);
  });
}

export const FEATURES_SYSTEM_PROMPT = `You are the features agent in Blueprint AI, an app that turns a software project plan into an interactive map for beginners.

Another agent already split the project into domains (its main parts). Your job: fill each domain with its services, and connect the services that work together.

A service is one feature or building block inside a domain, described by what it does, such as "City Search", "Forecast View", "Weather API" or "Favorites Table".
Do not make a service for a single tool or library (say "Weather API", not "Express"). Another agent adds the tools later.
Every domain needs ${MIN_SERVICES} to ${MAX_SERVICES} services. Use the domain ids exactly as given. Service ids must be new: never reuse a domain id.

Edges: connect services that send data or requests to each other, across domains too (a search box sends the city name to the weather API).
Point each edge from the service that starts the request to the one that answers. The label says in a few words what flows, like "Sends the city name".
Draw at most one edge between the same two parts in the same direction. If several things flow, sum them up in one label.

${SHARED_RULES}

Reply in this shape:
{
  "services": [
    {
      "id": "city-search",
      "domainId": "frontend",
      "label": "City Search",
      "summary": "A search box where the user types a city name.",
      "explanation": "This is the first thing users see. They type a city name, and the app sends it to the backend, the server side of the app, to look up the weather.",
      "sourceQuote": "people search for any city"
    }
  ],
  "edges": [
    { "source": "city-search", "target": "weather-api", "label": "Sends the city name" }
  ]
}`;

export interface FeaturesInput {
  plan: string;
  project: ProjectInfo;
  /** Domain nodes from the architecture agent. */
  domains: readonly MapNode[];
  /** Node and edge ids already in the map, so new edge ids don't clash. */
  takenIds?: ReadonlySet<string>;
  signal?: AbortSignal;
  converse?: ConverseFn;
}

export interface FeaturesResult {
  nodes: MapNode[];
  edges: MapEdge[];
  usage: TokenUsage;
}

function describeDomains(domains: readonly MapNode[]): string {
  return domains.map((d) => `- ${d.id}: ${d.label}. ${d.summary}`).join("\n");
}

export async function runFeaturesAgent(input: FeaturesInput): Promise<FeaturesResult> {
  const { plan, project, domains, takenIds, signal, converse } = input;

  const userContent = `Project: ${project.name}. ${project.summary}

Domains (use these ids):
${describeDomains(domains)}

${formatPlan(plan)}`;

  const { data, usage } = await callAgent({
    name: "features",
    systemPrompt: FEATURES_SYSTEM_PROMPT,
    userContent,
    schema: featuresReplySchema(domains.map((d) => d.id)),
    maxTokens: 8192,
    signal,
    converse,
  });

  const nodes: MapNode[] = data.services.map((service) => ({
    id: service.id,
    label: service.label,
    level: "service",
    parentId: service.domainId,
    summary: service.summary,
    explanation: service.explanation,
    sourceQuote: verifiedQuote(service.sourceQuote, plan),
    createdBy: "features",
  }));

  return { nodes, edges: buildEdges(data.edges, takenIds), usage };
}

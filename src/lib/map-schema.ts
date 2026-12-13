import { z } from "zod";

/*
 * The map contract between the agents (backend) and the map (frontend).
 * Every map and stream event is validated against these schemas before it is saved or shown.
 * Change this file only when frontend and backend both agree.
 */

export const MAP_VERSION = "1.0";

export const PLAN_MIN_LENGTH = 50;
export const PLAN_MAX_LENGTH = 15_000;

export const MAP_LIMITS = {
  domains: { min: 3, max: 7 },
  servicesPerDomain: { min: 1, max: 6 },
  toolsPerService: { min: 1, max: 4 },
} as const;

// ---------- Building blocks ----------

export const LevelSchema = z.enum(["domain", "service", "tool"]);
export type Level = z.infer<typeof LevelSchema>;

export const ColorSchema = z.enum(["blue", "green", "purple", "orange", "pink", "teal", "yellow", "red"]);
export type Color = z.infer<typeof ColorSchema>;

/** Every agent that shows up in the live agent panel. */
export const AgentNameSchema = z.enum(["manager", "architecture", "features", "tech"]);
export type AgentName = z.infer<typeof AgentNameSchema>;

/** Agents that create nodes (the manager only assigns work). */
export const NodeCreatorSchema = z.enum(["architecture", "features", "tech"]);
export type NodeCreator = z.infer<typeof NodeCreatorSchema>;

export const IdSchema = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Ids must be lowercase-kebab-case, like city-search.");

// ---------- Nodes and edges ----------

export const MapNodeSchema = z.object({
  id: IdSchema,
  label: z.string().min(1).max(40),
  level: LevelSchema,
  parentId: IdSchema.nullable(),
  color: ColorSchema.optional(),
  summary: z.string().min(1).max(120),
  explanation: z.string().min(1).max(600),
  sourceQuote: z.string().min(1).max(200).optional(),
  createdBy: NodeCreatorSchema,
});
export type MapNode = z.infer<typeof MapNodeSchema>;

export const MapEdgeSchema = z
  .object({
    id: IdSchema,
    source: IdSchema,
    target: IdSchema,
    label: z.string().min(1).max(40).optional(),
  })
  .refine((edge) => edge.source !== edge.target, {
    message: "An edge cannot connect a node to itself.",
    path: ["target"],
  });
export type MapEdge = z.infer<typeof MapEdgeSchema>;

// ---------- The full map ----------

export const ProjectInfoSchema = z.object({
  name: z.string().min(1),
  summary: z.string().min(1),
});
export type ProjectInfo = z.infer<typeof ProjectInfoSchema>;

const PARENT_LEVEL: Record<Level, Level | null> = {
  domain: null,
  service: "domain",
  tool: "service",
};

function countBy(items: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item, (counts.get(item) ?? 0) + 1);
  return counts;
}

export const ProjectMapSchema = z
  .object({
    version: z.literal(MAP_VERSION),
    project: ProjectInfoSchema,
    nodes: z.array(MapNodeSchema),
    edges: z.array(MapEdgeSchema),
  })
  .superRefine((map, ctx) => {
    const nodesById = new Map<string, MapNode>();

    map.nodes.forEach((node, i) => {
      if (nodesById.has(node.id)) {
        ctx.addIssue({ code: "custom", path: ["nodes", i, "id"], message: `Duplicate node id "${node.id}".` });
      }
      nodesById.set(node.id, node);
    });

    map.nodes.forEach((node, i) => {
      const path = ["nodes", i];
      const expectedParentLevel = PARENT_LEVEL[node.level];

      if (node.level === "domain") {
        if (node.parentId !== null) {
          ctx.addIssue({ code: "custom", path: [...path, "parentId"], message: `Domain "${node.id}" must have parentId null.` });
        }
        if (node.color === undefined) {
          ctx.addIssue({ code: "custom", path: [...path, "color"], message: `Domain "${node.id}" needs a color.` });
        }
        return;
      }

      if (node.color !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "color"],
          message: `Only domains have a color; "${node.id}" inherits its domain's color.`,
        });
      }

      const parent = node.parentId === null ? undefined : nodesById.get(node.parentId);
      if (parent === undefined) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "parentId"],
          message: `The ${node.level} "${node.id}" needs a parentId that points to an existing ${expectedParentLevel}.`,
        });
      } else if (parent.level !== expectedParentLevel) {
        ctx.addIssue({
          code: "custom",
          path: [...path, "parentId"],
          message: `The parent of ${node.level} "${node.id}" must be a ${expectedParentLevel}, not a ${parent.level}.`,
        });
      }
    });

    const edgeIds = new Set<string>();
    map.edges.forEach((edge, i) => {
      if (edgeIds.has(edge.id)) {
        ctx.addIssue({ code: "custom", path: ["edges", i, "id"], message: `Duplicate edge id "${edge.id}".` });
      }
      edgeIds.add(edge.id);
      for (const end of ["source", "target"] as const) {
        if (!nodesById.has(edge[end])) {
          ctx.addIssue({
            code: "custom",
            path: ["edges", i, end],
            message: `Edge "${edge.id}" points to missing node "${edge[end]}".`,
          });
        }
      }
    });

    // Size limits keep maps readable.
    const domains = map.nodes.filter((n) => n.level === "domain");
    const { domains: domainLimit, servicesPerDomain, toolsPerService } = MAP_LIMITS;
    if (domains.length < domainLimit.min || domains.length > domainLimit.max) {
      ctx.addIssue({
        code: "custom",
        path: ["nodes"],
        message: `A map needs ${domainLimit.min} to ${domainLimit.max} domains, found ${domains.length}.`,
      });
    }

    const childCounts = countBy(map.nodes.flatMap((n) => (n.parentId === null ? [] : [n.parentId])));
    for (const node of map.nodes) {
      if (node.level === "tool") continue;
      const limit = node.level === "domain" ? servicesPerDomain : toolsPerService;
      const childLevel = node.level === "domain" ? "services" : "tools";
      const count = childCounts.get(node.id) ?? 0;
      if (count < limit.min || count > limit.max) {
        ctx.addIssue({
          code: "custom",
          path: ["nodes"],
          message: `The ${node.level} "${node.id}" needs ${limit.min} to ${limit.max} ${childLevel}, found ${count}.`,
        });
      }
    }
  });
export type ProjectMap = z.infer<typeof ProjectMapSchema>;

// ---------- Live stream events (POST /api/generate) ----------

export const AgentStartedEventSchema = z.object({
  type: z.literal("agent_started"),
  agent: AgentNameSchema,
  task: z.string().min(1),
});

/** One agent's slice of the map. Edges may point to nodes sent by earlier agents. */
export const AgentFinishedEventSchema = z.object({
  type: z.literal("agent_finished"),
  agent: AgentNameSchema,
  nodes: z.array(MapNodeSchema),
  edges: z.array(MapEdgeSchema),
});

export const MapCompleteEventSchema = z.object({
  type: z.literal("map_complete"),
  projectId: z.string().min(1),
  map: ProjectMapSchema,
});

export const ErrorEventSchema = z.object({
  type: z.literal("error"),
  message: z.string().min(1),
  retryable: z.boolean(),
});

export const StreamEventSchema = z.discriminatedUnion("type", [
  AgentStartedEventSchema,
  AgentFinishedEventSchema,
  MapCompleteEventSchema,
  ErrorEventSchema,
]);
export type StreamEvent = z.infer<typeof StreamEventSchema>;

// ---------- Requests and responses ----------

export const GenerateRequestSchema = z.object({
  plan: z
    .string()
    .trim()
    .min(PLAN_MIN_LENGTH, `Your plan needs at least ${PLAN_MIN_LENGTH} characters.`)
    .max(PLAN_MAX_LENGTH, `Your plan can be at most ${PLAN_MAX_LENGTH.toLocaleString("en-US")} characters.`),
  title: z.string().trim().min(1).optional(),
});
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;

/** Error body for every non-stream endpoint. The message is safe to show as-is. */
export const ApiErrorSchema = z.object({
  error: z.string().min(1),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.iso.datetime(),
  nodeCount: z.number().int().nonnegative(),
});
export type ProjectSummary = z.infer<typeof ProjectSummarySchema>;

export const ProjectListSchema = z.array(ProjectSummarySchema);
export type ProjectList = z.infer<typeof ProjectListSchema>;

export const ProjectSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.iso.datetime(),
  plan: z.string(),
  map: ProjectMapSchema,
});
export type Project = z.infer<typeof ProjectSchema>;

export const UsageSchema = z.object({
  used: z.number().int().nonnegative(),
  limit: z.number().int().nonnegative(),
  resetsAt: z.iso.datetime(),
});
export type Usage = z.infer<typeof UsageSchema>;

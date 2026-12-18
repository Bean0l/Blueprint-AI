import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapEdgeSchema, MapNodeSchema, ProjectMapSchema, type MapNode } from "@/lib/map-schema";
import { runFeaturesAgent } from "@/lib/server/agents/features";
import weatherApp from "../public/examples/weather-app.json";
import { fakeConverse, retryFeedback, stubBedrockEnv } from "./helpers/fake-bedrock";

const example = ProjectMapSchema.parse(weatherApp);
const domains: MapNode[] = example.nodes.filter((n) => n.level === "domain");
const PLAN = "WeatherNow is a web app where people search for any city to see the weather. Users can sign up with email.";

function service(id: string, domainId: string, extra: Record<string, unknown> = {}) {
  return {
    id,
    domainId,
    label: id,
    summary: `The ${id} service.`,
    explanation: `The ${id} service does one job for the ${domainId} part of the app.`,
    suggested: false,
    ...extra,
  };
}

// One service per domain from the example: frontend, backend, database, auth.
const goodDraft = {
  services: [
    service("city-search", "frontend", { sourceQuote: "people search for any city" }),
    service("weather-api", "backend", { sourceQuote: "something the plan never said" }),
    service("users-table", "database"),
    service("sign-in", "auth"),
  ],
  edges: [
    { source: "city-search", target: "weather-api", label: "Sends the city name" },
    { source: "sign-in", target: "users-table", label: "Checks accounts" },
  ],
};

const base = { plan: PLAN, project: example.project, domains };

beforeEach(stubBedrockEnv);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("features agent", () => {
  it("turns a good reply into service nodes inside their domains", async () => {
    const result = await runFeaturesAgent({ ...base, converse: fakeConverse(goodDraft) });

    expect(result.nodes).toHaveLength(4);
    for (const node of result.nodes) {
      expect(MapNodeSchema.parse(node)).toMatchObject({ level: "service", createdBy: "features" });
      expect(node.color).toBeUndefined();
    }
    expect(result.nodes.find((n) => n.id === "city-search")?.parentId).toBe("frontend");
    for (const edge of result.edges) MapEdgeSchema.parse(edge);
  });

  it("keeps real quotes and drops made-up ones", async () => {
    const result = await runFeaturesAgent({ ...base, converse: fakeConverse(goodDraft) });
    expect(result.nodes.find((n) => n.id === "city-search")?.sourceQuote).toBe("people search for any city");
    expect(result.nodes.find((n) => n.id === "weather-api")?.sourceQuote).toBeUndefined();
  });

  it("tells the model the domain ids and wraps the plan", async () => {
    const converse = fakeConverse(goodDraft);
    await runFeaturesAgent({ ...base, converse });
    const text = converse.mock.calls[0][0].messages?.[0].content?.[0].text ?? "";
    for (const domain of domains) expect(text).toContain(`- ${domain.id}:`);
    expect(text).toContain("<plan>");
  });

  it("retries when a domain is empty, a parent is wrong or a service reuses a domain id", async () => {
    const bad = {
      services: [
        service("city-search", "frontend"),
        service("weather-api", "server"), // not a domain
      ],
      edges: [{ source: "city-search", target: "nowhere" }],
    };
    const converse = fakeConverse(bad, goodDraft);
    await runFeaturesAgent({ ...base, converse });

    expect(converse).toHaveBeenCalledTimes(2);
    const feedback = retryFeedback(converse);
    expect(feedback).toContain('"server" is not a domain id');
    expect(feedback).toContain('The domain "auth" needs 1 to 6 services, found 0');
    expect(feedback).toContain('"nowhere" is not one of your service ids');
  });

  it("retries when a domain has too many services", async () => {
    const crowded = {
      services: [
        ...goodDraft.services,
        ...["a", "b", "c", "d", "e", "f"].map((x) => service(`extra-${x}`, "frontend")),
      ],
      edges: [],
    };
    const converse = fakeConverse(crowded, goodDraft);
    await runFeaturesAgent({ ...base, converse });
    expect(retryFeedback(converse)).toContain('The domain "frontend" needs 1 to 6 services, found 7');
  });

  it("renames a service that reuses a domain id, without retrying", async () => {
    const draft = structuredClone(goodDraft);
    draft.services[2] = service("database", "database");
    draft.edges[1] = { source: "sign-in", target: "database", label: "Checks accounts" };
    const converse = fakeConverse(draft);
    const result = await runFeaturesAgent({ ...base, converse });
    expect(converse).toHaveBeenCalledTimes(1);
    expect(result.nodes.find((n) => n.id === "database-service")?.parentId).toBe("database");
    expect(result.edges[1]).toMatchObject({ source: "sign-in", target: "database-service" });
  });

  it("merges repeated edges instead of retrying", async () => {
    const repeated = {
      ...goodDraft,
      edges: [...goodDraft.edges, { source: "city-search", target: "weather-api", label: "Asks again" }],
    };
    const converse = fakeConverse(repeated);
    const result = await runFeaturesAgent({ ...base, converse });
    expect(converse).toHaveBeenCalledTimes(1);
    expect(result.edges).toHaveLength(2);
    expect(result.edges[0].label).toBe("Sends the city name");
  });

  it("avoids edge ids that are already in the map", async () => {
    const result = await runFeaturesAgent({
      ...base,
      takenIds: new Set(["city-search-to-weather-api"]),
      converse: fakeConverse(goodDraft),
    });
    expect(result.edges[0].id).toBe("city-search-to-weather-api-2");
  });

  it("produces a map that passes the full schema together with the domains", async () => {
    const result = await runFeaturesAgent({ ...base, converse: fakeConverse(goodDraft) });
    // Give every service one tool so the size limits are met, as the tech agent will.
    const tools: MapNode[] = result.nodes.map((s) => ({
      id: `${s.id}-tool`,
      label: "Tool",
      level: "tool",
      parentId: s.id,
      summary: "A tool.",
      explanation: "A tool.",
      createdBy: "tech",
    }));
    const map = { version: "1.0", project: example.project, nodes: [...domains, ...result.nodes, ...tools], edges: result.edges };
    const parsed = ProjectMapSchema.safeParse(map);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });
});

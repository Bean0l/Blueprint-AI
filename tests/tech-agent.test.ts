import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapNodeSchema, ProjectMapSchema, type MapNode } from "@/lib/map-schema";
import { runTechAgent } from "@/lib/server/agents/tech";
import weatherApp from "../public/examples/weather-app.json";
import { fakeConverse, retryFeedback, stubBedrockEnv } from "./helpers/fake-bedrock";

const example = ProjectMapSchema.parse(weatherApp);
const domains = example.nodes.filter((n) => n.level === "domain");
const services = example.nodes.filter((n) => n.level === "service");
const exampleTools = example.nodes.filter((n) => n.level === "tool");
const PLAN = "WeatherNow is a web app. The frontend is built with React. Favorites and user accounts are stored in PostgreSQL.";

// The example's own tools, written the way the model would reply.
const goodDraft = {
  tools: exampleTools.map((t) => ({
    id: t.id,
    serviceId: t.parentId,
    label: t.label,
    summary: t.summary,
    explanation: t.explanation,
    sourceQuote: t.sourceQuote,
    suggested: t.id === "password-hashing",
  })),
  edges: [{ source: "openweathermap", target: "memory-cache", label: "Fresh data is saved" }],
};

const base = { plan: PLAN, domains, services };

beforeEach(stubBedrockEnv);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("tech agent", () => {
  it("turns a good reply into tool nodes that complete a valid map", async () => {
    const result = await runTechAgent({ ...base, converse: fakeConverse(goodDraft) });

    expect(result.nodes).toHaveLength(exampleTools.length);
    for (const node of result.nodes) {
      expect(MapNodeSchema.parse(node)).toMatchObject({ level: "tool", createdBy: "tech" });
    }

    const nonToolEdges = example.edges.filter((e) => !result.edges.some((r) => r.id === e.id));
    const map = {
      version: "1.0",
      project: example.project,
      nodes: [...domains, ...services, ...result.nodes],
      edges: [...nonToolEdges, ...result.edges],
    };
    const parsed = ProjectMapSchema.safeParse(map);
    expect(parsed.success ? [] : parsed.error.issues).toEqual([]);
  });

  it("labels suggested tools, without doubling a label the model already wrote", async () => {
    const draft = structuredClone(goodDraft);
    const cache = draft.tools.find((t) => t.id === "memory-cache");
    if (!cache) throw new Error("fixture changed");
    cache.suggested = true;
    cache.explanation = `Suggestion: ${cache.explanation}`;

    const result = await runTechAgent({ ...base, converse: fakeConverse(draft) });
    const byId = Object.fromEntries(result.nodes.map((n) => [n.id, n.explanation]));
    expect(byId["password-hashing"]).toMatch(/^Suggestion: /);
    expect(byId["memory-cache"]).toMatch(/^Suggestion: (?!Suggestion)/);
    expect(byId["react-search"]).not.toMatch(/^Suggestion/);
  });

  it("retries when a suggested flag is missing", async () => {
    const draft = structuredClone(goodDraft) as { tools: Record<string, unknown>[]; edges: unknown[] };
    delete draft.tools[0].suggested;
    const converse = fakeConverse(draft, goodDraft);
    await runTechAgent({ ...base, converse });
    expect(retryFeedback(converse)).toContain("tools.0.suggested");
  });

  it("lists services under their domains in the request", async () => {
    const converse = fakeConverse(goodDraft);
    await runTechAgent({ ...base, converse });
    const text = converse.mock.calls[0][0].messages?.[0].content?.[0].text ?? "";
    expect(text).toContain('Frontend (domain "frontend"):');
    expect(text).toContain("  - city-search:");
    expect(text).toContain("<plan>");
  });

  it("drops quotes that aren't in the plan", async () => {
    const result = await runTechAgent({ ...base, converse: fakeConverse(goodDraft) });
    const react = result.nodes.find((n: MapNode) => n.id === "react-search");
    expect(react?.sourceQuote).toBe("The frontend is built with React");
    const node = result.nodes.find((n: MapNode) => n.id === "openweathermap");
    expect(node?.sourceQuote).toBeUndefined();
  });

  it("renames a tool that reuses a service id and keeps its edges, without retrying", async () => {
    const draft = structuredClone(goodDraft);
    const weather = draft.tools.find((t) => t.id === "openweathermap");
    if (!weather) throw new Error("fixture changed");
    weather.id = "weather-api"; // a service id
    draft.edges = [{ source: "weather-api", target: "memory-cache", label: "Fresh data is saved" }];

    const converse = fakeConverse(draft);
    const result = await runTechAgent({ ...base, converse });

    expect(converse).toHaveBeenCalledTimes(1);
    expect(result.nodes.some((n) => n.id === "weather-api-tool")).toBe(true);
    expect(result.edges).toMatchObject([{ source: "weather-api-tool", target: "memory-cache" }]);
  });

  it("drops tool edges that don't join two tools, without retrying", async () => {
    const draft = { ...goodDraft, edges: [{ source: "react-search", target: "weather-api" }, ...goodDraft.edges] };
    const converse = fakeConverse(draft);
    const result = await runTechAgent({ ...base, converse });
    expect(converse).toHaveBeenCalledTimes(1);
    expect(result.edges.map((e) => e.id)).toEqual(["openweathermap-to-memory-cache"]);
  });

  it("retries when a service has no tools", async () => {
    const bad = { ...goodDraft, tools: goodDraft.tools.filter((t) => t.serviceId !== "sessions") };
    const converse = fakeConverse(bad, goodDraft);
    await runTechAgent({ ...base, converse });
    expect(retryFeedback(converse)).toContain('The service "sessions" needs 1 to 4 tools, found 0');
  });

  it("asks for a larger output budget than the earlier agents", async () => {
    const converse = fakeConverse(goodDraft);
    await runTechAgent({ ...base, converse });
    expect(converse.mock.calls[0][0].inferenceConfig?.maxTokens).toBe(10_000);
  });
});

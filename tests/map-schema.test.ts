import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { GenerateRequestSchema, ProjectMapSchema, StreamEventSchema, type ProjectMap } from "@/lib/map-schema";

function weatherMap(): ProjectMap {
  const raw = readFileSync(join(process.cwd(), "public", "examples", "weather-app.json"), "utf8");
  return ProjectMapSchema.parse(JSON.parse(raw));
}

function messages(map: unknown): string[] {
  const result = ProjectMapSchema.safeParse(map);
  return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("ProjectMapSchema", () => {
  it("accepts the weather example", () => {
    expect(messages(weatherMap())).toEqual([]);
  });

  it("rejects a service whose parent is a tool", () => {
    const map = weatherMap();
    const service = map.nodes.find((n) => n.id === "city-search");
    if (service) service.parentId = "react-weather";
    expect(messages(map).join(" ")).toContain("must be a domain, not a tool");
  });

  it("rejects an edge to a missing node", () => {
    const map = weatherMap();
    map.edges.push({ id: "broken", source: "frontend", target: "nowhere" });
    expect(messages(map).join(" ")).toContain('missing node "nowhere"');
  });

  it("rejects duplicate node ids", () => {
    const map = weatherMap();
    map.nodes.push({ ...map.nodes[0] });
    expect(messages(map).join(" ")).toContain('Duplicate node id "frontend"');
  });

  it("requires a color on domains and none on services", () => {
    const map = weatherMap();
    delete map.nodes[0].color;
    const service = map.nodes.find((n) => n.level === "service");
    if (service) service.color = "red";
    const text = messages(map).join(" ");
    expect(text).toContain("needs a color");
    expect(text).toContain("Only domains have a color");
  });

  it("enforces the domain count", () => {
    const map = weatherMap();
    const keep = new Set(["frontend", "backend"]);
    map.nodes = map.nodes.filter((n) => n.level !== "domain" || keep.has(n.id));
    expect(messages(map).join(" ")).toContain("needs 3 to 7 domains, found 2");
  });

  it("rejects ids that are not kebab-case", () => {
    const map = weatherMap();
    map.edges[0].id = "Frontend_To_Backend";
    expect(messages(map).length).toBeGreaterThan(0);
  });
});

describe("StreamEventSchema", () => {
  it("parses each event type", () => {
    const events = [
      { type: "agent_started", agent: "architecture", task: "Finding the main parts of your project" },
      { type: "agent_finished", agent: "architecture", nodes: [], edges: [] },
      { type: "map_complete", projectId: "abc123", map: weatherMap() },
      { type: "error", message: "Something went wrong. Please try again.", retryable: true },
    ];
    for (const event of events) expect(StreamEventSchema.safeParse(event).success).toBe(true);
  });

  it("rejects an unknown agent", () => {
    expect(StreamEventSchema.safeParse({ type: "agent_started", agent: "guide", task: "x" }).success).toBe(false);
  });
});

describe("GenerateRequestSchema", () => {
  it("rejects a plan that is too short, with a friendly message", () => {
    const result = GenerateRequestSchema.safeParse({ plan: "too short" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe("Your plan needs at least 50 characters.");
  });

  it("accepts a plan in range", () => {
    expect(GenerateRequestSchema.safeParse({ plan: "a".repeat(60) }).success).toBe(true);
  });
});

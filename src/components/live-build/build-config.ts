import { AgentNameSchema, type AgentName } from "@/lib/map-schema";

/**
 * Whether to replay the fake stream instead of calling /api/generate.
 * Fake unless the variable is exactly "false", so the page works before the backend is ready.
 */
export function shouldUseFakeStream(value: string | undefined): boolean {
  return value?.trim().toLowerCase() !== "false";
}

/** Reads `?fail=<agent>` from a query string, used to try the error state with the fake stream. */
export function parseFailAt(search: string): AgentName | undefined {
  const parsed = AgentNameSchema.safeParse(new URLSearchParams(search).get("fail"));
  return parsed.success ? parsed.data : undefined;
}

/** The project info shown while a build runs, before the agents send the real one. */
export function buildingProjectInfo(title: string | undefined): { name: string; summary: string } | null {
  const name = title?.trim();
  return name ? { name, summary: "Your AI team is building this map." } : null;
}

import { ProjectMapSchema, type Project, type ProjectMap, type ProjectSummary } from "@/lib/map-schema";
import { serviceClient, type BackendClient, type BackendConfig } from "@/lib/server/backend";

/*
 * Saved maps. Reads and deletes run as the signed-in user, so row level security only ever
 * returns their own rows. Saving runs as the server, after the map has passed ProjectMapSchema.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class StorageError extends Error {
  constructor(action: string, detail: unknown) {
    super(`${action} failed: ${JSON.stringify(detail)}`);
    this.name = "StorageError";
  }
}

export interface NewProject {
  ownerId: string;
  name: string;
  plan: string;
  map: ProjectMap;
}

/** Saves a map and returns its id. */
export async function saveProject(config: BackendConfig, project: NewProject): Promise<string> {
  const map = ProjectMapSchema.parse(project.map);
  const { data, error } = await serviceClient(config)
    .from("projects")
    .insert({
      owner_id: project.ownerId,
      name: project.name.slice(0, 200),
      plan: project.plan,
      map,
      node_count: map.nodes.length,
    })
    .select("id")
    .single();
  if (error || !data) throw new StorageError("save project", error);
  return String((data as { id: string }).id);
}

interface SummaryRow {
  id: string;
  name: string;
  created_at: string;
  node_count: number;
}

export async function listProjects(client: BackendClient): Promise<ProjectSummary[]> {
  const { data, error } = await client
    .from("projects")
    .select("id, name, created_at, node_count")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new StorageError("list projects", error);
  return (data as SummaryRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
    nodeCount: row.node_count,
  }));
}

interface ProjectRow {
  id: string;
  name: string;
  created_at: string;
  plan: string;
  map: unknown;
}

/** One project, or null if it doesn't exist or isn't the user's. */
export async function getProject(client: BackendClient, id: string): Promise<Project | null> {
  if (!UUID.test(id)) return null;
  const { data, error } = await client
    .from("projects")
    .select("id, name, created_at, plan, map")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new StorageError("get project", error);
  if (!data) return null;

  const row = data as ProjectRow;
  const map = ProjectMapSchema.safeParse(row.map);
  if (!map.success) throw new StorageError("read saved map", map.error.issues.slice(0, 3));
  return { id: row.id, name: row.name, createdAt: new Date(row.created_at).toISOString(), plan: row.plan, map: map.data };
}

/** Deletes one project. Returns false if it doesn't exist or isn't the user's. */
export async function deleteProject(client: BackendClient, id: string): Promise<boolean> {
  if (!UUID.test(id)) return false;
  const { data, error } = await client.from("projects").delete().eq("id", id).select("id");
  if (error) throw new StorageError("delete project", error);
  return (data as unknown[]).length > 0;
}

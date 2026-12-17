import { requireUser, storageFailed } from "@/lib/server/api";
import { userClient } from "@/lib/server/backend";
import { listProjects } from "@/lib/server/projects";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  try {
    const projects = await listProjects(userClient(auth.config, auth.user.accessToken));
    return Response.json(projects, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return storageFailed("list projects", error);
  }
}

import { jsonError, requireUser, storageFailed } from "@/lib/server/api";
import { userClient } from "@/lib/server/backend";
import { deleteProject, getProject } from "@/lib/server/projects";

export const dynamic = "force-dynamic";

const NOT_FOUND = "We couldn't find that map. It may have been deleted.";

interface Context {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, { params }: Context): Promise<Response> {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  try {
    const project = await getProject(userClient(auth.config, auth.user.accessToken), id);
    if (!project) return jsonError(NOT_FOUND, 404);
    return Response.json(project, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return storageFailed("get project", error);
  }
}

export async function DELETE(request: Request, { params }: Context): Promise<Response> {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  const { id } = await params;
  try {
    const deleted = await deleteProject(userClient(auth.config, auth.user.accessToken), id);
    if (!deleted) return jsonError(NOT_FOUND, 404);
    return new Response(null, { status: 204 });
  } catch (error) {
    return storageFailed("delete project", error);
  }
}

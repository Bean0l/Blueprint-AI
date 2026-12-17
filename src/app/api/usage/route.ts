import { requireUser, storageFailed } from "@/lib/server/api";
import { userClient } from "@/lib/server/backend";
import { getUsage } from "@/lib/server/daily-limit";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  const auth = await requireUser(request);
  if (auth instanceof Response) return auth;
  try {
    const usage = await getUsage(userClient(auth.config, auth.user.accessToken));
    return Response.json(usage, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return storageFailed("read usage", error);
  }
}

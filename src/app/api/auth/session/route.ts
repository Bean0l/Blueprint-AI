import type { SessionResponse } from "@/lib/auth-schema";
import { backendConfig } from "@/lib/server/backend";
import { getSignedInUser } from "@/lib/server/session";

export const dynamic = "force-dynamic";

/** Who is signed in. Always 200: `{ user: null }` when signed out or sign-in isn't set up. */
export async function GET(request: Request): Promise<Response> {
  const config = backendConfig();
  let body: SessionResponse = { user: null };
  if (config) {
    try {
      const user = await getSignedInUser(config, request);
      if (user) body = { user: { id: user.id, email: user.email, name: user.name } };
    } catch (error) {
      console.error("session check failed", error);
    }
  }
  return Response.json(body, { headers: { "Cache-Control": "no-store" } });
}

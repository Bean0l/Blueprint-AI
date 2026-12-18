import { backendConfig } from "@/lib/server/backend";
import { sessionCookieNames, signOutOnBackend } from "@/lib/server/session";

export async function POST(request: Request): Promise<Response> {
  const config = backendConfig();
  if (config) await signOutOnBackend(config, request);

  const response = new Response(null, { status: 204 });
  for (const name of sessionCookieNames(request)) {
    const secure = name.startsWith("__") ? "; Secure" : "";
    response.headers.append("Set-Cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
  }
  return response;
}

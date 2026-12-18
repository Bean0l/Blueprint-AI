import { backendConfig, type BackendConfig } from "@/lib/server/backend";
import { getSignedInUser, type SignedInUser } from "@/lib/server/session";

/** Every non-stream error uses the contract's `{ error }` shape, with a message safe to show. */
export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });
}

export const NOT_SET_UP = "Saving maps isn't set up yet. Please try again later.";
export const SIGN_IN_NEEDED = "Please sign in to continue.";
export const STORAGE_FAILED = "We couldn't reach your saved maps right now. Please try again.";

export type Authorized = { config: BackendConfig; user: SignedInUser };

/** The backend settings and the signed-in user, or the error response to return. */
export async function requireUser(request: Request): Promise<Authorized | Response> {
  const config = backendConfig();
  if (!config) return jsonError(NOT_SET_UP, 503);
  try {
    const user = await getSignedInUser(config, request);
    return user ? { config, user } : jsonError(SIGN_IN_NEEDED, 401);
  } catch (error) {
    console.error("session check failed", error);
    return jsonError(STORAGE_FAILED, 503);
  }
}

/** Logs the detail and returns a friendly 500. */
export function storageFailed(action: string, error: unknown): Response {
  console.error(`${action} failed`, error);
  return jsonError(STORAGE_FAILED, 500);
}

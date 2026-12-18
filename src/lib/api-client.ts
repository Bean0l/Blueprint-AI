import type { z } from "zod";
import {
  SessionResponseSchema,
  type AuthUser,
  type SessionResponse,
  type SignInRequest,
  type SignUpRequest,
} from "@/lib/auth-schema";
import { ApiErrorSchema, ProjectListSchema, ProjectSchema, type Project, type ProjectList } from "@/lib/map-schema";

/*
 * Browser calls to our own API routes. Every call resolves to a result and never throws,
 * and every message is safe to show. The session cookie is sent automatically.
 */

export const API_MESSAGES = {
  network: "We couldn't reach the server. Check your connection and try again.",
  server: "Something went wrong on our side. Please try again in a moment.",
} as const;

/** `status` is 0 when the server couldn't be reached. */
export type ApiFailure = { ok: false; status: number; message: string };
export type ApiResult<T> = { ok: true; data: T } | ApiFailure;

async function send(path: string, init?: RequestInit): Promise<ApiResult<Response>> {
  let response: Response;
  try {
    response = await fetch(path, { cache: "no-store", ...init });
  } catch {
    return { ok: false, status: 0, message: API_MESSAGES.network };
  }
  if (response.ok) return { ok: true, data: response };

  const body = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return { ok: false, status: response.status, message: body.success ? body.data.error : API_MESSAGES.server };
}

async function sendForJson<T extends z.ZodType>(path: string, schema: T, init?: RequestInit): Promise<ApiResult<z.infer<T>>> {
  const result = await send(path, init);
  if (!result.ok) return result;
  const parsed = schema.safeParse(await result.data.json().catch(() => null));
  if (!parsed.success) return { ok: false, status: result.data.status, message: API_MESSAGES.server };
  return { ok: true, data: parsed.data };
}

function post(body: unknown): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

// ---------- Sign-in ----------

/** The signed-in user, or null when signed out or when the check fails. */
export async function fetchSessionUser(): Promise<AuthUser | null> {
  const result = await sendForJson("/api/auth/session", SessionResponseSchema);
  return result.ok ? result.data.user : null;
}

export function signIn(request: SignInRequest): Promise<ApiResult<SessionResponse>> {
  return sendForJson("/api/auth/sign-in", SessionResponseSchema, post(request));
}

export function signUp(request: SignUpRequest): Promise<ApiResult<SessionResponse>> {
  return sendForJson("/api/auth/sign-up", SessionResponseSchema, post(request));
}

export async function signOut(): Promise<ApiResult<null>> {
  const result = await send("/api/auth/sign-out", { method: "POST" });
  return result.ok ? { ok: true, data: null } : result;
}

// ---------- Saved maps ----------

export function fetchProjects(): Promise<ApiResult<ProjectList>> {
  return sendForJson("/api/projects", ProjectListSchema);
}

export function fetchProject(id: string): Promise<ApiResult<Project>> {
  return sendForJson(`/api/projects/${encodeURIComponent(id)}`, ProjectSchema);
}

export async function deleteProject(id: string): Promise<ApiResult<null>> {
  const result = await send(`/api/projects/${encodeURIComponent(id)}`, { method: "DELETE" });
  return result.ok ? { ok: true, data: null } : result;
}

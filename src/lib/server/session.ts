import { createServerAuth } from "@aws-amplifygen3/auth-js/server";
import type { BackendConfig } from "@/lib/server/backend";

/*
 * Sign-in runs through our own /api/auth routes. They call the backend's auth service and put
 * its session cookie on our own site as an HTTP-only cookie, so the browser never holds a token
 * that page scripts can read, and every API route can see who is signed in.
 */

export interface SignedInUser {
  id: string;
  email?: string;
  name?: string;
  /** Short-lived JWT for calling the database as this user. */
  accessToken: string;
}

/** The user making this request, or null if signed out. */
export async function getSignedInUser(config: BackendConfig, request: Request): Promise<SignedInUser | null> {
  const auth = createServerAuth({
    baseUrl: `${config.url}/auth`,
    publishableKey: config.publishableKey,
    cookies: request,
  });
  const { data, error } = await auth.getSession();
  const session = data.session;
  if (error || !session) return null;
  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    accessToken: session.access_token,
  };
}

export interface SessionCookie {
  name: string;
  value: string;
  options: { httpOnly: true; secure: boolean; sameSite: "lax"; path: "/"; maxAge?: number };
}

export type AuthResult =
  | { ok: true; cookie: SessionCookie; user: { id: string; email?: string; name?: string } }
  | { ok: false; status: number; code: string };

type AuthPath = "sign-in/email" | "sign-up/email";

/** Calls the backend's sign-in or sign-up and returns the session cookie to set on our response. */
export async function authenticate(config: BackendConfig, path: AuthPath, body: Record<string, string>): Promise<AuthResult> {
  let answer: Response;
  try {
    answer = await fetch(`${config.url}/auth/${path}`, {
      method: "POST",
      headers: {
        apikey: config.publishableKey,
        "content-type": "application/json",
        origin: new URL(config.url).origin,
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, code: "UNREACHABLE" };
  }

  const json: unknown = await answer.json().catch(() => ({}));
  if (!answer.ok) {
    const code = readString(json, "code") ?? String(answer.status);
    return { ok: false, status: answer.status, code };
  }

  const cookie = sessionCookieFrom(answer.headers);
  if (!cookie) return { ok: false, status: 500, code: "NO_SESSION_COOKIE" };

  const user = isRecord(json) && isRecord(json.user) ? json.user : {};
  return {
    ok: true,
    cookie,
    user: { id: readString(user, "id") ?? "", email: readString(user, "email"), name: readString(user, "name") },
  };
}

/** Ends the session on the backend. Failures are ignored: our cookie is cleared either way. */
export async function signOutOnBackend(config: BackendConfig, request: Request): Promise<void> {
  try {
    await fetch(`${config.url}/auth/sign-out`, {
      method: "POST",
      headers: {
        apikey: config.publishableKey,
        "content-type": "application/json",
        origin: new URL(config.url).origin,
        cookie: request.headers.get("cookie") ?? "",
      },
      body: "{}",
      cache: "no-store",
    });
  } catch {
    // Nothing to do: the cookie is removed on our side.
  }
}

/** Names of the backend's session cookie, locally and deployed. */
export function sessionCookieNames(request: Request): string[] {
  const header = request.headers.get("cookie") ?? "";
  return header
    .split(";")
    .map((part) => part.slice(0, part.indexOf("=")).trim())
    .filter((name) => name.endsWith("amplifygen3.session_token"));
}

/**
 * Picks the session cookie out of the backend's answer. A deployed backend first clears stale
 * variants (empty value), so take the one with a value. Its value is percent-encoded, and
 * Next.js encodes cookie values again, so decode it first.
 */
function sessionCookieFrom(headers: Headers): SessionCookie | null {
  for (const line of headers.getSetCookie()) {
    const [pair, ...attributes] = line.split(";");
    const name = pair.slice(0, pair.indexOf("=")).trim();
    const value = pair.slice(pair.indexOf("=") + 1);
    if (!name.endsWith("amplifygen3.session_token") || !value) continue;
    const maxAge = attributes
      .find((a) => a.trim().toLowerCase().startsWith("max-age="))
      ?.split("=")[1];
    return {
      name,
      value: decodeURIComponent(value),
      options: { httpOnly: true, secure: name.startsWith("__"), sameSite: "lax", path: "/", maxAge: Number(maxAge) || undefined },
    };
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown, key: string): string | undefined {
  if (!isRecord(value)) return undefined;
  const field = value[key];
  return typeof field === "string" && field ? field : undefined;
}

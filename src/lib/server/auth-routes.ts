import { NextResponse } from "next/server";
import type { z } from "zod";
import { jsonError, NOT_SET_UP } from "@/lib/server/api";
import { backendConfig } from "@/lib/server/backend";
import { authenticate, type AuthResult } from "@/lib/server/session";

/*
 * Shared body of POST /api/auth/sign-in and /api/auth/sign-up: check the request, call the
 * backend, then set its session cookie on our response or return a friendly error.
 */

const FRIENDLY: Record<string, { message: string; status: number }> = {
  INVALID_EMAIL_OR_PASSWORD: { message: "That email and password don't match. Please try again.", status: 401 },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: {
    message: "An account with this email already exists. Try signing in instead.",
    status: 409,
  },
  USER_ALREADY_EXISTS: { message: "An account with this email already exists. Try signing in instead.", status: 409 },
  PASSWORD_TOO_SHORT: { message: "Your password needs at least 8 characters.", status: 400 },
  PASSWORD_TOO_LONG: { message: "Your password is too long.", status: 400 },
  INVALID_EMAIL: { message: "Please enter a valid email address.", status: 400 },
};

const TOO_MANY = { message: "Too many tries. Please wait a minute and try again.", status: 429 };
const UNAVAILABLE = { message: "Sign-in isn't working right now. Please try again in a moment.", status: 503 };

export async function handleAuth<T extends z.ZodType>(
  request: Request,
  schema: T,
  call: (body: z.infer<T>) => { path: "sign-in/email" | "sign-up/email"; body: Record<string, string> },
  successStatus: number,
): Promise<Response> {
  const config = backendConfig();
  if (!config) return jsonError(NOT_SET_UP, 503);

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return jsonError("We couldn't read your request. Please try again.", 400);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Please check your details and try again.", 400);
  }

  const { path, body } = call(parsed.data);
  const result: AuthResult = await authenticate(config, path, body);
  if (!result.ok) {
    const friendly = result.status === 429 ? TOO_MANY : (FRIENDLY[result.code] ?? UNAVAILABLE);
    if (friendly === UNAVAILABLE) console.error("auth failed", path, result.status, result.code);
    return jsonError(friendly.message, friendly.status);
  }

  const response = NextResponse.json({ user: result.user }, { status: successStatus });
  response.cookies.set(result.cookie.name, result.cookie.value, result.cookie.options);
  response.headers.set("Cache-Control", "no-store");
  return response;
}

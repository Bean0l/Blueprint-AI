import { SignInRequestSchema } from "@/lib/auth-schema";
import { handleAuth } from "@/lib/server/auth-routes";

export async function POST(request: Request): Promise<Response> {
  return handleAuth(
    request,
    SignInRequestSchema,
    ({ email, password }) => ({ path: "sign-in/email", body: { email, password } }),
    200,
  );
}

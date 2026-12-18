import { SignUpRequestSchema } from "@/lib/auth-schema";
import { handleAuth } from "@/lib/server/auth-routes";

export async function POST(request: Request): Promise<Response> {
  return handleAuth(
    request,
    SignUpRequestSchema,
    // The sign-in service needs a display name; default to the part of the email before the @.
    ({ email, password, name }) => ({
      path: "sign-up/email",
      body: { email, password, name: name ?? email.slice(0, email.indexOf("@")) },
    }),
    201,
  );
}

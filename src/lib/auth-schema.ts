import { z } from "zod";

/*
 * Requests and responses for the /api/auth endpoints. Shared by the sign-in pages and the server.
 */

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

export const SignUpRequestSchema = z.object({
  email: z.email("Please enter a valid email address.").max(254),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, `Your password needs at least ${PASSWORD_MIN_LENGTH} characters.`)
    .max(PASSWORD_MAX_LENGTH, `Your password can be at most ${PASSWORD_MAX_LENGTH} characters.`),
  name: z.string().trim().min(1).max(80).optional(),
});
export type SignUpRequest = z.infer<typeof SignUpRequestSchema>;

export const SignInRequestSchema = z.object({
  email: z.email("Please enter a valid email address.").max(254),
  password: z.string().min(1, "Please enter your password.").max(PASSWORD_MAX_LENGTH),
});
export type SignInRequest = z.infer<typeof SignInRequestSchema>;

export const AuthUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().optional(),
  name: z.string().optional(),
});
export type AuthUser = z.infer<typeof AuthUserSchema>;

/** Body of GET /api/auth/session, and of a successful sign-in or sign-up. */
export const SessionResponseSchema = z.object({
  user: AuthUserSchema.nullable(),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

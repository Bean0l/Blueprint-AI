"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, signUp, type ApiResult } from "@/lib/api-client";
import { PASSWORD_MIN_LENGTH, SignInRequestSchema, SignUpRequestSchema, type SessionResponse } from "@/lib/auth-schema";
import { safeNextPath } from "@/lib/next-path";
import { useSessionStore } from "@/store/session-store";

type Mode = "sign-in" | "sign-up";

const COPY = {
  "sign-in": {
    title: "Sign in",
    description: "Sign in to make maps and open the ones you saved.",
    submit: "Sign in",
    busy: "Signing in...",
    otherText: "New here?",
    otherLink: "Create an account",
    otherPath: "/sign-up",
  },
  "sign-up": {
    title: "Create an account",
    description: "Sign up to turn your plans into maps and save them.",
    submit: "Create account",
    busy: "Creating your account...",
    otherText: "Already have an account?",
    otherLink: "Sign in",
    otherPath: "/sign-in",
  },
} as const;

const CHECK_DETAILS = "Please check your details and try again.";

export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get("next"));
  const setUser = useSessionStore((s) => s.setUser);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const copy = COPY[mode];
  const isSignUp = mode === "sign-up";

  async function send(form: FormData): Promise<ApiResult<SessionResponse> | string> {
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (isSignUp) {
      const name = String(form.get("name") ?? "").trim() || undefined;
      const parsed = SignUpRequestSchema.safeParse({ email, password, name });
      return parsed.success ? signUp(parsed.data) : (parsed.error.issues[0]?.message ?? CHECK_DETAILS);
    }
    const parsed = SignInRequestSchema.safeParse({ email, password });
    return parsed.success ? signIn(parsed.data) : (parsed.error.issues[0]?.message ?? CHECK_DETAILS);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    const result = await send(new FormData(event.currentTarget));
    if (typeof result === "string" || !result.ok) {
      setError(typeof result === "string" ? result : result.message);
      setBusy(false);
      return;
    }
    setUser(result.data.user);
    router.replace(next);
  }

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 px-4 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">{copy.title}</h1>
        <p className="text-muted-foreground">{copy.description}</p>
      </header>

      {/* method="post" keeps the password out of the address bar if the page's script hasn't loaded yet. */}
      <form method="post" onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4" noValidate>
        {isSignUp && (
          <div className="flex flex-col gap-2">
            <Label htmlFor={`${id}-name`}>
              Name <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Input id={`${id}-name`} name="name" autoComplete="name" maxLength={80} className="h-10" />
          </div>
        )}
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-email`}>Email</Label>
          <Input id={`${id}-email`} name="email" type="email" autoComplete="email" required className="h-10" />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-password`}>Password</Label>
          <Input
            id={`${id}-password`}
            name="password"
            type="password"
            autoComplete={isSignUp ? "new-password" : "current-password"}
            aria-describedby={isSignUp ? `${id}-rule` : undefined}
            required
            className="h-10"
          />
          {isSignUp && (
            <p id={`${id}-rule`} className="text-sm text-muted-foreground">
              At least {PASSWORD_MIN_LENGTH} characters.
            </p>
          )}
        </div>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {error}
        </p>
        <Button type="submit" size="lg" disabled={busy} className="h-11 text-base">
          {busy ? copy.busy : copy.submit}
        </Button>
      </form>

      <p className="text-sm text-muted-foreground">
        {copy.otherText}{" "}
        <Link
          href={`${copy.otherPath}?next=${encodeURIComponent(next)}`}
          className="text-foreground underline underline-offset-4"
        >
          {copy.otherLink}
        </Link>
      </p>
    </main>
  );
}

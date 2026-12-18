"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { signOut } from "@/lib/api-client";
import { useMapStore } from "@/store/map-store";
import { usePlanDraftStore } from "@/store/plan-draft-store";
import { useSessionStore } from "@/store/session-store";

const LINK = "rounded-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/** Height is 3.5rem. Full-height pages subtract it. */
export function SiteHeader() {
  const router = useRouter();
  const user = useSessionStore((s) => s.user);
  const refresh = useSessionStore((s) => s.refresh);
  const setUser = useSessionStore((s) => s.setUser);
  const [signingOut, setSigningOut] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function handleSignOut() {
    setSigningOut(true);
    const result = await signOut();
    setSigningOut(false);
    setFailed(!result.ok);
    if (!result.ok) return;
    setUser(null);
    usePlanDraftStore.getState().clear();
    router.push("/");
    useMapStore.getState().reset();
  }

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border px-4 text-sm sm:px-6">
      <Link href="/" className="shrink-0 font-semibold tracking-tight">
        Blueprint AI
      </Link>
      <nav aria-label="Main" className="flex min-w-0 items-center gap-4">
        <Link href="/new" className={LINK}>
          New map
        </Link>
        {user && (
          <>
            <Link href="/projects" className={LINK}>
              Projects
            </Link>
            <span className="hidden max-w-48 truncate text-muted-foreground md:inline">{user.email ?? user.name}</span>
            <Button variant="outline" size="sm" onClick={() => void handleSignOut()} disabled={signingOut}>
              {failed ? "Try sign out again" : "Sign out"}
            </Button>
          </>
        )}
        {user === null && (
          <Link href="/sign-in" className={LINK}>
            Sign in
          </Link>
        )}
      </nav>
    </header>
  );
}

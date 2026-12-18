"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { deleteProject, fetchProjects } from "@/lib/api-client";
import type { ProjectSummary } from "@/lib/map-schema";
import { signInPath } from "@/lib/next-path";
import { useSessionStore } from "@/store/session-store";

type State =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; projects: ProjectSummary[] };

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium" });

export function ProjectList() {
  const router = useRouter();
  const setUser = useSessionStore((s) => s.setUser);
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const goToSignIn = useCallback(() => {
    setUser(null);
    router.replace(signInPath("/projects"));
  }, [router, setUser]);

  useEffect(() => {
    let cancelled = false;
    void fetchProjects().then((result) => {
      if (cancelled) return;
      if (result.ok) setState({ status: "ready", projects: result.data });
      else if (result.status === 401) goToSignIn();
      else setState({ status: "error", message: result.message });
    });
    return () => {
      cancelled = true;
    };
  }, [attempt, goToSignIn]);

  if (state.status === "loading") {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <p className="sr-only">Loading your maps...</p>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-18 animate-pulse rounded-xl bg-muted motion-reduce:animate-none" />
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div role="alert" className="flex flex-col items-start gap-4">
        <p className="text-muted-foreground">{state.message}</p>
        <Button
          variant="outline"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </Button>
      </div>
    );
  }

  if (state.projects.length === 0) {
    return (
      <div className="flex flex-col items-start gap-4">
        <p className="text-muted-foreground">You don&apos;t have any maps yet.</p>
        <Link href="/new" className={buttonVariants({ size: "lg" })}>
          Map your first plan
        </Link>
      </div>
    );
  }

  return (
    <ul className="flex flex-col gap-3">
      {state.projects.map((project) => (
        <ProjectRow
          key={project.id}
          project={project}
          onSignedOut={goToSignIn}
          onDeleted={() =>
            setState((now) =>
              now.status === "ready" ? { ...now, projects: now.projects.filter((p) => p.id !== project.id) } : now,
            )
          }
        />
      ))}
    </ul>
  );
}

type ProjectRowProps = {
  project: ProjectSummary;
  onDeleted: () => void;
  onSignedOut: () => void;
};

function ProjectRow({ project, onDeleted, onSignedOut }: ProjectRowProps) {
  const [step, setStep] = useState<"idle" | "confirm" | "deleting">("idle");
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    setStep("deleting");
    setError(null);
    const result = await deleteProject(project.id);
    // Already gone counts as deleted.
    if (result.ok || result.status === 404) return onDeleted();
    if (result.status === 401) return onSignedOut();
    setError(result.message);
    setStep("idle");
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 flex-col gap-1">
        <Link href={`/map/${encodeURIComponent(project.id)}`} className="truncate font-medium underline-offset-4 hover:underline">
          {project.name}
        </Link>
        <p className="text-sm text-muted-foreground">
          {dateFormat.format(new Date(project.createdAt))}, {project.nodeCount} {project.nodeCount === 1 ? "piece" : "pieces"}
        </p>
        <p role="alert" className="text-sm text-destructive empty:hidden">
          {error}
        </p>
      </div>
      {step === "idle" ? (
        <Button variant="ghost" onClick={() => setStep("confirm")} aria-label={`Delete ${project.name}`} className="self-start sm:self-auto">
          Delete
        </Button>
      ) : (
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-sm text-muted-foreground">Delete this map?</span>
          <Button variant="destructive" onClick={() => void handleDelete()} disabled={step === "deleting"}>
            {step === "deleting" ? "Deleting..." : "Delete"}
          </Button>
          <Button variant="outline" autoFocus onClick={() => setStep("idle")} disabled={step === "deleting"}>
            Keep
          </Button>
        </div>
      )}
    </li>
  );
}

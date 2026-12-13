"use client";

import { CircleAlert, CircleCheck, CircleDashed, LoaderCircle } from "lucide-react";
import { cn } from "cn";
import type { AgentState } from "@/store/map-store";

export type AgentRowProps = {
  name: string;
  /** What this agent does, shown while it waits. */
  role: string;
  state: AgentState;
};

const STATUS_TEXT: Record<AgentState["status"], string> = {
  waiting: "Waiting",
  working: "Working",
  done: "Done",
  error: "Stopped",
};

function StatusIcon({ status }: { status: AgentState["status"] }) {
  const base = "size-5 shrink-0";
  switch (status) {
    case "waiting":
      return <CircleDashed aria-hidden className={cn(base, "text-muted-foreground")} />;
    case "working":
      return <LoaderCircle aria-hidden className={cn(base, "text-sky-400 motion-safe:animate-spin")} />;
    case "done":
      return <CircleCheck aria-hidden className={cn(base, "text-emerald-400")} />;
    case "error":
      return <CircleAlert aria-hidden className={cn(base, "text-red-400")} />;
  }
}

export function AgentRow({ name, role, state }: AgentRowProps) {
  const { status, task } = state;
  const detail = status === "working" && task ? task : role;

  return (
    <li
      data-status={status}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3 py-2.5 transition-colors duration-300",
        status === "waiting" && "border-transparent opacity-50",
        status === "working" && "border-sky-400/40 bg-sky-400/5",
        status === "done" && "border-transparent",
        status === "error" && "border-red-400/40 bg-red-400/5",
      )}
    >
      <StatusIcon status={status} />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm font-medium">{name}</span>
          <span className="text-xs text-muted-foreground">{STATUS_TEXT[status]}</span>
        </div>
        <p
          className={cn(
            "mt-0.5 text-xs leading-snug text-muted-foreground",
            status === "working" && "text-foreground/80 motion-safe:animate-pulse",
          )}
        >
          {detail}
        </p>
      </div>
    </li>
  );
}

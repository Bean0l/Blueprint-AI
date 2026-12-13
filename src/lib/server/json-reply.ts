import type { z } from "zod";

export type ExtractResult = { ok: true; value: unknown } | { ok: false; problem: string };

/** Pulls a JSON object out of a model reply, allowing for code fences or a sentence around it. */
export function extractJson(reply: string): ExtractResult {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(reply);
  let candidate = fenced ? fenced[1].trim() : reply.trim();

  if (!candidate.startsWith("{")) {
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start === -1 || end <= start) return { ok: false, problem: "no JSON object found" };
    candidate = candidate.slice(start, end + 1);
  }

  try {
    return { ok: true, value: JSON.parse(candidate) };
  } catch (error) {
    return { ok: false, problem: error instanceof Error ? error.message : "could not parse JSON" };
  }
}

const MAX_ISSUES = 20;

/** Turns Zod issues into short lines the model can act on. */
export function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  const lines = issues.slice(0, MAX_ISSUES).map((issue) => {
    const path = issue.path.length > 0 ? issue.path.map(String).join(".") : "(root)";
    return `- ${path}: ${issue.message}`;
  });
  if (issues.length > MAX_ISSUES) lines.push(`- ...and ${issues.length - MAX_ISSUES} more`);
  return lines.join("\n");
}

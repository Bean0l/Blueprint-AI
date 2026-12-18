import type { AgentName } from "@/lib/map-schema";

/** The task line each agent shows in the live agent panel. */
export const AGENT_TASKS: Record<AgentName, string> = {
  manager: "Reading your plan and assigning jobs",
  architecture: "Finding the main parts of your project",
  features: "Breaking each part into the services it needs",
  tech: "Matching each service with its tools",
};

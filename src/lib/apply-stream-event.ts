import type { AgentName, StreamEvent } from "@/lib/map-schema";
import { useMapStore } from "@/store/map-store";

/** What the caller needs to know after an event is applied. */
export type StreamOutcome =
  | { kind: "progress" }
  | { kind: "complete"; projectId: string }
  | { kind: "error"; message: string; retryable: boolean };

/**
 * Applies one build stream event to the map store.
 * Used by both the real stream and the fake stream.
 */
export function applyStreamEvent(event: StreamEvent): StreamOutcome {
  const store = useMapStore.getState();

  switch (event.type) {
    case "agent_started":
      store.setAgentStatus(event.agent, "working", event.task);
      return { kind: "progress" };

    case "agent_finished":
      store.addNodes(event.nodes, event.edges);
      store.setAgentStatus(event.agent, "done");
      return { kind: "progress" };

    case "map_complete":
      // The nodes are already in the store from each agent; only the project info is new.
      store.setProject(event.map.project);
      return { kind: "complete", projectId: event.projectId };

    case "error": {
      const working = (Object.keys(store.agents) as AgentName[]).filter(
        (agent) => store.agents[agent].status === "working",
      );
      for (const agent of working) store.setAgentStatus(agent, "error");
      return { kind: "error", message: event.message, retryable: event.retryable };
    }
  }
}

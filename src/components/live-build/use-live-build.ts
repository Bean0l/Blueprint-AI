"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { AgentPanelError } from "@/components/agent-panel/AgentPanel";
import { applyStreamEvent } from "@/lib/apply-stream-event";
import { fakeBuildStream } from "@/lib/fake-stream";
import type { GenerateRequest } from "@/lib/map-schema";
import { readBuildStream, type BuildStreamReader } from "@/lib/stream";
import { useMapStore } from "@/store/map-store";
import { usePlanDraftStore } from "@/store/plan-draft-store";
import { buildingProjectInfo, parseFailAt, shouldUseFakeStream } from "./build-config";

// Written out in full so Next.js inlines it at build time.
const USE_FAKE_STREAM = shouldUseFakeStream(process.env.NEXT_PUBLIC_USE_FAKE_STREAM);

export type BuildPhase = "idle" | "building" | "done" | "error";

type Options = {
  /** Called when a build starts and when it ends, for example to refresh the usage badge. */
  onBuildChange?: () => void;
  /** Whether finished maps are saved. If so, a finished build opens the saved map's page. */
  mapsAreSaved: boolean;
};

/**
 * Runs one live build at a time: resets the map, streams the agents' work into the store,
 * opens each new level as it arrives, and stops the stream when the page goes away.
 */
export function useLiveBuild({ onBuildChange, mapsAreSaved }: Options) {
  const router = useRouter();
  const [phase, setPhase] = useState<BuildPhase>("idle");
  const [error, setError] = useState<AgentPanelError | null>(null);
  const [request, setRequest] = useState<GenerateRequest | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const attemptRef = useRef(0);
  const onBuildChangeRef = useRef(onBuildChange);
  const mapsAreSavedRef = useRef(mapsAreSaved);

  useEffect(() => {
    onBuildChangeRef.current = onBuildChange;
    mapsAreSavedRef.current = mapsAreSaved;
  }, [onBuildChange, mapsAreSaved]);

  // Leaving the page stops the build.
  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = useCallback(
    (next: GenerateRequest) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const { signal } = controller;

      const store = useMapStore.getState();
      store.reset();
      const project = buildingProjectInfo(next.title);
      if (project) store.setProject(project);

      setRequest(next);
      setError(null);
      setPhase("building");
      onBuildChangeRef.current?.();

      // With the fake stream, `?fail=<agent>` fails the first attempt only, so "Try again" can be checked.
      const failAt = USE_FAKE_STREAM && attemptRef.current === 0 ? parseFailAt(window.location.search) : undefined;
      attemptRef.current += 1;
      const readStream: BuildStreamReader = USE_FAKE_STREAM
        ? (req, onEvent, sig) => fakeBuildStream(req, onEvent, sig, { failAt })
        : readBuildStream;

      void readStream(
        next,
        (event) => {
          if (signal.aborted) return;
          const outcome = applyStreamEvent(event);
          if (event.type === "agent_finished") useMapStore.getState().expandAll();

          if (outcome.kind === "complete") {
            if (USE_FAKE_STREAM || !mapsAreSavedRef.current) {
              setPhase("done");
            } else {
              usePlanDraftStore.getState().clear();
              router.push(`/map/${encodeURIComponent(outcome.projectId)}`);
            }
          } else if (outcome.kind === "error") {
            setError({ message: outcome.message, retryable: outcome.retryable });
            setPhase("error");
          }
        },
        signal,
      ).finally(() => {
        if (!signal.aborted) onBuildChangeRef.current?.();
      });
    },
    [router],
  );

  const start = useCallback(
    (next: GenerateRequest) => {
      attemptRef.current = 0;
      run(next);
    },
    [run],
  );

  const retry = useCallback(() => {
    if (request) run(request);
  }, [request, run]);

  /** Stops any build and goes back to the form. */
  const stop = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setError(null);
    setPhase("idle");
  }, []);

  return { phase, error, request, start, retry, stop };
}

"use client";

import { useReactFlow, useReactFlowStoreApi, type Node } from "@xyflow/react";
import { useCallback, useEffect, useRef } from "react";
import type { LayoutDirection } from "@/lib/layout";
import type { MapNode } from "@/lib/map-schema";
import { FIT_OPTIONS } from "./MapControls";
import { boundsOf, expandedChangeCount, pushedOffScreen, visibleArea, type Rect } from "./view-fit";

type AutoFit = {
  /** Fit after the next layout lands (expand all and collapse all buttons). */
  requestFit: () => void;
  /** Call right after a new layout is handed to React Flow. */
  layoutApplied: () => void;
};

/**
 * Refits the view after a layout lands when:
 * - the store's nodes change (a map is loaded, or a live build adds nodes),
 * - many boxes open or close at once (expand all, collapse all, from anywhere),
 * - the layout direction changes (phone rotation),
 * - a single expand pushes a map that fit on screen off screen.
 * The fit waits for React Flow to take in the new boxes, so it never fits the old layout.
 */
export function useAutoFit(
  flowNodes: readonly Node[],
  nodes: readonly MapNode[],
  expandedIds: ReadonlySet<string>,
  direction: LayoutDirection,
): AutoFit {
  const { fitView } = useReactFlow();
  const { viewportStore } = useReactFlowStoreApi();
  const pendingFit = useRef(true);
  const isFirstFit = useRef(true);
  const landed = useRef(false);
  const lastBounds = useRef<Rect | null>(null);
  const lastNodes = useRef(nodes);
  const lastDirection = useRef(direction);
  const lastExpanded = useRef(expandedIds);

  // Note why the next layout should refit.
  useEffect(() => {
    if (lastNodes.current !== nodes || lastDirection.current !== direction) pendingFit.current = true;
    if (expandedChangeCount(lastExpanded.current, expandedIds) > 1) pendingFit.current = true;
    lastNodes.current = nodes;
    lastDirection.current = direction;
    lastExpanded.current = expandedIds;
  }, [nodes, direction, expandedIds]);

  // Once the new layout is on screen, decide whether to fit.
  useEffect(() => {
    if (!landed.current || flowNodes.length === 0) return;
    landed.current = false;

    // Top-level boxes have absolute positions and contain everything else.
    const bounds = boundsOf(
      flowNodes.flatMap((n) =>
        n.parentId === undefined && n.width !== undefined && n.height !== undefined
          ? [{ x: n.position.x, y: n.position.y, width: n.width, height: n.height }]
          : [],
      ),
    );
    const { transform, width, height } = viewportStore.getState();
    const offScreen = pushedOffScreen(visibleArea(transform, width, height), lastBounds.current, bounds);
    lastBounds.current = bounds;
    if (!pendingFit.current && !offScreen) return;

    pendingFit.current = false;
    const options = isFirstFit.current ? { padding: FIT_OPTIONS.padding } : FIT_OPTIONS;
    isFirstFit.current = false;
    // One frame later, React Flow has taken in the new boxes. Not cancelled on rerender, so the fit is never lost.
    requestAnimationFrame(() => void fitView(options));
  }, [flowNodes, fitView, viewportStore]);

  const requestFit = useCallback(() => {
    pendingFit.current = true;
  }, []);
  const layoutApplied = useCallback(() => {
    landed.current = true;
  }, []);

  return { requestFit, layoutApplied };
}

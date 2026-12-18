"use client";

import {
  Background,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  type Edge,
  type NodeMouseHandler,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { getNodeColors } from "@/lib/colors";
import { layoutMap, type LayoutDirection } from "@/lib/layout";
import type { Level } from "@/lib/map-schema";
import { getVisibleGraph } from "@/lib/visible-graph";
import { getDomainColor, useMapStore } from "@/store/map-store";
import { MapEdge } from "./MapEdge";
import { MapControls } from "./MapControls";
import { MapNode, type MapNodeType } from "./MapNode";
import { SidePanel } from "./SidePanel";
import { useAutoFit } from "./use-auto-fit";

const nodeTypes = { map: MapNode };
const edgeTypes = { default: MapEdge };

const DEPTH: Record<Level, number> = { domain: 0, service: 1, tool: 2 };

const TALL_QUERY = "(max-aspect-ratio: 1/1)";

/** Lay out top to bottom on tall screens (phones), left to right on wide ones. */
function useScreenDirection(): LayoutDirection {
  const tall = useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(TALL_QUERY);
      query.addEventListener("change", onChange);
      return () => query.removeEventListener("change", onChange);
    },
    () => window.matchMedia(TALL_QUERY).matches,
    () => false,
  );
  return tall ? "DOWN" : "RIGHT";
}

function MapFlow() {
  const nodes = useMapStore((s) => s.nodes);
  const edges = useMapStore((s) => s.edges);
  const expandedIds = useMapStore((s) => s.expandedIds);
  const selectedId = useMapStore((s) => s.selectedId);
  const toggleExpand = useMapStore((s) => s.toggleExpand);
  const selectNode = useMapStore((s) => s.selectNode);

  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<MapNodeType>([]);
  const [flowEdges, setFlowEdges, onEdgesChange] = useEdgesState<Edge>([]);
  const direction = useScreenDirection();
  const { requestFit, layoutApplied } = useAutoFit(flowNodes, nodes, expandedIds, direction);

  const visible = useMemo(() => getVisibleGraph(nodes, edges, expandedIds), [nodes, edges, expandedIds]);

  // Re-run the layout whenever the visible set changes. Ignore results that arrive after a newer change.
  useEffect(() => {
    let cancelled = false;
    layoutMap(visible, direction)
      .then(({ boxes, edges: routes }) => {
        if (cancelled) return;
        const depthOf = new Map<string, number>();

        const nextNodes = visible.nodes.flatMap((v): MapNodeType[] => {
          const box = boxes.get(v.node.id);
          const color = getDomainColor(nodes, v.node);
          if (box === undefined || color === undefined) return [];
          const depth = DEPTH[v.node.level];
          depthOf.set(v.node.id, depth);
          return [
            {
              id: v.node.id,
              type: "map",
              position: { x: box.x, y: box.y },
              width: box.width,
              height: box.height,
              ...(v.parentId === null ? {} : { parentId: v.parentId }),
              zIndex: depth,
              draggable: false,
              connectable: false,
              data: {
                mapNode: v.node,
                colors: getNodeColors(color, v.node.level),
                expanded: v.expanded,
                hasChildren: v.hasChildren,
                selected: false,
                direction,
              },
            },
          ];
        });

        const nextEdges = visible.edges.flatMap((e): Edge[] => {
          const sourceDepth = depthOf.get(e.source);
          const targetDepth = depthOf.get(e.target);
          if (sourceDepth === undefined || targetDepth === undefined) return [];
          return [
            {
              id: e.id,
              source: e.source,
              target: e.target,
              ...(e.label === undefined ? {} : { label: e.label }),
              data: { route: routes.get(e.id) },
              // Above the deepest box it touches, so lines inside an expanded box stay visible.
              zIndex: Math.max(sourceDepth, targetDepth) + 1,
              focusable: false,
              style: { stroke: "#71717a", strokeWidth: 1.25 },
              labelStyle: { fill: "#d4d4d8", fontSize: 11 },
              labelBgStyle: { fill: "#18181b", fillOpacity: 0.9 },
              labelBgPadding: [4, 2],
              labelBgBorderRadius: 4,
            },
          ];
        });

        setFlowNodes(nextNodes);
        setFlowEdges(nextEdges);
        layoutApplied();
      })
      .catch(() => {
        // A failed layout keeps the last good picture on screen.
      });
    return () => {
      cancelled = true;
    };
  }, [visible, direction, nodes, setFlowNodes, setFlowEdges, layoutApplied]);

  // Selection only restyles boxes, so it does not need a new layout.
  const shownNodes = useMemo(
    () =>
      flowNodes.map((n) =>
        n.data.selected === (n.id === selectedId) ? n : { ...n, data: { ...n.data, selected: n.id === selectedId } },
      ),
    [flowNodes, selectedId],
  );

  const onNodeClick: NodeMouseHandler<MapNodeType> = (_, node) => {
    selectNode(node.id);
    if (node.data.hasChildren) toggleExpand(node.id);
  };

  return (
    <ReactFlow
      nodes={shownNodes}
      edges={flowEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      onNodesChange={onNodesChange}
      onEdgesChange={onEdgesChange}
      onNodeClick={onNodeClick}
      onPaneClick={() => selectNode(null)}
      forceColorMode="dark"
      zIndexMode="manual"
      nodesDraggable={false}
      nodesConnectable={false}
      elementsSelectable={false}
      minZoom={0.1}
      maxZoom={2}
    >
      <Background gap={24} color="#27272a" />
      <MapControls onBulkChange={requestFit} />
    </ReactFlow>
  );
}

/** The interactive map with its controls and details panel. Reads the map from the store; fills its container. */
export function MapCanvas() {
  return (
    <div className="relative h-full w-full">
      <ReactFlowProvider>
        <MapFlow />
        <SidePanel />
      </ReactFlowProvider>
    </div>
  );
}

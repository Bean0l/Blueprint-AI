"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { memo } from "react";
import type { NodeColors } from "@/lib/colors";
import { HEADER_HEIGHT, type LayoutDirection } from "@/lib/layout";
import type { MapNode as MapNodeData } from "@/lib/map-schema";

export type MapNodeType = Node<
  {
    mapNode: MapNodeData;
    colors: NodeColors;
    expanded: boolean;
    hasChildren: boolean;
    selected: boolean;
    direction: LayoutDirection;
  },
  "map"
>;

const LEVEL_TEXT = {
  domain: { label: "text-base", summary: "text-xs", clamp: "line-clamp-3" },
  service: { label: "text-sm", summary: "text-xs", clamp: "line-clamp-2" },
  tool: { label: "text-sm", summary: "text-[11px]", clamp: "line-clamp-2" },
} as const;

/** One box on the map. Collapsed it shows label and summary; expanded it becomes a frame around its children. */
function MapNodeComponent({ data, width, height }: NodeProps<MapNodeType>) {
  const { mapNode, colors, expanded, hasChildren, selected, direction } = data;
  const [targetSide, sourceSide] = direction === "DOWN" ? [Position.Top, Position.Bottom] : [Position.Left, Position.Right];
  const text = LEVEL_TEXT[mapNode.level];
  const Chevron = expanded ? ChevronDown : ChevronRight;

  return (
    <div
      className="relative overflow-hidden rounded-xl border text-left"
      style={{
        width,
        height,
        background: colors.background,
        borderColor: selected ? colors.accent : colors.border,
        boxShadow: selected ? `0 0 0 2px ${colors.accent}` : undefined,
        cursor: "pointer",
      }}
      title={mapNode.summary}
    >
      <Handle type="target" position={targetSide} className="!opacity-0" isConnectable={false} />
      <div
        className="flex flex-col gap-1 px-3 py-2.5"
        style={expanded ? { height: HEADER_HEIGHT } : undefined}
      >
        <div className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full" style={{ background: colors.accent }} aria-hidden />
          <span className={`${text.label} truncate font-semibold text-zinc-50`}>{mapNode.label}</span>
          {hasChildren && <Chevron className="ml-auto size-4 shrink-0 text-zinc-400" aria-hidden />}
        </div>
        <p className={`${text.summary} leading-snug text-zinc-400 ${expanded ? "line-clamp-2" : text.clamp}`}>
          {mapNode.summary}
        </p>
      </div>
      <Handle type="source" position={sourceSide} className="!opacity-0" isConnectable={false} />
    </div>
  );
}

export const MapNode = memo(MapNodeComponent);

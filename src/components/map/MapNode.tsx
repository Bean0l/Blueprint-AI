"use client";

import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { memo, useState } from "react";
import type { NodeColors } from "@/lib/colors";
import { HEADER_HEIGHT, type LayoutDirection } from "@/lib/layout";
import type { Level, MapNode as MapNodeData } from "@/lib/map-schema";
import { useMapStore } from "@/store/map-store";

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

// Each level is a step quieter than the one above: smaller and lighter text, thinner border.
const LEVEL_STYLE = {
  domain: {
    label: "text-[15px] font-bold tracking-tight text-zinc-50",
    summary: "text-xs text-zinc-300",
    clamp: "line-clamp-3",
    clampWithCount: "line-clamp-2",
    border: 1.5,
    dot: "size-2.5",
  },
  service: {
    label: "text-sm font-semibold text-zinc-100",
    summary: "text-xs text-zinc-400",
    clamp: "line-clamp-2",
    clampWithCount: "line-clamp-1",
    border: 1,
    dot: "size-2",
  },
  tool: {
    label: "text-[13px] font-medium text-zinc-200",
    summary: "text-[11px] text-zinc-400",
    clamp: "line-clamp-2",
    clampWithCount: "line-clamp-1",
    border: 1,
    dot: "size-1.5",
  },
} as const;

/** Space between an open frame's header band and its first child. */
const HEADER_GAP = 8;

const CHILD_NOUN: Record<Level, [string, string]> = {
  domain: ["service", "services"],
  service: ["tool", "tools"],
  tool: ["part", "parts"],
};

// Boxes that mount close together (a new agent slice, or an expand) enter one after another.
const STAGGER_WINDOW_MS = 80;
const STAGGER_STEP_S = 0.035;
const STAGGER_MAX_S = 0.35;
const NESTED_DELAY_S = 0.15;
let batchStartedAt = Number.NEGATIVE_INFINITY;
let batchCount = 0;

function nextEntranceDelay(): number {
  const now = performance.now();
  if (now - batchStartedAt > STAGGER_WINDOW_MS) {
    batchStartedAt = now;
    batchCount = 0;
  }
  const delay = Math.min(batchCount * STAGGER_STEP_S, STAGGER_MAX_S);
  batchCount += 1;
  return delay;
}

/** One box on the map. Collapsed it shows label and summary; expanded it becomes a frame around its children. */
function MapNodeComponent({ id, data }: NodeProps<MapNodeType>) {
  const { mapNode, colors, expanded, hasChildren, selected, direction } = data;
  const [targetSide, sourceSide] = direction === "DOWN" ? [Position.Top, Position.Bottom] : [Position.Left, Position.Right];
  const style = LEVEL_STYLE[mapNode.level];
  const Chevron = expanded ? ChevronDown : ChevronRight;
  const childCount = useMapStore((s) => s.nodes.reduce((count, n) => (n.parentId === id ? count + 1 : count), 0));
  const [noun, nouns] = CHILD_NOUN[mapNode.level];
  const reduceMotion = useReducedMotion() === true;
  // Boxes inside a frame wait a moment, so the frame has grown around them before they appear.
  const [entranceDelay] = useState(() => nextEntranceDelay() + (mapNode.parentId === null ? 0 : NESTED_DELAY_S));
  const showCount = hasChildren && !expanded && childCount > 0;

  return (
    <motion.div
      className="relative h-full w-full overflow-hidden rounded-xl text-left"
      initial={reduceMotion ? false : { opacity: 0, scale: 0.92 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.3, ease: [0.2, 0, 0, 1], delay: entranceDelay }}
      style={{
        // An open frame gets only a faint tint, so its children stand out against it.
        background: expanded ? `color-mix(in srgb, ${colors.accent} 5%, var(--map-frame-bg))` : colors.background,
        border: `${style.border}px solid ${selected ? colors.accent : colors.border}`,
        boxShadow: selected ? `0 0 0 2px ${colors.accent}, 0 8px 24px -12px ${colors.accent}` : "var(--map-node-shadow)",
        cursor: "pointer",
      }}
      title={mapNode.summary}
    >
      <Handle type="target" position={targetSide} className="!opacity-0" isConnectable={false} />
      <div
        className="flex h-full flex-col gap-1 px-3 py-2.5"
        style={
          expanded
            ? { height: HEADER_HEIGHT - HEADER_GAP, borderBottom: `1px solid ${colors.border}`, background: colors.background }
            : undefined
        }
      >
        <div className="flex items-center gap-1.5">
          <span className={`${style.dot} shrink-0 rounded-full`} style={{ background: colors.accent }} aria-hidden />
          <span className={`${style.label} min-w-0 truncate`}>{mapNode.label}</span>
          {hasChildren && <Chevron className="ml-auto size-4 shrink-0 text-zinc-400" aria-hidden />}
        </div>
        <p className={`${style.summary} leading-snug ${expanded ? "line-clamp-2" : showCount ? style.clampWithCount : style.clamp}`}>
          {mapNode.summary}
        </p>
        {showCount && (
          <span className="mt-auto text-[11px] leading-none font-medium" style={{ color: colors.accent }}>
            {`${childCount} ${childCount === 1 ? noun : nouns}`}
          </span>
        )}
      </div>
      <Handle type="source" position={sourceSide} className="!opacity-0" isConnectable={false} />
    </motion.div>
  );
}

export const MapNode = memo(MapNodeComponent);

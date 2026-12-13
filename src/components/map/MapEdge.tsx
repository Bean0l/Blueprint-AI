"use client";

import { EdgeLabelRenderer, useInternalNode, type EdgeProps, type InternalNode } from "@xyflow/react";
import { motion, useReducedMotion } from "motion/react";
import { memo } from "react";
import type { EdgeRoute, NodeBox, Point } from "@/lib/layout";
import type { MapNodeType } from "./MapNode";

/** Boxes glide for this long in globals.css. New lines fade in once the boxes have arrived. */
const MOVE_SECONDS = 0.35;
const FADE_SECONDS = 0.2;
const CORNER_RADIUS = 10;
/** How far a route's end may sit from its box edge before the route counts as stale. */
const END_TOLERANCE = 2;

type Side = "left" | "right" | "top" | "bottom";

const NORMAL: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};

/** The box on screen, using the size the layout asked for so it stays put while a box is resizing. */
function rectOf(node: InternalNode<MapNodeType>): NodeBox {
  const { x, y } = node.internals.positionAbsolute;
  return {
    x,
    y,
    width: node.width ?? node.measured.width ?? 0,
    height: node.height ?? node.measured.height ?? 0,
  };
}

function isPoint(value: unknown): value is Point {
  return (
    typeof value === "object" &&
    value !== null &&
    "x" in value &&
    "y" in value &&
    typeof value.x === "number" &&
    typeof value.y === "number"
  );
}

function isBox(value: unknown): value is NodeBox {
  return (
    isPoint(value) &&
    "width" in value &&
    "height" in value &&
    typeof value.width === "number" &&
    typeof value.height === "number"
  );
}

function readRoute(data: unknown): EdgeRoute | undefined {
  if (typeof data !== "object" || data === null || !("route" in data)) return undefined;
  const route: unknown = data.route;
  if (typeof route !== "object" || route === null || !("points" in route)) return undefined;
  const points: unknown = route.points;
  if (!Array.isArray(points) || points.length < 2 || !points.every(isPoint)) return undefined;
  const label: unknown = "label" in route ? route.label : undefined;
  return isBox(label) ? { points, label } : { points };
}

/** True when the point lies on the box's outline. */
function onOutline(p: Point, box: NodeBox): boolean {
  const insideX = p.x >= box.x - END_TOLERANCE && p.x <= box.x + box.width + END_TOLERANCE;
  const insideY = p.y >= box.y - END_TOLERANCE && p.y <= box.y + box.height + END_TOLERANCE;
  const nearX = Math.abs(p.x - box.x) <= END_TOLERANCE || Math.abs(p.x - box.x - box.width) <= END_TOLERANCE;
  const nearY = Math.abs(p.y - box.y) <= END_TOLERANCE || Math.abs(p.y - box.y - box.height) <= END_TOLERANCE;
  return (insideX && nearY) || (insideY && nearX);
}

/** ELK's corners joined by straight runs with small rounded turns. */
function roundedPath(points: Point[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return "";
  let d = `M ${first.x} ${first.y}`;
  for (let i = 0; i < rest.length; i++) {
    const corner = rest[i]!;
    const next = rest[i + 1];
    const prev = i === 0 ? first : rest[i - 1]!;
    if (next === undefined) {
      d += ` L ${corner.x} ${corner.y}`;
      break;
    }
    const inLength = Math.hypot(corner.x - prev.x, corner.y - prev.y);
    const outLength = Math.hypot(next.x - corner.x, next.y - corner.y);
    const r = Math.min(CORNER_RADIUS, inLength / 2, outLength / 2);
    if (r < 0.5) {
      d += ` L ${corner.x} ${corner.y}`;
      continue;
    }
    const before = {
      x: corner.x - ((corner.x - prev.x) / inLength) * r,
      y: corner.y - ((corner.y - prev.y) / inLength) * r,
    };
    const after = {
      x: corner.x + ((next.x - corner.x) / outLength) * r,
      y: corner.y + ((next.y - corner.y) / outLength) * r,
    };
    d += ` L ${before.x} ${before.y} Q ${corner.x} ${corner.y} ${after.x} ${after.y}`;
  }
  return d;
}

/** Pick the sides of the two boxes that face each other. */
function facingSides(a: NodeBox, b: NodeBox): [Side, Side] {
  const gapX = Math.max(b.x - (a.x + a.width), a.x - (b.x + b.width));
  const gapY = Math.max(b.y - (a.y + a.height), a.y - (b.y + b.height));
  const centerA = { x: a.x + a.width / 2, y: a.y + a.height / 2 };
  const centerB = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  if (gapX >= gapY) return centerB.x >= centerA.x ? ["right", "left"] : ["left", "right"];
  return centerB.y >= centerA.y ? ["bottom", "top"] : ["top", "bottom"];
}

function anchor(box: NodeBox, side: Side): Point {
  switch (side) {
    case "left":
      return { x: box.x, y: box.y + box.height / 2 };
    case "right":
      return { x: box.x + box.width, y: box.y + box.height / 2 };
    case "top":
      return { x: box.x + box.width / 2, y: box.y };
    case "bottom":
      return { x: box.x + box.width / 2, y: box.y + box.height };
  }
}

/** Fallback when there is no fresh route: a gentle curve between the facing sides. */
function curveBetween(source: NodeBox, target: NodeBox): { path: string; middle: Point } {
  const [sourceSide, targetSide] = facingSides(source, target);
  const start = anchor(source, sourceSide);
  const end = anchor(target, targetSide);
  const reach = Math.max(32, Math.hypot(end.x - start.x, end.y - start.y) * 0.4);
  const c1 = { x: start.x + NORMAL[sourceSide].x * reach, y: start.y + NORMAL[sourceSide].y * reach };
  const c2 = { x: end.x + NORMAL[targetSide].x * reach, y: end.y + NORMAL[targetSide].y * reach };
  const middle = {
    x: (start.x + 3 * c1.x + 3 * c2.x + end.x) / 8,
    y: (start.y + 3 * c1.y + 3 * c2.y + end.y) / 8,
  };
  return { path: `M ${start.x} ${start.y} C ${c1.x} ${c1.y} ${c2.x} ${c2.y} ${end.x} ${end.y}`, middle };
}

/** Merged lines can mix directions (see visible-graph), so they get no arrow. */
function isMerged(label: string): boolean {
  return label.includes(" · ") || / connections$/.test(label);
}

/**
 * A thin line between two boxes. It follows ELK's route around other boxes when it has a fresh one,
 * and lights up in the domain color when one of its ends is selected.
 */
function MapEdgeComponent({ id, source, target, label, data }: EdgeProps) {
  const sourceNode = useInternalNode<MapNodeType>(source);
  const targetNode = useInternalNode<MapNodeType>(target);
  const reduceMotion = useReducedMotion() === true;
  if (sourceNode === undefined || targetNode === undefined) return null;

  const sourceBox = rectOf(sourceNode);
  const targetBox = rectOf(targetNode);
  const text = typeof label === "string" && label.length > 0 ? label : undefined;

  const route = readRoute(data);
  const fresh =
    route !== undefined && onOutline(route.points[0]!, sourceBox) && onOutline(route.points.at(-1)!, targetBox);
  let path: string;
  let labelBox: NodeBox | undefined;
  if (fresh) {
    path = roundedPath(route.points);
    labelBox = route.label;
  } else {
    const curve = curveBetween(sourceBox, targetBox);
    path = curve.path;
    labelBox = text === undefined ? undefined : { x: curve.middle.x - 60, y: curve.middle.y - 10, width: 120, height: 20 };
  }

  const lit = sourceNode.data.selected
    ? sourceNode.data.colors.accent
    : targetNode.data.selected
      ? targetNode.data.colors.accent
      : undefined;
  const stroke = lit ?? "var(--map-edge)";
  const showArrow = text === undefined || !isMerged(text);
  const markerId = `map-arrow-${id}`;
  // A new route waits for the boxes to finish moving, then fades in. Keyed by path, so any change replays it.
  const fadeIn = reduceMotion
    ? { duration: 0 }
    : { duration: FADE_SECONDS, delay: MOVE_SECONDS * 0.8, ease: "easeOut" as const };

  return (
    <>
      {showArrow && (
        <defs>
          <marker
            id={markerId}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            markerUnits="userSpaceOnUse"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 9 5 L 1 8.5 Z" style={{ fill: stroke }} />
          </marker>
        </defs>
      )}
      <motion.path
        key={path}
        className="react-flow__edge-path"
        d={path}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={fadeIn}
        fill="none"
        markerEnd={showArrow ? `url(#${markerId})` : undefined}
        style={{
          stroke,
          strokeWidth: lit === undefined ? 1.25 : 1.75,
          strokeOpacity: lit === undefined ? 0.85 : 1,
        }}
      />
      {text !== undefined && labelBox !== undefined && (
        <EdgeLabelRenderer>
          <motion.div
            key={`${labelBox.x},${labelBox.y}`}
            className="nodrag nopan pointer-events-none absolute top-0 left-0 flex items-center justify-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={fadeIn}
            style={{
              transform: `translate(${labelBox.x}px, ${labelBox.y}px)`,
              width: labelBox.width,
              height: labelBox.height,
            }}
          >
            <div
              className="max-w-full truncate rounded-md border px-1.5 py-0.5 text-[11px] leading-tight"
              style={{
                background: "var(--map-edge-label-bg)",
                borderColor: lit ?? "var(--map-edge-label-border)",
                color: "var(--map-edge-label)",
              }}
              title={text}
            >
              {text}
            </div>
          </motion.div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const MapEdge = memo(MapEdgeComponent);

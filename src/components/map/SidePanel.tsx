"use client";

import { ChevronsDownUp, ChevronsUpDown, X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { ACCENTS, getNodeColors } from "@/lib/colors";
import type { Level } from "@/lib/map-schema";
import { getDomainColor, useMapStore } from "@/store/map-store";

const LEVEL_NAME: Record<Level, string> = { domain: "Domain", service: "Service", tool: "Tool" };
const CHILD_NAME: Record<Level, string> = { domain: "services", service: "tools", tool: "" };

/**
 * Details for the selected node: what it is and why it's there.
 * A panel on the right on wide screens, a bottom sheet on phones. Escape or the close button closes it.
 */
export function SidePanel() {
  const nodes = useMapStore((s) => s.nodes);
  const selectedId = useMapStore((s) => s.selectedId);
  const expandedIds = useMapStore((s) => s.expandedIds);
  const selectNode = useMapStore((s) => s.selectNode);
  const toggleExpand = useMapStore((s) => s.toggleExpand);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const node = useMemo(() => nodes.find((n) => n.id === selectedId), [nodes, selectedId]);
  const hasChildren = useMemo(() => node !== undefined && nodes.some((n) => n.parentId === node.id), [nodes, node]);
  const open = node !== undefined;

  // Move keyboard focus into the panel each time a node is picked.
  useEffect(() => {
    if (selectedId !== null) headingRef.current?.focus();
  }, [selectedId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") selectNode(null);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, selectNode]);

  if (node === undefined) return null;

  const color = getDomainColor(nodes, node);
  const accent = color === undefined ? "#a1a1aa" : ACCENTS[color];
  const badgeBackground = color === undefined ? "rgba(161, 161, 170, 0.16)" : getNodeColors(color, "domain").background;
  const expanded = expandedIds.has(node.id);
  const ExpandIcon = expanded ? ChevronsDownUp : ChevronsUpDown;

  return (
    <aside
      aria-labelledby="side-panel-title"
      className="absolute inset-x-0 bottom-0 z-10 flex max-h-[55dvh] flex-col rounded-t-2xl border-t border-zinc-800 bg-zinc-900/95 shadow-2xl backdrop-blur md:inset-y-3 md:right-3 md:left-auto md:max-h-none md:w-96 md:rounded-2xl md:border"
    >
      <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-700 md:hidden" aria-hidden />
      <div className="flex items-start gap-3 px-5 pt-4">
        <div className="min-w-0 flex-1">
          <span
            className="inline-block rounded-full px-2 py-0.5 text-xs font-medium"
            style={{ color: accent, background: badgeBackground }}
          >
            {LEVEL_NAME[node.level]}
          </span>
          <h2
            id="side-panel-title"
            ref={headingRef}
            tabIndex={-1}
            className="mt-2 text-lg font-semibold break-words text-zinc-50 outline-none"
          >
            {node.label}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => selectNode(null)}
          aria-label="Close details"
          title="Close"
          className="-mr-2 flex size-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-zinc-800 hover:text-zinc-50 focus-visible:outline-2 focus-visible:outline-zinc-300"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>

      <div className="flex flex-col gap-4 overflow-y-auto px-5 pt-2 pb-5">
        <p className="text-sm font-medium text-zinc-200">{node.summary}</p>
        <p className="text-sm leading-relaxed whitespace-pre-line text-zinc-400">{node.explanation}</p>

        {node.sourceQuote !== undefined && (
          <figure className="border-l-2 pl-3" style={{ borderColor: accent }}>
            <figcaption className="text-xs font-medium tracking-wide text-zinc-500 uppercase">
              From your plan
            </figcaption>
            <blockquote className="mt-1 text-sm text-zinc-300 italic">&ldquo;{node.sourceQuote}&rdquo;</blockquote>
          </figure>
        )}

        {hasChildren && (
          <button
            type="button"
            onClick={() => toggleExpand(node.id)}
            aria-expanded={expanded}
            className="flex items-center justify-center gap-2 self-start rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-200 transition-colors hover:bg-zinc-800 focus-visible:outline-2 focus-visible:outline-zinc-300"
          >
            <ExpandIcon className="size-4" aria-hidden />
            {expanded ? `Hide ${CHILD_NAME[node.level]}` : `Show ${CHILD_NAME[node.level]}`}
          </button>
        )}
      </div>
    </aside>
  );
}

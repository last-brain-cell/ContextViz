import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { GraphEdge, GraphNode, SessionGraph } from "@/lib/types";
import { useForceLayout, type LayoutNode } from "./useForceLayout";

// ── colour helpers ──────────────────────────────────────────────────────────
function nodeColor(n: GraphNode): string {
  if (n.writes > 0 && n.reads === 0) return "#ffb454";
  if (n.writes > 0) return "#ff8a3c";
  return "#5bb8ff";
}

function nodeRadius(n: GraphNode, maxAccesses: number): number {
  return 6 + 18 * Math.sqrt(n.totalAccesses / Math.max(1, maxAccesses));
}

// ── tooltip ─────────────────────────────────────────────────────────────────
interface TooltipData { x: number; y: number; node: GraphNode }

function Tooltip({ data }: { data: TooltipData }) {
  return (
    <div
      className="pointer-events-none absolute z-50 max-w-xs rounded-lg border border-line bg-panel px-3 py-2 shadow-xl"
      style={{ left: data.x + 14, top: data.y - 10 }}
    >
      <p className="break-all font-mono text-[11px] text-accent">{data.node.path}</p>
      <div className="mt-1 flex gap-3 text-[11px] text-mut">
        <span>reads <strong className="text-txt">{data.node.reads}</strong></span>
        <span>writes <strong className="text-txt">{data.node.writes}</strong></span>
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="flex flex-wrap gap-3 text-[11px] text-mut">
      {[
        { color: "#5bb8ff", label: "read only" },
        { color: "#ff8a3c", label: "read + written" },
        { color: "#ffb454", label: "write only" },
      ].map(({ color, label }) => (
        <span key={label} className="flex items-center gap-1.5">
          <span className="block h-2.5 w-2.5 rounded-full" style={{ background: color }} />
          {label}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="block h-0.5 w-5 rounded" style={{ background: "rgba(255,255,255,0.15)" }} />
        co-accessed (thicker = more often)
      </span>
    </div>
  );
}

// Stable empty arrays so useMemo deps don't change on every loading render.
const NO_NODES: GraphNode[] = [];
const NO_EDGES: GraphEdge[] = [];

// ── main component ──────────────────────────────────────────────────────────
interface Props {
  queryKey: unknown[];
  queryFn: () => Promise<SessionGraph>;
  title?: string;
  subtitle?: string;
  height?: number;
}

export default function CodebaseGraph({
  queryKey,
  queryFn,
  title = "File Access Graph",
  subtitle,
  height = 480,
}: Props) {
  const { data, isLoading, isError } = useQuery({ queryKey, queryFn });

  const svgRef = useRef<SVGSVGElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [tooltip, setTooltip] = useState<TooltipData | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [transform, setTransform] = useState({ tx: 0, ty: 0, scale: 1 });
  const [dragOverride, setDragOverride] = useState<{ id: string; x: number; y: number } | null>(null);
  const dragActive = useRef(false);
  const panStart = useRef<{ mx: number; my: number; tx: number; ty: number } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const { width, height: h } = entries[0].contentRect;
      setSize({ w: width, h });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const MAX_NODES = 1000;
  const allNodes: GraphNode[] = data?.nodes ?? NO_NODES;
  const allEdges: GraphEdge[] = data?.edges ?? NO_EDGES;

  // Memoize so the array references are stable across renders — unstable refs
  // would change useForceLayout's deps every tick, restarting the simulation.
  const nodes = useMemo(() => {
    if (allNodes.length <= MAX_NODES) return allNodes;
    return [...allNodes].sort((a, b) => b.totalAccesses - a.totalAccesses).slice(0, MAX_NODES);
  }, [allNodes]);

  const edges = useMemo(() => {
    if (allNodes.length <= MAX_NODES) return allEdges;
    const kept = new Set(nodes.map((n) => n.id));
    return allEdges.filter((e) => kept.has(e.source) && kept.has(e.target));
  }, [allNodes, allEdges, nodes]);

  const { layoutNodes, stateRef } = useForceLayout(nodes, edges, {
    width: size.w,
    height: size.h,
    enabled: size.w > 0 && nodes.length > 0,
  });

  const displayNodes: LayoutNode[] = dragOverride
    ? layoutNodes.map((n) => (n.id === dragOverride.id ? { ...n, x: dragOverride.x, y: dragOverride.y } : n))
    : layoutNodes;

  const maxAccesses = Math.max(1, ...nodes.map((n) => n.totalAccesses));
  const maxEdgeWeight = Math.max(1, ...edges.map((e) => e.weight));
  const posIndex = new Map(displayNodes.map((n) => [n.id, n]));

  const connectedIds = selected
    ? new Set<string>(
        edges
          .filter((e) => e.source === selected || e.target === selected)
          .flatMap((e) => [e.source, e.target]),
      )
    : null;

  const onWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.91;
    setTransform((t) => ({ ...t, scale: Math.max(0.25, Math.min(4, t.scale * factor)) }));
  }, []);

  const onSvgMouseDown = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-node]")) return;
    panStart.current = { mx: e.clientX, my: e.clientY, tx: transform.tx, ty: transform.ty };
  }, [transform]);

  const onSvgMouseMove = useCallback((e: React.MouseEvent<SVGSVGElement>) => {
    if (dragActive.current) {
      const svgRect = svgRef.current?.getBoundingClientRect();
      if (!svgRect || !dragOverride) return;
      const x = (e.clientX - svgRect.left - transform.tx) / transform.scale;
      const y = (e.clientY - svgRect.top - transform.ty) / transform.scale;
      setDragOverride((d) => d ? { ...d, x, y } : d);
      return;
    }
    if (!panStart.current) return;
    const dx = e.clientX - panStart.current.mx;
    const dy = e.clientY - panStart.current.my;
    setTransform((t) => ({ ...t, tx: panStart.current!.tx + dx, ty: panStart.current!.ty + dy }));
  }, [transform, dragOverride]);

  const onSvgMouseUp = useCallback(() => {
    panStart.current = null;
    if (dragActive.current && dragOverride) {
      stateRef.current = stateRef.current.map((n) =>
        n.id === dragOverride.id ? { ...n, x: dragOverride.x, y: dragOverride.y, vx: 0, vy: 0 } : n,
      );
    }
    dragActive.current = false;
    setDragOverride(null);
  }, [dragOverride, stateRef]);

  if (isLoading) {
    return <div className="animate-pulse rounded-2xl border border-line bg-panel/40" style={{ height: height + 60 }} />;
  }
  if (isError) {
    return (
      <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
        Couldn't load graph data.
      </div>
    );
  }
  if (nodes.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-2 bg-panel/40 px-6 py-14 text-center text-sm text-mut">
        No file accesses recorded.
      </div>
    );
  }

  const isCapped = allNodes.length > MAX_NODES;
  const sub = subtitle ?? `${data!.nodeCount} files · ${data!.edgeCount} co-access edges`;
  const capNote = isCapped ? `top ${MAX_NODES} of ${allNodes.length} files` : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <div>
          <h2 className="font-display text-sm font-semibold text-txt">{title}</h2>
          <p className="mt-0.5 text-[11px] text-mut">
            {sub} — scroll to zoom · drag to pan or reposition nodes
            {capNote && <span className="ml-2 text-warn">{capNote}</span>}
          </p>
        </div>
        {selected && (
          <button type="button" onClick={() => setSelected(null)}
            className="text-[11px] text-mut underline hover:text-txt">
            clear selection
          </button>
        )}
      </div>

      <div ref={containerRef} className="relative" style={{ height }}>
        <svg
          ref={svgRef}
          width="100%"
          height="100%"
          onWheel={onWheel}
          onMouseDown={onSvgMouseDown}
          onMouseMove={onSvgMouseMove}
          onMouseUp={onSvgMouseUp}
          onMouseLeave={onSvgMouseUp}
          style={{ cursor: panStart.current ? "grabbing" : "grab", display: "block" }}
        >
          <g transform={`translate(${transform.tx},${transform.ty}) scale(${transform.scale})`}>
            {edges.map((e) => {
              const s = posIndex.get(e.source);
              const t = posIndex.get(e.target);
              if (!s || !t) return null;
              const dim = !!selected && e.source !== selected && e.target !== selected;
              return (
                <line
                  key={`${e.source}__${e.target}`}
                  x1={s.x} y1={s.y} x2={t.x} y2={t.y}
                  strokeWidth={1 + (e.weight / maxEdgeWeight) * 4}
                  stroke="rgba(255,255,255,0.18)"
                  strokeOpacity={dim ? 0.15 : 1}
                />
              );
            })}

            {displayNodes.map((n) => {
              const r = nodeRadius(n, maxAccesses);
              const fill = nodeColor(n);
              const isSelected = n.id === selected;
              const isDim = connectedIds !== null && !connectedIds.has(n.id) && !isSelected;
              return (
                <g
                  key={n.id}
                  data-node="1"
                  transform={`translate(${n.x},${n.y})`}
                  style={{ cursor: "pointer" }}
                  opacity={isDim ? 0.2 : 1}
                  onMouseEnter={(e) => {
                    const rect = containerRef.current?.getBoundingClientRect();
                    if (rect) setTooltip({ x: e.clientX - rect.left, y: e.clientY - rect.top, node: n });
                  }}
                  onMouseLeave={() => setTooltip(null)}
                  onMouseDown={(e) => {
                    e.stopPropagation();
                    dragActive.current = true;
                    setDragOverride({ id: n.id, x: n.x, y: n.y });
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!dragActive.current) setSelected((v) => (v === n.id ? null : n.id));
                  }}
                >
                  {isSelected && (
                    <circle r={r + 5} fill="none" stroke={fill} strokeWidth={1.5} strokeOpacity={0.5} />
                  )}
                  <circle r={r} fill={fill} fillOpacity={0.15} stroke={fill} strokeWidth={1.5} />
                  {r > 9 && (
                    <text
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fontSize={Math.min(11, r * 0.65)}
                      fill={fill}
                      fillOpacity={0.9}
                      style={{ userSelect: "none", fontFamily: "var(--font-mono)", pointerEvents: "none" }}
                    >
                      {n.label.length > 14 ? n.label.slice(0, 12) + "…" : n.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {tooltip && <Tooltip data={tooltip} />}
        {layoutNodes.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-faint">
            Building layout…
          </div>
        )}
      </div>

      <div className="border-t border-line px-4 py-2.5">
        <Legend />
      </div>
    </div>
  );
}

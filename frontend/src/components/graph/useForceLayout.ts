import { useEffect, useRef, useState } from "react";
import type { GraphEdge, GraphNode } from "@/lib/types";

export interface LayoutNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Options {
  width: number;
  height: number;
  enabled: boolean;
}

const REPULSION = 4000;
const SPRING_K = 0.04;
const DAMPING = 0.82;
const ITERATIONS = 150;

function springLength(weight: number): number {
  return 100 + 60 / Math.max(1, weight * 0.4);
}

export function useForceLayout(
  nodes: GraphNode[],
  edges: GraphEdge[],
  { width, height, enabled }: Options,
) {
  const [layoutNodes, setLayoutNodes] = useState<LayoutNode[]>([]);
  const tickRef = useRef(0);
  const rafRef = useRef<number | null>(null);
  // Exposed so CodebaseGraph can read current positions during drag.
  const stateRef = useRef<LayoutNode[]>([]);

  useEffect(() => {
    if (!enabled || width === 0 || height === 0 || nodes.length === 0) return;

    const cx = width / 2;
    const cy = height / 2;
    const r = Math.min(width, height) * 0.35;

    // Seed in a circle — converges faster than random.
    const initial: LayoutNode[] = nodes.map((n, i) => {
      const angle = (2 * Math.PI * i) / nodes.length;
      return { ...n, x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), vx: 0, vy: 0 };
    });

    stateRef.current = initial;
    tickRef.current = 0;
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);

    // Paint the initial circle in one frame, then start physics in the next.
    // This guarantees "Building layout…" disappears before any heavy work runs.
    rafRef.current = requestAnimationFrame(() => {
      setLayoutNodes([...initial]);
      rafRef.current = requestAnimationFrame(step);
    });

    function step() {
      const ns = stateRef.current;
      if (ns.length === 0) return;
      tickRef.current += 1;

      const idx = new Map<string, number>(ns.map((n, i) => [n.id, i]));
      const ax = new Float64Array(ns.length);
      const ay = new Float64Array(ns.length);

      // Repulsion (O(n²) — fine for < 300 nodes).
      for (let i = 0; i < ns.length; i++) {
        for (let j = i + 1; j < ns.length; j++) {
          const dx = ns[j].x - ns[i].x || 0.01;
          const dy = ns[j].y - ns[i].y || 0.01;
          const dist2 = dx * dx + dy * dy;
          const d = Math.sqrt(dist2) || 1;
          const f = REPULSION / dist2;
          ax[i] -= f * (dx / d);
          ay[i] -= f * (dy / d);
          ax[j] += f * (dx / d);
          ay[j] += f * (dy / d);
        }
      }

      // Spring attraction along edges.
      for (const e of edges) {
        const si = idx.get(e.source);
        const ti = idx.get(e.target);
        if (si === undefined || ti === undefined) continue;
        const dx = ns[ti].x - ns[si].x;
        const dy = ns[ti].y - ns[si].y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const disp = dist - springLength(e.weight);
        const fx = SPRING_K * disp * (dx / dist);
        const fy = SPRING_K * disp * (dy / dist);
        ax[si] += fx;
        ay[si] += fy;
        ax[ti] -= fx;
        ay[ti] -= fy;
      }

      // Gentle centre gravity.
      const gk = 0.004;
      for (let i = 0; i < ns.length; i++) {
        ax[i] += gk * (cx - ns[i].x);
        ay[i] += gk * (cy - ns[i].y);
      }

      const pad = 40;
      const next: LayoutNode[] = ns.map((n, i) => {
        const vx = (n.vx + ax[i]) * DAMPING;
        const vy = (n.vy + ay[i]) * DAMPING;
        return {
          ...n,
          x: Math.max(pad, Math.min(width - pad, n.x + vx)),
          y: Math.max(pad, Math.min(height - pad, n.y + vy)),
          vx,
          vy,
        };
      });

      stateRef.current = next;
      setLayoutNodes([...next]);

      if (tickRef.current < ITERATIONS) {
        rafRef.current = requestAnimationFrame(step);
      }
    }

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nodes, edges, width, height, enabled]);

  return { layoutNodes, stateRef };
}

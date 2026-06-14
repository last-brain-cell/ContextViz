import { useMemo } from "react";
import { hierarchy, treemap } from "d3-hierarchy";
import type { HierarchyRectangularNode } from "d3-hierarchy";
import { AnimatePresence, motion } from "framer-motion";
import type { XrayCategory } from "@/lib/types";
import { categoryMeta } from "@/theme/categoryColors";
import { formatCount } from "@/lib/format";
import { useMeasure } from "@/lib/useMeasure";

interface Props {
  categories: XrayCategory[];
  hovered: string | null;
  drill: string | null;
  onHover: (key: string | null) => void;
  onDrill: (key: string | null) => void;
}

interface Cell {
  id: string;
  label: string;
  tokens: number;
  pct: number;
  color: string;
  x: number;
  y: number;
  w: number;
  h: number;
  faded: boolean;
}

export default function XrayTreemap({
  categories,
  hovered,
  drill,
  onHover,
  onDrill,
}: Props) {
  const { ref, width, height } = useMeasure();

  const cells = useMemo<Cell[]>(() => {
    if (width < 10 || height < 10) return [];

    const drilled = drill ? categories.find((c) => c.key === drill) : null;

    type Node = { name: string; value?: number; children?: Node[]; meta?: any };
    let data: Node;
    if (drilled) {
      data = {
        name: drilled.key,
        children: drilled.items
          .filter((i) => i.tokens > 0)
          .map((i) => ({
            name: i.id,
            value: i.tokens,
            meta: { label: i.label, tokens: i.tokens, pct: i.pct, key: drilled.key },
          })),
      };
    } else {
      data = {
        name: "root",
        children: categories
          .filter((c) => c.tokens > 0)
          .map((c) => ({
            name: c.key,
            value: c.tokens,
            meta: { label: categoryMeta(c.key).label, tokens: c.tokens, pct: c.pct, key: c.key },
          })),
      };
    }

    const root = hierarchy(data)
      .sum((d) => d.value ?? 0)
      .sort((a, b) => (b.value ?? 0) - (a.value ?? 0));
    const laidOut = treemap<Node>()
      .size([width, height])
      .paddingInner(3)
      .round(true)(root);

    return laidOut.leaves().map((leaf: HierarchyRectangularNode<Node>) => {
      const m = (leaf.data as Node).meta;
      const catKey = drilled ? drilled.key : m.key;
      return {
        id: (leaf.data as Node).name,
        label: m.label,
        tokens: m.tokens,
        pct: m.pct,
        color: categoryMeta(catKey).color,
        x: leaf.x0,
        y: leaf.y0,
        w: leaf.x1 - leaf.x0,
        h: leaf.y1 - leaf.y0,
        faded: !drilled && !!hovered && hovered !== catKey,
      };
    });
  }, [categories, width, height, hovered, drill]);

  return (
    <div ref={ref} className="relative h-full w-full">
      <AnimatePresence>
        {cells.map((cell) => {
          const showLabel = cell.w > 54 && cell.h > 26;
          const showTokens = cell.w > 70 && cell.h > 42;
          return (
            <motion.button
              key={cell.id}
              type="button"
              initial={false}
              animate={{
                opacity: cell.faded ? 0.28 : 1,
                left: cell.x,
                top: cell.y,
                width: Math.max(0, cell.w),
                height: Math.max(0, cell.h),
              }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 30 }}
              className="absolute overflow-hidden rounded-md text-left"
              style={{ background: cell.color }}
              onMouseEnter={() => !drill && onHover(cell.id)}
              onClick={() => {
                if (drill) return;
                onDrill(cell.id);
              }}
            >
              <span
                className="pointer-events-none absolute inset-0"
                style={{ background: "linear-gradient(135deg, rgba(255,255,255,0.12), rgba(0,0,0,0.18))" }}
              />
              {showLabel && (
                <span className="pointer-events-none absolute left-2 top-1.5 right-2 truncate text-[11px] font-semibold text-[#0a0c10]">
                  {cell.label}
                </span>
              )}
              {showTokens && (
                <span className="pointer-events-none absolute bottom-1.5 left-2 tabular font-mono text-[11px] text-[#0a0c10]/80">
                  {formatCount(cell.tokens)} · {cell.pct.toFixed(1)}%
                </span>
              )}
            </motion.button>
          );
        })}
      </AnimatePresence>

      {cells.length === 0 && (
        <div className="flex h-full items-center justify-center text-sm text-faint">
          nothing in context here
        </div>
      )}
    </div>
  );
}

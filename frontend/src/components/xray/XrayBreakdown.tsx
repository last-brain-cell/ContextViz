import { motion } from "framer-motion";
import type { Confidence, XrayCategory } from "@/lib/types";
import { categoryMeta } from "@/theme/categoryColors";
import { formatCount } from "@/lib/format";

interface Props {
  categories: XrayCategory[];
  total: number;
  hovered: string | null;
  drill: string | null;
  onHover: (key: string | null) => void;
  onDrill: (key: string | null) => void;
  onJumpToTurn?: (index: number) => void;
}

const CONF_LABEL: Record<Confidence, string> = {
  exact: "exact",
  derived: "derived",
  estimated: "estimated",
};

export default function XrayBreakdown({
  categories,
  total,
  hovered,
  drill,
  onHover,
  onDrill,
  onJumpToTurn,
}: Props) {
  const drilled = drill ? categories.find((c) => c.key === drill) : null;

  if (drilled) {
    const meta = categoryMeta(drilled.key);
    return (
      <div>
        <button
          type="button"
          onClick={() => onDrill(null)}
          className="mb-3 flex items-center gap-2 text-xs text-mut transition-colors hover:text-txt"
        >
          ← all categories
        </button>
        <div className="mb-3 flex items-center gap-2">
          <span className="h-3 w-3 rounded-sm" style={{ background: meta.color }} />
          <span className="font-display text-sm font-semibold text-txt">{meta.label}</span>
          <span className="tabular ml-auto font-mono text-sm text-mut">
            {formatCount(drilled.tokens)}
          </span>
        </div>
        <div className="space-y-1.5">
          {drilled.items.map((it) => (
            <div key={it.id} className="rounded-lg border border-line/70 bg-ink-2/60 px-3 py-2">
              <div className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-1.5">
                  <ConfidenceDot conf={it.confidence} />
                  <span className="truncate text-[13px] text-txt">{it.label}</span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {it.addedAtTurn != null && onJumpToTurn && (
                    <button
                      type="button"
                      onClick={() => onJumpToTurn(it.addedAtTurn as number)}
                      className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-faint transition-colors hover:border-accent/50 hover:text-accent"
                      title="jump the scrubber to the turn this entered context"
                    >
                      ↑ turn {it.addedAtTurn + 1}
                    </button>
                  )}
                  <span className="tabular font-mono text-xs text-mut">
                    {formatCount(it.tokens)}
                  </span>
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-line">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, (it.tokens / drilled.tokens) * 100)}%`,
                    background: meta.color,
                  }}
                />
              </div>
              {it.detail && (
                <div className="mt-1 truncate font-mono text-[10px] text-faint">{it.detail}</div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-1" onMouseLeave={() => onHover(null)}>
      {categories.map((c) => {
        const meta = categoryMeta(c.key);
        const active = hovered === c.key;
        const drillable = c.items.length > 0;
        return (
          <button
            key={c.key}
            type="button"
            disabled={!drillable}
            onMouseEnter={() => onHover(c.key)}
            onClick={() => drillable && onDrill(c.key)}
            className={`group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
              active ? "bg-panel-2" : "hover:bg-panel-2/60"
            } ${drillable ? "cursor-pointer" : "cursor-default"}`}
          >
            <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: meta.color }} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[13px] text-txt">{meta.label}</span>
                <span className="tabular shrink-0 font-mono text-[13px] text-txt">
                  {formatCount(c.tokens)}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: meta.color }}
                    animate={{ width: `${total ? (c.tokens / total) * 100 : 0}%` }}
                    transition={{ type: "spring", stiffness: 200, damping: 28 }}
                  />
                </div>
                <span className="tabular w-11 text-right font-mono text-[10px] text-faint">
                  {c.pct.toFixed(1)}%
                </span>
              </div>
            </div>
            <ConfidenceDot conf={c.confidence} />
          </button>
        );
      })}

      <p className="px-2.5 pt-2 text-[10px] leading-relaxed text-faint">
        <span className="text-mut">exact</span> total from usage ·{" "}
        <span className="text-mut">estimated</span> composition (tiktoken). Hover to
        isolate, click a category to drill in.
      </p>
    </div>
  );
}

function ConfidenceDot({ conf }: { conf: Confidence }) {
  const color = conf === "exact" ? "var(--color-good)" : conf === "derived" ? "var(--color-accent)" : "var(--color-faint)";
  return (
    <span
      className="h-1.5 w-1.5 shrink-0 rounded-full"
      style={{ background: color }}
      title={CONF_LABEL[conf]}
    />
  );
}

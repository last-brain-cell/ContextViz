import { motion } from "framer-motion";
import type { XrayCategory } from "@/lib/types";
import { categoryMeta } from "@/theme/categoryColors";
import { formatCount } from "@/lib/format";

interface Props {
  categories: XrayCategory[];
  total: number;
  contextWindow: number;
  hovered: string | null;
  onHover: (key: string | null) => void;
}

/**
 * The "fuel gauge": one horizontal bar the width of the model's context window,
 * filled by category up to the exact total, with the free headroom shown beyond.
 */
export default function XrayStackedBar({
  categories,
  total,
  contextWindow,
  hovered,
  onHover,
}: Props) {
  const fillPct = Math.min(100, (total / contextWindow) * 100);
  const pctFull = (total / contextWindow) * 100;
  const danger = pctFull >= 85;
  const warn = pctFull >= 70;

  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <div className="flex items-baseline gap-2">
          <span className="tabular font-mono text-3xl font-semibold leading-none text-txt">
            {formatCount(total)}
          </span>
          <span className="text-sm text-mut">
            / {formatCount(contextWindow)} tokens
          </span>
        </div>
        <span
          className={`tabular font-mono text-sm font-semibold ${
            danger ? "text-danger" : warn ? "text-warn" : "text-good"
          }`}
        >
          {pctFull.toFixed(1)}% full
        </span>
      </div>

      <div
        className="relative h-7 w-full overflow-hidden rounded-lg border border-line bg-ink-2"
        onMouseLeave={() => onHover(null)}
      >
        {/* filled region */}
        <motion.div
          className="absolute inset-y-0 left-0 flex"
          animate={{ width: `${fillPct}%` }}
          transition={{ type: "spring", stiffness: 200, damping: 28 }}
        >
          {categories.map((c) => {
            const segPct = total > 0 ? (c.tokens / total) * 100 : 0;
            const dim = hovered && hovered !== c.key;
            return (
              <motion.div
                key={c.key}
                className="h-full cursor-pointer"
                style={{ background: categoryMeta(c.key).color }}
                animate={{ width: `${segPct}%`, opacity: dim ? 0.32 : 1 }}
                transition={{ type: "spring", stiffness: 200, damping: 28 }}
                onMouseEnter={() => onHover(c.key)}
                title={`${categoryMeta(c.key).label}: ${formatCount(c.tokens)}`}
              />
            );
          })}
        </motion.div>

        {/* threshold ticks at 70% / 85% */}
        {[70, 85].map((t) => (
          <div
            key={t}
            className="absolute inset-y-0 w-px bg-white/15"
            style={{ left: `${t}%` }}
          />
        ))}
      </div>

      <div className="mt-1.5 flex justify-between text-[10px] text-faint">
        <span>0</span>
        <span>context window</span>
        <span>{formatCount(contextWindow)}</span>
      </div>
    </div>
  );
}

import { motion } from "framer-motion";
import type { Recommendation, Severity } from "@/lib/types";

const STYLES: Record<Severity, { border: string; chip: string; icon: string; label: string }> = {
  danger: { border: "border-danger/35", chip: "bg-danger/15 text-danger", icon: "▲", label: "high" },
  warn: { border: "border-warn/35", chip: "bg-warn/15 text-warn", icon: "▲", label: "watch" },
  good: { border: "border-good/30", chip: "bg-good/15 text-good", icon: "✓", label: "win" },
  info: { border: "border-line-2", chip: "bg-line text-mut", icon: "ℹ", label: "info" },
};

export default function RecommendationCard({
  rec,
  index,
}: {
  rec: Recommendation;
  index: number;
}) {
  const s = STYLES[rec.severity];
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.3, delay: index * 0.05 }}
      className={`rounded-xl border ${s.border} bg-ink-2/40 p-4`}
    >
      <div className="flex items-start gap-3">
        <span className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${s.chip}`}>
          {s.icon} {s.label}
        </span>
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-txt">{rec.title}</div>
          <p className="mt-1 text-[13px] leading-relaxed text-mut">{rec.detail}</p>
          {rec.evidence && (
            <div className="mt-2 truncate rounded-md border border-line/70 bg-ink/60 px-2 py-1 font-mono text-[11px] text-faint">
              {rec.evidence}
            </div>
          )}
          {rec.suggestedAction && (
            <div className="mt-2 text-[12px] text-accent">→ {rec.suggestedAction}</div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

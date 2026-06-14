import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import type { RedundancyGroup } from "@/lib/types";
import { formatCount, formatMoney } from "@/lib/format";

/**
 * Surfaces context you paid to carry more than once — files re-read without an
 * edit, or identical tool outputs duplicated in the window — and what each cost.
 */
export default function RedundancyRadar({
  projectId,
  sessionId,
  onJumpToTurn,
}: {
  projectId: string;
  sessionId: string;
  onJumpToTurn?: (index: number) => void;
}) {
  const { data } = useQuery({
    queryKey: ["redundancy", projectId, sessionId],
    queryFn: () => api.redundancy(projectId, sessionId),
  });

  if (!data) {
    return <div className="h-[160px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }

  const t = data.totals;
  const clean = t.groups === 0;
  const maxWasted = data.groups[0]?.wastedTokens ?? 1;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-line bg-panel/50 p-5">
      {/* radar sweep accent */}
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full border border-danger/15" />
      <div className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full border border-danger/10" />

      <div className="mb-1 flex items-center gap-2">
        <RadarGlyph />
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Redundancy Radar
        </h2>
        <span className="text-faint">· paid more than once</span>
      </div>
      <p className="mb-4 max-w-2xl text-[12px] leading-relaxed text-faint">
        Content re-fetched after it was already in context. Each duplicate copy is
        written to cache and re-read on every later turn it survives — here’s the carry cost.
      </p>

      {clean ? (
        <div className="rounded-xl border border-good/25 bg-good/5 px-4 py-6 text-center text-sm text-good">
          ✓ No redundant context detected — nothing was carried twice.
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-3 gap-3">
            <Stat label="redundant fetches" value={String(t.redundantFetches)} accent="text-danger" />
            <Stat label="wasted tokens" value={formatCount(t.wastedTokens)} accent="text-warn" />
            <Stat label="carry cost" value={formatMoney(t.wastedCostUsd)} accent="text-danger" />
          </div>

          <div className="space-y-2.5">
            {data.groups.map((g, i) => (
              <Row key={`${g.tool}:${g.label}:${i}`} g={g} maxWasted={maxWasted} onJumpToTurn={onJumpToTurn} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Row({
  g,
  maxWasted,
  onJumpToTurn,
}: {
  g: RedundancyGroup;
  maxWasted: number;
  onJumpToTurn?: (index: number) => void;
}) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1 }}
      className="rounded-xl border border-line/70 bg-ink-2/50 p-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded bg-line px-1.5 py-0.5 font-mono text-[10px] text-mut">
            {g.tool}
          </span>
          <span className="truncate text-[13px] text-txt" title={g.target ?? g.label}>
            {g.label}
          </span>
          <span className="shrink-0 text-[11px] text-faint">
            {g.kind === "reread"
              ? `read ${g.totalCount}× · ${g.redundantCount} redundant`
              : `${g.totalCount}× identical`}
          </span>
        </div>
        <div className="flex shrink-0 items-baseline gap-3">
          <span className="tabular font-mono text-[11px] text-warn">
            {formatCount(g.wastedTokens)} wasted
          </span>
          <span className="tabular font-mono text-sm font-semibold text-danger">
            {formatMoney(g.wastedCostUsd)}
          </span>
        </div>
      </div>

      <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-danger"
          style={{ width: `${maxWasted ? (g.wastedTokens / maxWasted) * 100 : 0}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] text-faint">re-fetched at turn</span>
        {g.occurrenceTurns.slice(0, 8).map((turn, k) => (
          <button
            key={k}
            type="button"
            disabled={!onJumpToTurn}
            onClick={() => onJumpToTurn?.(turn)}
            className="rounded border border-line px-1.5 py-0.5 font-mono text-[10px] text-faint transition-colors enabled:hover:border-accent/50 enabled:hover:text-accent"
            title="jump the scrubber to this turn"
          >
            {turn + 1}
          </button>
        ))}
        {g.occurrenceTurns.length > 8 && (
          <span className="text-[10px] text-faint">+{g.occurrenceTurns.length - 8}</span>
        )}
      </div>
    </motion.div>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="rounded-lg border border-line bg-ink-2/50 px-3 py-2.5">
      <div className={`tabular font-mono text-lg font-semibold ${accent}`}>{value}</div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

function RadarGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6.5" stroke="var(--color-danger)" strokeOpacity="0.5" />
      <circle cx="8" cy="8" r="3" stroke="var(--color-danger)" strokeOpacity="0.5" />
      <path d="M8 8L13 4" stroke="var(--color-danger)" strokeWidth="1.2" />
      <circle cx="8" cy="8" r="1" fill="var(--color-danger)" />
    </svg>
  );
}

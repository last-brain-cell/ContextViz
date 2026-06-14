import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import type { MemoFile } from "@/lib/types";
import { formatCount, formatMoney } from "@/lib/format";

/**
 * Cross-session view: which files does Claude re-read across the whole project?
 * High session-spread files are prime candidates to describe in CLAUDE.md / a skill
 * so they stop being pulled in fresh every session.
 */
export default function MemoizationAdvisor({ projectId }: { projectId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["memoization", projectId],
    queryFn: () => api.memoization(projectId),
  });

  if (isLoading) {
    return <div className="mb-6 h-44 animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (!data || data.files.length === 0) return null;

  const t = data.totals;
  const maxSessions = Math.max(...data.files.map((f) => f.sessions), 1);

  return (
    <div className="mb-6 rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Memoization Advisor
        </h2>
        <span className="text-faint">· files Claude keeps re-reading across sessions</span>
        <span className="ml-auto text-[11px] text-faint">
          scanned {data.sessionsScanned} sessions
        </span>
      </div>
      <p className="mb-4 max-w-3xl text-[12px] leading-relaxed text-faint">
        Context doesn’t carry between sessions, so a file read fresh in many of them pays
        a recurring tax. The top ones are worth summarizing in{" "}
        <span className="font-mono text-mut">CLAUDE.md</span> or a skill.
      </p>

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="tokens spent reading" value={formatCount(t.totalReadTokens)} accent="text-accent" />
        <Stat label="of that, redundant" value={formatCount(t.totalRedundantTokens)} accent="text-warn" />
        <Stat label="est. read cost" value={formatMoney(t.estCostUsd)} accent="text-txt" />
      </div>

      <div className="space-y-1.5">
        {data.files.slice(0, 10).map((f, i) => (
          <Row key={f.path} f={f} maxSessions={maxSessions} index={i} />
        ))}
      </div>
    </div>
  );
}

function Row({ f, maxSessions, index }: { f: MemoFile; maxSessions: number; index: number }) {
  const hot = f.sessions >= 5;
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ delay: index * 0.02 }}
      className="flex items-center gap-3 rounded-lg border border-line/60 bg-ink-2/40 px-3 py-2"
    >
      {/* session-spread meter */}
      <div className="flex w-24 shrink-0 items-center gap-2">
        <span
          className={`tabular w-6 text-right font-mono text-sm font-semibold ${
            hot ? "text-accent" : "text-txt"
          }`}
        >
          {f.sessions}
        </span>
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <div
            className={`h-full rounded-full ${hot ? "bg-accent" : "bg-line-2"}`}
            style={{ width: `${(f.sessions / maxSessions) * 100}%` }}
          />
        </div>
      </div>

      <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-txt" title={f.path}>
        {f.label}
        <span className="ml-2 text-faint">{f.path.replace(/\/[^/]*$/, "")}</span>
      </span>

      <div className="flex shrink-0 items-baseline gap-4 text-[11px] text-mut">
        <span>
          <span className="tabular font-mono text-txt">{f.reads}</span> reads
        </span>
        <span className="tabular font-mono text-mut">{formatCount(f.tokens)} tok</span>
        {f.redundantReads > 0 && (
          <span className="tabular font-mono text-warn">{f.redundantReads} redundant</span>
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

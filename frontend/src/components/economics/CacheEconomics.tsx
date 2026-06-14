import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { formatCount, formatMoney } from "@/lib/format";
import SavingsCounter from "./SavingsCounter";
import CacheWaterfall from "./CacheWaterfall";

export default function CacheEconomics({
  projectId,
  sessionId,
}: {
  projectId: string;
  sessionId: string;
}) {
  const { data } = useQuery({
    queryKey: ["economics", projectId, sessionId],
    queryFn: () => api.economics(projectId, sessionId),
  });

  if (!data) {
    return <div className="h-[260px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Cache economics
        </h2>
        <span className="text-[11px] text-faint">what caching did for this session</span>
      </div>

      {/* hero savings */}
      <div className="mb-5 rounded-xl border border-good/25 bg-good/5 px-5 py-4">
        <div className="text-[11px] uppercase tracking-wider text-good/80">
          Saved by prompt caching
        </div>
        <div className="mt-1 flex items-baseline gap-3">
          <SavingsCounter
            value={data.savedUsd}
            prefix="$"
            className="tabular font-mono text-4xl font-semibold text-good"
          />
          <span className="text-sm text-mut">
            {data.savedPct}% off · {data.cacheHitRate}% from cache
          </span>
        </div>
        <div className="mt-1 text-xs text-faint">
          actual {formatMoney(data.totalCostUsd)} vs {formatMoney(data.costWithoutCacheUsd)}{" "}
          without caching
        </div>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-3">
        <Metric label="cache read" value={formatCount(data.tokens.cacheRead)} accent="text-good" />
        <Metric label="cache write" value={formatCount(data.tokens.cacheCreation)} accent="text-warn" />
        <Metric label="output" value={formatCount(data.tokens.output)} accent="text-txt" />
      </div>

      <div className="text-[11px] uppercase tracking-wider text-faint">
        prompt composition per turn
      </div>
      <div className="mt-2">
        <CacheWaterfall perTurn={data.perTurn} />
      </div>
    </div>
  );
}

function Metric({ label, value, accent }: { label: string; value: string; accent: string }) {
  return (
    <div className="rounded-lg border border-line bg-ink-2/50 px-3 py-2.5">
      <div className={`tabular font-mono text-lg font-semibold ${accent}`}>{value}</div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

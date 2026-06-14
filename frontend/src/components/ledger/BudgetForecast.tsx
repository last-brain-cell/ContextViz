import { useMemo, useState } from "react";
import type { Ledger } from "@/lib/types";
import { formatMoney } from "@/lib/format";

const KEY = "cv_monthly_budget";

/** Run-rate, projected month-end spend, spike alerts, and pacing vs a budget. */
export default function BudgetForecast({ days }: { days: Ledger["byDay"] }) {
  const [budget, setBudget] = useState<number>(() => Number(localStorage.getItem(KEY)) || 0);

  const f = useMemo(() => {
    if (days.length === 0) return null;
    const last7 = days.slice(-7);
    const runRate = last7.reduce((a, d) => a + d.spend, 0) / last7.length;

    const now = new Date();
    const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const mtd = days.filter((d) => d.day.startsWith(monthPrefix)).reduce((a, d) => a + d.spend, 0);
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const daysLeft = Math.max(0, daysInMonth - now.getDate());
    const projected = mtd + runRate * daysLeft;

    const last = days[days.length - 1];
    const prior = days.slice(-8, -1);
    const priorAvg = prior.length ? prior.reduce((a, d) => a + d.spend, 0) / prior.length : 0;
    const spike = priorAvg > 0 && last.spend > priorAvg * 2.5 ? last : null;
    const spikeX = spike && priorAvg ? last.spend / priorAvg : 0;

    return { runRate, mtd, projected, daysLeft, spike, spikeX };
  }, [days]);

  if (!f) return null;

  const overBudget = budget > 0 && f.projected > budget;
  const pct = budget > 0 ? Math.min(100, (f.mtd / budget) * 100) : 0;
  const projPct = budget > 0 ? (f.projected / budget) * 100 : 0;

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Budget &amp; forecast
        </h2>
        <div className="ml-auto flex items-center gap-2 text-[11px] text-faint">
          <span>monthly budget</span>
          <div className="flex items-center rounded-md border border-line bg-ink-2 px-2">
            <span className="text-mut">$</span>
            <input
              type="number"
              value={budget || ""}
              placeholder="0"
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setBudget(v);
                localStorage.setItem(KEY, String(v));
              }}
              className="w-20 bg-transparent py-1 font-mono text-[12px] text-txt outline-none"
            />
          </div>
        </div>
      </div>

      {f.spike && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-danger/30 bg-danger/5 px-3 py-2 text-[12px] text-danger">
          ⚠ Spike: {f.spike.day} spent {formatMoney(f.spike.spend)} —{" "}
          <span className="font-mono">{f.spikeX.toFixed(1)}×</span> the recent daily average.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="run-rate / day" value={formatMoney(f.runRate)} accent="text-txt" />
        <Stat label="month to date" value={formatMoney(f.mtd)} accent="text-txt" />
        <Stat
          label="projected month-end"
          value={formatMoney(f.projected)}
          accent={overBudget ? "text-danger" : "text-good"}
        />
        <Stat label="days left" value={String(f.daysLeft)} accent="text-mut" />
      </div>

      {budget > 0 && (
        <div className="mt-4">
          <div className="mb-1 flex justify-between text-[11px]">
            <span className="text-mut">
              {formatMoney(f.mtd)} of {formatMoney(budget)} used
            </span>
            <span className={overBudget ? "text-danger" : "text-good"}>
              {overBudget
                ? `projected ${(projPct - 100).toFixed(0)}% over`
                : `on track (${projPct.toFixed(0)}% of budget)`}
            </span>
          </div>
          <div className="relative h-2 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
            {/* projected marker */}
            <div
              className={`absolute top-0 h-full w-0.5 ${overBudget ? "bg-danger" : "bg-good"}`}
              style={{ left: `${Math.min(100, projPct)}%` }}
              title="projected month-end"
            />
          </div>
        </div>
      )}
    </div>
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

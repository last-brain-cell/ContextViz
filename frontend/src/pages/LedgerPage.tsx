import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import type { Ledger } from "@/lib/types";
import { api } from "@/lib/api";
import { formatCount, formatMoney } from "@/lib/format";
import { useMeasure } from "@/lib/useMeasure";
import SavingsCounter from "@/components/economics/SavingsCounter";
import BudgetForecast from "@/components/ledger/BudgetForecast";
import CodebaseGraph from "@/components/graph/CodebaseGraph";

type Tab = "overview" | "graph";

export default function LedgerPage() {
  const [tab, setTab] = useState<Tab>("overview");
  const { data, isLoading, error } = useQuery({ queryKey: ["ledger"], queryFn: api.ledger });

  return (
    <div>
      <div className="mb-5">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-txt">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-mut">
          What Claude Code cost, what caching saved, and what shipped — across every
          project and session on this machine.
        </p>
      </div>

      {/* Tab bar */}
      <div className="mb-6 flex items-center gap-1 border-b border-line">
        <PageTab active={tab === "overview"} onClick={() => setTab("overview")}>Overview</PageTab>
        <PageTab active={tab === "graph"} onClick={() => setTab("graph")}>Graph</PageTab>
      </div>

      {tab === "graph" ? (
        <CodebaseGraph
          queryKey={["graph", "all"]}
          queryFn={api.allGraph}
          title="Cross-project File Graph"
          subtitle="file co-access aggregated across every project and session"
          height={600}
        />
      ) : (
        <>
          {isLoading && <div className="h-64 animate-pulse rounded-2xl border border-line bg-panel/40" />}
          {error && (
            <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
              {(error as Error).message}
            </div>
          )}
          {data && <Ledger_ data={data} />}
        </>
      )}
    </div>
  );
}

function PageTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative px-4 py-2.5 text-sm font-medium transition-colors ${
        active ? "text-txt" : "text-mut hover:text-txt"
      }`}
    >
      {children}
      {active && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" />}
    </button>
  );
}

function Ledger_({ data }: { data: Ledger }) {
  const t = data.totals;
  return (
    <div className="space-y-5">
      {/* hero stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <HeroCard label="Total spend" accent="text-txt">
          <SavingsCounter value={t.spend} prefix="$" className="tabular font-mono text-3xl font-semibold text-txt" />
        </HeroCard>
        <HeroCard label={`Saved by caching · ${t.savedPct}%`} accent="text-good" glow>
          <SavingsCounter value={t.saved} prefix="$" className="tabular font-mono text-3xl font-semibold text-good" />
          <div className="mt-1 text-[11px] text-faint">vs {formatMoney(t.wouldBe)} uncached</div>
        </HeroCard>
        <HeroCard label="PRs shipped" accent="text-accent">
          <SavingsCounter value={t.prs} decimals={0} className="tabular font-mono text-3xl font-semibold text-accent" />
        </HeroCard>
        <HeroCard label="Cost per PR" accent="text-accent-2">
          <span className="tabular font-mono text-3xl font-semibold text-accent-2">
            {t.costPerPr != null ? formatMoney(t.costPerPr) : "—"}
          </span>
          <div className="mt-1 text-[11px] text-faint">
            {t.sessions} sessions · {t.projects} projects
          </div>
        </HeroCard>
      </div>

      <BudgetForecast days={data.byDay} />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.4fr_1fr]">
        <SpendChart days={data.byDay} />
        <ByProject rows={data.byProject} max={data.byProject[0]?.spend ?? 1} />
      </div>

      <Shipped rows={data.shipped} />
      <TopSessions rows={data.topSessions} />

      <p className="text-center text-[11px] text-faint">
        {formatCount(t.output)} output tokens · {formatCount(t.prompt)} prompt tokens processed
      </p>
    </div>
  );
}

function HeroCard({
  label,
  accent,
  glow,
  children,
}: {
  label: string;
  accent: string;
  glow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 ${
        glow ? "border-good/25 bg-good/5" : "border-line bg-panel/50"
      }`}
    >
      <div className={`text-[11px] uppercase tracking-wider ${accent} opacity-80`}>{label}</div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function SpendChart({ days }: { days: Ledger["byDay"] }) {
  const { ref, width } = useMeasure();
  const H = 200;
  const PAD = 8;
  const n = days.length;
  const max = Math.max(...days.map((d) => d.spend), 1);
  const xFor = (i: number) => (n <= 1 ? width / 2 : PAD + (i / (n - 1)) * (width - 2 * PAD));
  const yFor = (v: number) => H - 26 - (v / max) * (H - 50);

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <h2 className="mb-3 font-display text-sm font-semibold tracking-tight text-txt">Spend over time</h2>
      <div ref={ref} className="w-full">
        {width > 10 && n > 0 && (
          <svg width={width} height={H}>
            <defs>
              <linearGradient id="spendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.4" />
                <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path
              d={`M ${xFor(0)},${H - 26} ${days.map((d, i) => `L ${xFor(i)},${yFor(d.spend)}`).join(" ")} L ${xFor(n - 1)},${H - 26} Z`}
              fill="url(#spendFill)"
            />
            <polyline
              points={days.map((d, i) => `${xFor(i)},${yFor(d.spend)}`).join(" ")}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="1.5"
            />
            {days.map((d, i) => (
              <circle key={i} cx={xFor(i)} cy={yFor(d.spend)} r="2" fill="var(--color-accent)">
                <title>{`${d.day}: ${formatMoney(d.spend)} · ${d.sessions} sessions`}</title>
              </circle>
            ))}
          </svg>
        )}
      </div>
      <div className="mt-1 flex justify-between text-[10px] text-faint">
        <span>{days[0]?.day}</span>
        <span>peak {formatMoney(max)}/day</span>
        <span>{days[n - 1]?.day}</span>
      </div>
    </div>
  );
}

function ByProject({ rows, max }: { rows: Ledger["byProject"]; max: number }) {
  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <h2 className="mb-3 font-display text-sm font-semibold tracking-tight text-txt">Spend by project</h2>
      <div className="space-y-2">
        {rows.slice(0, 8).map((b) => {
          const body = (
            <>
              <div className="flex items-center justify-between text-[12px]">
                <span className="truncate text-txt">{b.label}</span>
                <span className="tabular shrink-0 font-mono text-mut">
                  {formatMoney(b.spend)}
                  {b.prs > 0 && <span className="ml-2 text-faint">{b.prs} PR</span>}
                </span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(b.spend / max) * 100}%` }} />
              </div>
            </>
          );
          return b.projectId ? (
            <Link key={b.label} to={`/project/${b.projectId}`} className="block rounded-md p-1 -m-1 transition-colors hover:bg-panel-2">
              {body}
            </Link>
          ) : (
            <div key={b.label}>{body}</div>
          );
        })}
      </div>
    </div>
  );
}

function Shipped({ rows }: { rows: Ledger["shipped"] }) {
  if (rows.length === 0) return null;
  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <h2 className="mb-3 font-display text-sm font-semibold tracking-tight text-txt">
        Shipped <span className="text-faint">· PRs and what they cost</span>
      </h2>
      <div className="overflow-hidden rounded-xl border border-line/60">
        {rows.slice(0, 15).map((p, i) => {
          const autopsy = p.projectId && p.prNumber != null;
          const inner = (
            <>
              <span className="tabular w-14 shrink-0 font-mono text-accent">#{p.prNumber ?? "—"}</span>
              <span className="min-w-0 flex-1 truncate text-mut">{p.repo ?? p.projectLabel}</span>
              {p.ms && (
                <span className="hidden shrink-0 text-[11px] text-faint sm:inline">
                  {new Date(p.ms).toLocaleDateString()}
                </span>
              )}
              <span className="w-12 shrink-0 text-right text-[11px] text-faint">{p.sessions} sess</span>
              <span className="tabular w-20 shrink-0 text-right font-mono font-semibold text-txt">
                {formatMoney(p.cost)}
              </span>
              {autopsy && <span className="shrink-0 text-faint">→</span>}
            </>
          );
          const cls = `flex items-center gap-3 px-4 py-2.5 text-[13px] transition-colors hover:bg-panel-2 ${
            i ? "border-t border-line/50" : ""
          }`;
          return autopsy ? (
            <Link key={p.prUrl} to={`/pr/${p.projectId}/${p.prNumber}`} className={cls} title="autopsy this PR">
              {inner}
            </Link>
          ) : (
            <a key={p.prUrl} href={p.prUrl} target="_blank" rel="noreferrer" className={cls}>
              {inner}
            </a>
          );
        })}
      </div>
    </div>
  );
}

function TopSessions({ rows }: { rows: Ledger["topSessions"] }) {
  if (rows.length === 0) return null;
  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <h2 className="mb-3 font-display text-sm font-semibold tracking-tight text-txt">
        Priciest sessions <span className="text-faint">· where the spend went</span>
      </h2>
      <div className="space-y-1.5">
        {rows.map((s) => {
          const inner = (
            <>
              <span className="tabular w-20 shrink-0 font-mono font-semibold text-txt">
                {formatMoney(s.cost)}
              </span>
              <span className="w-28 shrink-0 truncate text-[12px] text-accent">{s.projectLabel}</span>
              <span className="min-w-0 flex-1 truncate text-[12px] text-mut">
                {s.firstPrompt || "(no prompt)"}
              </span>
              <span className="shrink-0 text-[11px] text-faint">{s.turns} turns</span>
            </>
          );
          return s.projectId ? (
            <Link
              key={s.sessionId}
              to={`/session/${s.projectId}/${s.sessionId}`}
              className="flex items-center gap-3 rounded-lg border border-line/60 bg-ink-2/40 px-3 py-2 transition-colors hover:bg-panel-2"
            >
              {inner}
            </Link>
          ) : (
            <div key={s.sessionId} className="flex items-center gap-3 rounded-lg border border-line/60 bg-ink-2/40 px-3 py-2">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

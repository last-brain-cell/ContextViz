import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { formatCount, formatMoney } from "@/lib/format";

export default function PrAutopsyPage() {
  const { projectId = "", prNumber = "" } = useParams();
  const { data, isLoading, error } = useQuery({
    queryKey: ["prAutopsy", projectId, prNumber],
    queryFn: () => api.prAutopsy(projectId, Number(prNumber)),
    enabled: !!projectId && !!prNumber,
  });

  if (isLoading) return <div className="h-72 animate-pulse rounded-2xl border border-line bg-panel/40" />;
  if (error || !data)
    return (
      <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
        Couldn’t load this PR’s history.
      </div>
    );

  const t = data.totals;
  const date = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString() : "—");

  return (
    <div className="space-y-5">
      <div>
        <Link to="/ledger" className="text-xs text-mut hover:text-txt">← Impact Ledger</Link>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-txt">
            PR #{data.prNumber}
          </h1>
          {data.repo && <span className="font-mono text-xs text-mut">{data.repo}</span>}
          {data.prUrl && (
            <a href={data.prUrl} target="_blank" rel="noreferrer"
               className="rounded-md border border-line px-2 py-0.5 text-xs text-accent hover:border-accent/50">
              open on GitHub ↗
            </a>
          )}
        </div>
        <p className="mt-1 text-sm text-mut">
          What this feature took — reconstructed from {t.sessions} session{t.sessions > 1 ? "s" : ""} of Claude Code history.
        </p>
      </div>

      {/* hero stats */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="cost" value={formatMoney(t.cost)} accent="text-txt" big />
        <Stat label="calendar span" value={`${t.spanDays}d`} accent="text-txt" big />
        <Stat label="sessions" value={String(t.sessions)} accent="text-accent" big />
        <Stat label="files changed" value={String(t.filesChanged)} accent="text-txt" big />
        <Stat label="errors hit" value={String(t.errors)} accent={t.errors ? "text-warn" : "text-good"} big />
        <Stat label="rabbit holes" value={String(t.rabbitHoles)} accent={t.rabbitHoles ? "text-warn" : "text-good"} big />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* sessions */}
        <div className="rounded-2xl border border-line bg-panel/50 p-5">
          <h2 className="mb-3 font-display text-sm font-semibold text-txt">Contributing sessions</h2>
          <div className="space-y-2">
            {data.sessions.map((s) => (
              <Link
                key={s.sessionId}
                to={`/session/${data.projectId}/${s.sessionId}`}
                className="flex items-center gap-3 rounded-lg border border-line/60 bg-ink-2/40 px-3 py-2 transition-colors hover:bg-panel-2"
              >
                <span className="tabular w-16 shrink-0 font-mono text-sm font-semibold text-txt">
                  {formatMoney(s.cost)}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-mut">
                  {s.firstPrompt || s.sessionShort}
                </span>
                <span className="shrink-0 text-[11px] text-faint">{date(s.firstMs)}</span>
                <span className="shrink-0 text-[11px] text-faint">{s.turns}t</span>
                {s.errors > 0 && <span className="shrink-0 text-[11px] text-warn">{s.errors}err</span>}
              </Link>
            ))}
          </div>
        </div>

        {/* files */}
        <div className="rounded-2xl border border-line bg-panel/50 p-5">
          <h2 className="mb-3 font-display text-sm font-semibold text-txt">
            Files changed <span className="text-faint">+{t.added}/−{t.removed}</span>
          </h2>
          <div className="max-h-[360px] space-y-1 overflow-y-auto pr-1">
            {data.files.map((f) => (
              <div key={f.path} className="flex items-center gap-3 rounded-lg border border-line/50 bg-ink-2/30 px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-txt" title={f.path}>
                  {f.label}
                </span>
                <span className="tabular shrink-0 font-mono text-[11px] text-good">+{f.added}</span>
                <span className="tabular shrink-0 font-mono text-[11px] text-danger">−{f.removed}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <p className="text-center text-[11px] text-faint">
        {formatCount(t.turns)} turns · {date(t.firstMs)} → {date(t.lastMs)}
      </p>
    </div>
  );
}

function Stat({ label, value, accent, big }: { label: string; value: string; accent: string; big?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-panel/50 px-4 py-3">
      <div className={`tabular font-mono font-semibold ${accent} ${big ? "text-2xl" : "text-lg"}`}>{value}</div>
      <div className="mt-1 text-[10px] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

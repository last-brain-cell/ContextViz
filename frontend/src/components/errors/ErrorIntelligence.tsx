import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { ErrorGroup } from "@/lib/types";

/** Recurring errors across the project's sessions + the fix that usually followed. */
export default function ErrorIntelligence({ projectId }: { projectId: string }) {
  const { data } = useQuery({
    queryKey: ["errors", projectId],
    queryFn: () => api.errors(projectId),
  });

  if (!data) {
    return <div className="mb-6 h-40 animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (data.errors.length === 0) return null;

  return (
    <div className="mb-6 rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Error Intelligence
        </h2>
        <span className="text-faint">· what keeps breaking — and the fix that worked</span>
        <span className="ml-auto text-[11px] text-mut">
          <span className="tabular font-mono text-txt">{data.totals.recurring}</span> recurring ·{" "}
          <span className="tabular font-mono text-txt">{data.totals.occurrences}</span> hits
        </span>
      </div>
      <p className="mb-4 max-w-3xl text-[12px] leading-relaxed text-faint">
        Errors that recurred across sessions. The “usually fixed by” command is what most
        often succeeded right after — your own bug→fix history.
      </p>

      <div className="space-y-2">
        {data.errors.map((e, i) => (
          <Row key={i} e={e} />
        ))}
      </div>
    </div>
  );
}

function Row({ e }: { e: ErrorGroup }) {
  const hot = e.sessions >= 4;
  return (
    <div className="rounded-xl border border-line/60 bg-ink-2/40 p-3">
      <div className="flex items-start gap-3">
        <div className="flex shrink-0 flex-col items-center">
          <span className={`tabular font-mono text-sm font-semibold ${hot ? "text-danger" : "text-warn"}`}>
            {e.count}×
          </span>
          <span className="text-[9px] uppercase tracking-wide text-faint">{e.sessions} sess</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="shrink-0 rounded bg-line px-1.5 py-0.5 font-mono text-[10px] text-mut">
              {e.tool}
            </span>
            <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-txt" title={e.signature}>
              {e.sample}
            </code>
          </div>
          {e.topResolution && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[12px]">
              <span className="text-faint">usually fixed by</span>
              <code className="rounded bg-good/10 px-1.5 py-0.5 font-mono text-[11px] text-good">
                {e.topResolution}
              </code>
              {e.topResolutionCount > 1 && (
                <span className="text-[10px] text-faint">×{e.topResolutionCount}</span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

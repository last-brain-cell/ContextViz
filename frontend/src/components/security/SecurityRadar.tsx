import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import type { SecurityFinding } from "@/lib/types";

const SEV = {
  critical: { text: "text-danger", chip: "bg-danger/15 text-danger", ring: "var(--color-danger)" },
  high: { text: "text-warn", chip: "bg-warn/15 text-warn", ring: "var(--color-warn)" },
  medium: { text: "text-mut", chip: "bg-line text-mut", ring: "var(--color-faint)" },
} as const;

export default function SecurityRadar({ projectId }: { projectId: string }) {
  const { data } = useQuery({
    queryKey: ["security", projectId],
    queryFn: () => api.security(projectId),
  });

  if (!data) {
    return <div className="mb-6 h-40 animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }

  const t = data.totals;
  const clean = t.total === 0;
  const score = t.riskScore;
  const grade = score >= 50 ? "critical" : score >= 15 ? "high" : score > 0 ? "medium" : "clean";
  const gradeColor =
    grade === "critical" ? "text-danger" : grade === "high" ? "text-warn" : grade === "medium" ? "text-mut" : "text-good";

  return (
    <div className="mb-6 rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <ShieldGlyph danger={!clean} />
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Security &amp; Secrets Radar
        </h2>
        <span className="text-faint">· secrets exposed to the model &amp; dangerous commands</span>
        <span className={`ml-auto tabular font-mono text-sm font-semibold ${gradeColor}`}>
          risk {score}/100
        </span>
      </div>

      {clean ? (
        <div className="rounded-xl border border-good/25 bg-good/5 px-4 py-6 text-center text-sm text-good">
          ✓ No secrets or dangerous commands detected in this project’s sessions.
        </div>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="critical" value={t.critical} accent="text-danger" />
            <Stat label="high" value={t.high} accent="text-warn" />
            <Stat label="secrets exposed" value={t.secrets} accent="text-txt" />
            <Stat label="risky commands" value={t.commands} accent="text-txt" />
          </div>

          <div className="space-y-1.5">
            {data.findings.map((f, i) => (
              <Row key={i} f={f} projectId={projectId} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function Row({ f, projectId }: { f: SecurityFinding; projectId: string }) {
  const s = SEV[f.severity];
  return (
    <div className="flex items-center gap-3 rounded-lg border border-line/60 bg-ink-2/40 px-3 py-2">
      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-semibold uppercase ${s.chip}`}>
        {f.severity}
      </span>
      <span className="shrink-0 text-[10px] uppercase tracking-wide text-faint">
        {f.category === "secret" ? "🔑" : "⚠"} {f.category}
      </span>
      <span className="min-w-0 flex-1 truncate text-[13px] text-txt">
        {f.label}
        <span className="ml-2 text-faint">@ {f.where}</span>
      </span>
      {f.preview && (
        <code className="shrink-0 rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-danger">
          {f.preview}
        </code>
      )}
      {f.detail && !f.preview && (
        <code className="hidden max-w-[280px] shrink-0 truncate rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-mut sm:block">
          {f.detail}
        </code>
      )}
      <Link
        to={`/session/${projectId}/${f.sessionId}`}
        className="shrink-0 font-mono text-[11px] text-faint transition-colors hover:text-accent"
        title="open the session"
      >
        {f.sessionShort} →
      </Link>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent: string }) {
  return (
    <div className="rounded-lg border border-line bg-ink-2/50 px-3 py-2.5">
      <div className={`tabular font-mono text-lg font-semibold ${accent}`}>{value}</div>
      <div className="mt-0.5 text-[10px] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

function ShieldGlyph({ danger }: { danger: boolean }) {
  const c = danger ? "var(--color-danger)" : "var(--color-good)";
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M8 1.5l5.5 2v4c0 3.2-2.3 5.6-5.5 6.5C4.8 13.1 2.5 10.7 2.5 7.5v-4L8 1.5z" stroke={c} strokeOpacity="0.7" strokeWidth="1.2" />
      <path d={danger ? "M8 5v3.5M8 10.5v0.01" : "M5.5 8l1.8 1.8L10.5 6.5"} stroke={c} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { EvolutionStep } from "@/lib/types";
import { formatBytes } from "@/lib/format";
import DiffView from "./DiffView";

// distinct colors to tint versions by their originating session
const SESSION_COLORS = [
  "var(--color-accent)",
  "var(--color-accent-2)",
  "var(--color-good)",
  "var(--color-warn)",
  "var(--color-cat-skills)",
  "var(--color-cat-thinking)",
];

/**
 * The complete AI-edit history of one file across every session in the project —
 * stitched into a single chronological timeline, beyond any one session and git.
 */
export default function FileEvolution({ projectId }: { projectId: string }) {
  const { data: filesData } = useQuery({
    queryKey: ["evolutionFiles", projectId],
    queryFn: () => api.evolutionFiles(projectId),
  });

  const [path, setPath] = useState<string | null>(null);
  const activePath = path ?? filesData?.files[0]?.path ?? null;

  const { data: evo } = useQuery({
    queryKey: ["evolution", projectId, activePath],
    queryFn: () => api.evolution(projectId, activePath as string),
    enabled: !!activePath,
  });

  if (!filesData) {
    return <div className="mb-6 h-44 animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (filesData.files.length === 0) return null;

  return (
    <div className="mb-6 rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          File Evolution
        </h2>
        <span className="text-faint">· a file’s full history across every session</span>
        <select
          value={activePath ?? ""}
          onChange={(e) => setPath(e.target.value)}
          className="ml-auto max-w-[60%] truncate rounded-md border border-line bg-ink-2 px-2 py-1 font-mono text-[11px] text-txt"
        >
          {filesData.files.map((f) => (
            <option key={f.path} value={f.path}>
              {f.label} — {f.sessions} sessions, {f.versions} versions
            </option>
          ))}
        </select>
      </div>

      {evo && <Timeline evo={evo} projectId={projectId} />}
    </div>
  );
}

function Timeline({
  evo,
  projectId,
}: {
  evo: { timeline: EvolutionStep[]; path: string; sessions: number; totalVersions: number };
  projectId: string;
}) {
  const steps = evo.timeline;
  const sessionColor = useMemo(() => {
    const map = new Map<string, string>();
    let i = 0;
    for (const s of steps) {
      if (!map.has(s.sessionShort)) map.set(s.sessionShort, SESSION_COLORS[i++ % SESSION_COLORS.length]);
    }
    return map;
  }, [steps]);

  const [to, setTo] = useState(steps.length - 1);
  const [mode, setMode] = useState<"full" | "step">("full");
  useEffect(() => setTo(steps.length - 1), [evo.path, steps.length]);

  const toStep = steps[Math.min(to, steps.length - 1)];
  const fromIdx = mode === "full" ? 0 : Math.max(0, to - 1);
  const fromStep = steps[fromIdx];
  const showDiff = !!fromStep && !!toStep && fromIdx !== to;

  const { data: diff, isFetching } = useQuery({
    queryKey: ["evolutionDiff", projectId, fromStep?.sessionId, fromStep?.version, toStep?.sessionId, toStep?.version],
    queryFn: () => api.evolutionDiff(projectId, fromStep, toStep),
    enabled: showDiff,
  });

  const sessions = Array.from(sessionColor.entries());

  return (
    <div>
      <p className="mb-3 font-mono text-[11px] text-faint">{evo.path}</p>

      {/* session legend */}
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-mut">
        <span className="text-faint">
          {evo.totalVersions} versions · {evo.sessions} sessions:
        </span>
        {sessions.map(([s, c]) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: c }} />
            <span className="font-mono">{s}</span>
          </span>
        ))}
        <div className="ml-auto flex gap-1">
          <Toggle active={mode === "full"} onClick={() => setMode("full")}>vs first</Toggle>
          <Toggle active={mode === "step"} onClick={() => setMode("step")}>step</Toggle>
        </div>
      </div>

      {/* chronological version chips across sessions */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {steps.map((s, i) => {
          const active = i === to;
          const newSession = i === 0 || steps[i - 1].sessionShort !== s.sessionShort;
          return (
            <div key={i} className="flex items-center">
              {newSession && i > 0 && <span className="mx-1 text-faint">·</span>}
              <button
                type="button"
                onClick={() => setTo(i)}
                title={`${s.sessionShort} v${s.version} · ${formatBytes(s.bytes)}`}
                className="rounded-md border px-2 py-1 font-mono text-[11px] transition-all"
                style={{
                  borderColor: active ? sessionColor.get(s.sessionShort) : "var(--color-line)",
                  background: active ? `color-mix(in srgb, ${sessionColor.get(s.sessionShort)} 18%, transparent)` : "transparent",
                  color: active ? sessionColor.get(s.sessionShort) : "var(--color-mut)",
                }}
              >
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: sessionColor.get(s.sessionShort) }} />
                v{s.version}
              </button>
            </div>
          );
        })}
      </div>

      <DiffView
        lines={diff?.diff ?? []}
        loading={isFetching}
        empty={!showDiff}
        caption={
          fromStep && toStep
            ? `diff ${fromStep.sessionShort} v${fromStep.version} → ${toStep.sessionShort} v${toStep.version}`
            : ""
        }
      />
    </div>
  );
}

function Toggle({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors ${
        active ? "border-accent/50 bg-accent/10 text-accent" : "border-line text-mut hover:text-txt"
      }`}
    >
      {children}
    </button>
  );
}

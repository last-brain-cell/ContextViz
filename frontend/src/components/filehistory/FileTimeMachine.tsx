import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { FileChange } from "@/lib/types";
import { formatBytes } from "@/lib/format";
import DiffView from "./DiffView";

export default function FileTimeMachine({
  projectId,
  sessionId,
}: {
  projectId: string;
  sessionId: string;
}) {
  const { data } = useQuery({
    queryKey: ["filehistory", projectId, sessionId],
    queryFn: () => api.fileHistory(projectId, sessionId),
  });

  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const selected = useMemo(
    () => data?.files.find((f) => f.path === selectedPath) ?? data?.files[0] ?? null,
    [data, selectedPath],
  );

  if (!data) {
    return <div className="h-[200px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (data.files.length === 0) return null;

  const t = data.totals;
  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <ClockGlyph />
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          File Time Machine
        </h2>
        <span className="text-faint">· recover any version Claude saved</span>
        <span className="ml-auto text-[11px] text-mut">
          {t.filesTouched} files ·{" "}
          <span className="font-mono text-good">+{t.added}</span>{" "}
          <span className="font-mono text-danger">−{t.removed}</span>
        </span>
        <a
          href={`/api/projects/${projectId}/sessions/${sessionId}/filehistory/patch`}
          download
          className="rounded-md border border-line px-2 py-1 text-[11px] font-semibold text-mut transition-colors hover:border-accent/50 hover:text-accent"
          title="Download the whole session's changes as a git-style .patch"
        >
          ↓ .patch
        </a>
      </div>
      <p className="mb-4 max-w-3xl text-[12px] leading-relaxed text-faint">
        Claude backs up every file before editing it. Scrub the versions, see the exact
        diff at each step, and restore any one to disk — even content git never saw.
      </p>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[260px_1fr]">
        {/* file list */}
        <div className="max-h-[460px] space-y-1 overflow-y-auto pr-1">
          {data.files.map((f) => (
            <button
              key={f.path}
              type="button"
              onClick={() => setSelectedPath(f.path)}
              className={`block w-full rounded-lg border px-3 py-2 text-left transition-colors ${
                selected?.path === f.path
                  ? "border-accent/50 bg-panel-2"
                  : "border-line/60 bg-ink-2/40 hover:bg-panel-2/60"
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="truncate font-mono text-[12px] text-txt">{f.label}</span>
                {!f.currentExists && (
                  <span className="shrink-0 rounded bg-danger/15 px-1 text-[9px] font-semibold uppercase text-danger">
                    gone
                  </span>
                )}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[10px] text-faint">
                <span className="font-mono text-good">+{f.added}</span>
                <span className="font-mono text-danger">−{f.removed}</span>
                <span>· {f.versionCount} versions</span>
              </div>
            </button>
          ))}
        </div>

        {/* detail */}
        {selected && (
          <FileDetail key={selected.path} projectId={projectId} sessionId={sessionId} file={selected} />
        )}
      </div>
    </div>
  );
}

function FileDetail({
  projectId,
  sessionId,
  file,
}: {
  projectId: string;
  sessionId: string;
  file: FileChange;
}) {
  const versions = file.versions.map((v) => v.version);
  const first = versions[0];
  const last = versions[versions.length - 1];
  const [to, setTo] = useState(last);
  const [mode, setMode] = useState<"full" | "step">("full");
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => {
    setTo(last);
    setStatus(null);
  }, [file.path, last]);

  const from = mode === "full" ? first : Math.max(first, prevVersion(versions, to));
  const showDiff = to !== from;

  const { data: diff, isFetching } = useQuery({
    queryKey: ["filediff", projectId, sessionId, file.hash, from, to],
    queryFn: () => api.fileDiff(projectId, sessionId, file.hash, from, to),
    enabled: showDiff,
  });

  async function restore() {
    if (!window.confirm(`Restore ${file.label} to version v${to}?\n\n${file.path}\n\nThis overwrites the file on disk.`))
      return;
    try {
      const res = await api.restoreVersion(projectId, sessionId, {
        path: file.path,
        hash: file.hash,
        version: to,
      });
      setStatus(`✓ Restored v${res.version} → ${file.path} (${formatBytes(res.bytes)})`);
    } catch (e) {
      setStatus(`✗ ${(e as Error).message}`);
    }
  }

  async function copy() {
    const c = await api.fileVersionContent(projectId, sessionId, file.hash, to);
    await navigator.clipboard.writeText(c.content);
    setStatus(`✓ Copied v${to} to clipboard`);
  }

  return (
    <div className="min-w-0">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <span className="truncate font-mono text-[12px] text-mut" title={file.path}>
          {file.path}
        </span>
        <div className="ml-auto flex gap-1">
          <Toggle active={mode === "full"} onClick={() => setMode("full")}>vs original</Toggle>
          <Toggle active={mode === "step"} onClick={() => setMode("step")}>step</Toggle>
        </div>
      </div>

      {/* version timeline */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {file.versions.map((v) => (
          <button
            key={v.version}
            type="button"
            onClick={() => setTo(v.version)}
            title={`${formatBytes(v.bytes)}`}
            className={`rounded-md border px-2 py-1 font-mono text-[11px] transition-colors ${
              v.version === to
                ? "border-accent bg-accent/15 text-accent"
                : "border-line text-mut hover:border-line-2 hover:text-txt"
            }`}
          >
            v{v.version}
          </button>
        ))}
        <div className="ml-auto flex gap-1.5">
          <Action onClick={copy}>copy</Action>
          <Action onClick={restore} danger>restore</Action>
        </div>
      </div>

      {status && (
        <div className="mb-2 rounded-md border border-line bg-ink-2/60 px-2.5 py-1.5 font-mono text-[11px] text-mut">
          {status}
        </div>
      )}

      <DiffView
        lines={diff?.diff ?? []}
        loading={isFetching}
        empty={!showDiff}
        caption={`diff v${from} → v${to}`}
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

function Action({ onClick, children, danger }: { onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
        danger
          ? "border-danger/40 text-danger hover:bg-danger/10"
          : "border-line text-mut hover:border-line-2 hover:text-txt"
      }`}
    >
      {children}
    </button>
  );
}

function prevVersion(versions: number[], v: number): number {
  const idx = versions.indexOf(v);
  return idx > 0 ? versions[idx - 1] : v;
}

function ClockGlyph() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="6.5" stroke="var(--color-accent)" strokeOpacity="0.6" />
      <path d="M8 4.5V8l2.5 1.5" stroke="var(--color-accent)" strokeWidth="1.3" strokeLinecap="round" />
    </svg>
  );
}

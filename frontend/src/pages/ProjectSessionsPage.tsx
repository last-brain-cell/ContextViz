import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link, useParams } from "react-router-dom";
import { api } from "@/lib/api";
import type { SessionSummary } from "@/lib/types";
import { formatBytes, formatCount, relativeTime } from "@/lib/format";
import MemoizationAdvisor from "@/components/memoization/MemoizationAdvisor";
import FileEvolution from "@/components/filehistory/FileEvolution";
import SecurityRadar from "@/components/security/SecurityRadar";
import ErrorIntelligence from "@/components/errors/ErrorIntelligence";

export default function ProjectSessionsPage() {
  const { projectId = "" } = useParams();

  const projects = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const project = projects.data?.find((p) => p.id === projectId);

  const { data, isLoading, error } = useQuery({
    queryKey: ["sessions", projectId],
    queryFn: () => api.sessions(projectId),
    enabled: !!projectId,
  });

  return (
    <div>
      <div className="mb-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-txt">
          {project?.label ?? "Sessions"}
        </h1>
        {project && (
          <p className="mt-1 font-mono text-xs text-faint">{project.path}</p>
        )}
      </div>

      <SecurityRadar projectId={projectId} />

      <ErrorIntelligence projectId={projectId} />

      <MemoizationAdvisor projectId={projectId} />

      <FileEvolution projectId={projectId} />

      {isLoading && <div className="h-40 animate-pulse rounded-xl border border-line bg-panel/40" />}
      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Couldn’t load sessions: {(error as Error).message}
        </div>
      )}

      {data && (
        <div className="overflow-hidden rounded-xl border border-line bg-panel/50">
          {data.map((s, i) => (
            <SessionRow key={s.sessionId} session={s} projectId={projectId} index={i} />
          ))}
          {data.length === 0 && (
            <div className="px-5 py-8 text-center text-sm text-mut">No sessions found.</div>
          )}
        </div>
      )}
    </div>
  );
}

function SessionRow({
  session,
  projectId,
  index,
}: {
  session: SessionSummary;
  projectId: string;
  index: number;
}) {
  const title = (session.firstPrompt || "(no prompt)").replace(/\s+/g, " ").trim();
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25, delay: Math.min(index * 0.015, 0.3) }}
    >
      <Link
        to={`/session/${projectId}/${session.sessionId}`}
        className="group flex items-center gap-4 border-b border-line/60 px-5 py-3.5 transition-colors last:border-b-0 hover:bg-panel-2"
      >
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm text-txt">{title}</div>
          <div className="mt-1 flex items-center gap-3 text-[11px] text-faint">
            <span className="font-mono">{session.sessionId.slice(0, 8)}</span>
            {session.gitBranch && (
              <span className="rounded border border-line px-1.5 py-0.5 text-mut">
                {session.gitBranch}
              </span>
            )}
            {session.isSidechain && (
              <span className="rounded bg-accent-2/15 px-1.5 py-0.5 text-accent-2">
                sidechain
              </span>
            )}
            <span>{relativeTime(session.modified)}</span>
          </div>
        </div>

        <div className="hidden shrink-0 gap-6 text-right sm:flex">
          <Stat label="msgs" value={formatCount(session.messageCount)} />
          <Stat label="size" value={formatBytes(session.sizeBytes)} />
        </div>
        <span className="shrink-0 text-faint transition-colors group-hover:text-accent">→</span>
      </Link>
    </motion.div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="w-14">
      <div className="tabular font-mono text-sm text-txt">{value}</div>
      <div className="text-[9px] uppercase tracking-wider text-faint">{label}</div>
    </div>
  );
}

import { useState } from "react";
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
import CodebaseGraph from "@/components/graph/CodebaseGraph";

type Tab = "sessions" | "insights" | "graph";

export default function ProjectSessionsPage() {
  const { projectId = "" } = useParams();
  const [tab, setTab] = useState<Tab>("sessions");

  const projects = useQuery({ queryKey: ["projects"], queryFn: api.projects });
  const project = projects.data?.find((p) => p.id === projectId);

  const { data, isLoading, error } = useQuery({
    queryKey: ["sessions", projectId],
    queryFn: () => api.sessions(projectId),
    enabled: !!projectId,
  });

  // Lightweight signals for the Insights tab badge (same query keys as the panels,
  // so this dedupes rather than double-fetches).
  const security = useQuery({ queryKey: ["security", projectId], queryFn: () => api.security(projectId), enabled: !!projectId });
  const errors = useQuery({ queryKey: ["errors", projectId], queryFn: () => api.errors(projectId), enabled: !!projectId });
  const risk = security.data?.totals.riskScore ?? 0;
  const insightCount = (security.data?.totals.total ?? 0) + (errors.data?.totals.recurring ?? 0);

  return (
    <div>
      <div className="mb-1 flex items-center gap-2 text-xs text-faint">
        <Link to="/projects" className="hover:text-txt">Projects</Link>
        <span>/</span>
        <span className="text-mut">{project?.label ?? "…"}</span>
      </div>
      <h1 className="font-display text-2xl font-semibold tracking-tight text-txt">
        {project?.label ?? "Project"}
      </h1>
      {project && <p className="mt-0.5 font-mono text-xs text-faint">{project.path}</p>}

      {/* tab bar */}
      <div className="mt-5 flex items-center gap-1 border-b border-line">
        <PageTab active={tab === "sessions"} onClick={() => setTab("sessions")}>
          Sessions
          <Count n={data?.length} />
        </PageTab>
        <PageTab active={tab === "insights"} onClick={() => setTab("insights")}>
          Insights
          {risk > 0 ? (
            <span className={`ml-2 rounded-full px-1.5 text-[10px] font-semibold ${risk >= 50 ? "bg-danger/20 text-danger" : "bg-warn/20 text-warn"}`}>
              risk {risk}
            </span>
          ) : (
            <Count n={insightCount || undefined} />
          )}
        </PageTab>
        <PageTab active={tab === "graph"} onClick={() => setTab("graph")}>
          Graph
        </PageTab>
      </div>

      <div className="pt-5">
        {tab === "sessions" ? (
          <>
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
          </>
        ) : tab === "graph" ? (
          <CodebaseGraph
            queryKey={["graph", "project", projectId]}
            queryFn={() => api.projectGraph(projectId)}
            title="Project File Graph"
            subtitle="file co-access aggregated across all sessions"
            height={560}
          />
        ) : (
          <>
            <SecurityRadar projectId={projectId} />
            <ErrorIntelligence projectId={projectId} />
            <MemoizationAdvisor projectId={projectId} />
            <FileEvolution projectId={projectId} />
          </>
        )}
      </div>
    </div>
  );
}

function PageTab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex items-center px-4 py-2.5 text-sm font-medium transition-colors ${
        active ? "text-txt" : "text-mut hover:text-txt"
      }`}
    >
      {children}
      {active && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-accent" />}
    </button>
  );
}

function Count({ n }: { n: number | undefined }) {
  if (n == null) return null;
  return <span className="ml-2 rounded-full bg-line px-1.5 text-[10px] font-semibold text-mut">{n}</span>;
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

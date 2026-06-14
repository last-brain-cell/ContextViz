import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { Link } from "react-router-dom";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { formatCount, relativeTime } from "@/lib/format";

export default function ProjectsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ["projects"],
    queryFn: api.projects,
  });

  return (
    <div>
      <div className="mb-7">
        <h1 className="font-display text-2xl font-semibold tracking-tight text-txt">
          Projects
        </h1>
        <p className="mt-1 text-sm text-mut">
          Every local Claude Code project. Open one to x-ray its sessions and see
          what fills the context window.
        </p>
      </div>

      {isLoading && <SkeletonGrid />}
      {error && (
        <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
          Couldn’t load projects: {(error as Error).message}
        </div>
      )}

      {data && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((p, i) => (
            <ProjectCard key={p.id} project={p} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

function ProjectCard({ project, index }: { project: Project; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, delay: Math.min(index * 0.035, 0.4), ease: "easeOut" }}
    >
      <Link
        to={`/project/${project.id}`}
        className="group relative block overflow-hidden rounded-xl border border-line bg-panel/60 p-5 transition-all hover:border-accent/40 hover:bg-panel"
      >
        <div className="pointer-events-none absolute inset-x-0 -top-px h-px bg-gradient-to-r from-transparent via-accent/50 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />

        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="truncate font-display text-[15px] font-semibold text-txt">
              {project.label}
            </div>
            <div className="mt-1 truncate font-mono text-[11px] text-faint" title={project.path}>
              {project.path}
            </div>
          </div>
          <div className="shrink-0 rounded-lg border border-line-2 bg-ink-2 px-2.5 py-1 text-right">
            <div className="tabular font-mono text-lg font-semibold leading-none text-accent">
              {formatCount(project.sessionCount)}
            </div>
            <div className="mt-1 text-[9px] uppercase tracking-wider text-faint">
              sessions
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between text-[11px] text-mut">
          <span>updated {relativeTime(project.lastModified)}</span>
          <span className="text-faint transition-colors group-hover:text-accent">
            x-ray →
          </span>
        </div>
      </Link>
    </motion.div>
  );
}

function SkeletonGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 9 }).map((_, i) => (
        <div
          key={i}
          className="h-[132px] animate-pulse rounded-xl border border-line bg-panel/40"
        />
      ))}
    </div>
  );
}

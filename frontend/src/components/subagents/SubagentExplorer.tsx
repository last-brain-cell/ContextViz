import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { api } from "@/lib/api";
import type { Subagent } from "@/lib/types";
import { formatCount, formatDuration, formatMoney } from "@/lib/format";

/** Surfaces the cost of spawned subagents — work the main transcript hides. */
export default function SubagentExplorer({
  projectId,
  sessionId,
}: {
  projectId: string;
  sessionId: string;
}) {
  const { data } = useQuery({
    queryKey: ["subagents", projectId, sessionId],
    queryFn: () => api.subagents(projectId, sessionId),
  });

  if (!data) {
    return <div className="h-[180px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (data.totals.count === 0) return null; // nothing to show for sessions without subagents

  const t = data.totals;
  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Subagents <span className="text-faint">· hidden cost</span>
        </h2>
        <div className="flex gap-4 text-[11px] text-mut">
          <span>
            <span className="tabular font-mono text-txt">{t.count}</span> agents
          </span>
          <span>
            <span className="tabular font-mono text-accent-2">{formatMoney(t.costUsd)}</span> spent
          </span>
          <span>
            <span className="tabular font-mono text-txt">{t.toolCalls}</span> tool calls
          </span>
        </div>
      </div>

      <p className="mb-4 text-[12px] leading-relaxed text-faint">
        These ran as separate sessions; the main transcript only saw their summaries.
      </p>

      <div className="space-y-2.5">
        {data.subagents.map((a, i) => (
          <SubagentRow key={a.agentId} agent={a} index={i} maxCost={data.subagents[0].costUsd} />
        ))}
      </div>
    </div>
  );
}

function SubagentRow({
  agent,
  index,
  maxCost,
}: {
  agent: Subagent;
  index: number;
  maxCost: number;
}) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ delay: index * 0.04 }}
      className="rounded-xl border border-line/70 bg-ink-2/50 p-3.5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded-md bg-accent-2/15 px-2 py-0.5 text-[11px] font-semibold text-accent-2">
            {agent.agentType}
          </span>
          <span className="truncate text-[13px] text-txt">
            {agent.description || "(no description)"}
          </span>
        </div>
        <span className="tabular shrink-0 font-mono text-sm font-semibold text-accent-2">
          {formatMoney(agent.costUsd)}
        </span>
      </div>

      {/* cost bar */}
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-line">
        <div
          className="h-full rounded-full bg-accent-2"
          style={{ width: `${maxCost ? (agent.costUsd / maxCost) * 100 : 0}%` }}
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-mut">
        {agent.model && (
          <span className="font-mono text-faint">{agent.model}</span>
        )}
        <span>peak <span className="tabular text-txt">{formatCount(agent.peakContext)}</span></span>
        <span>out <span className="tabular text-txt">{formatCount(agent.outputTokens)}</span></span>
        <span>{agent.toolCalls} tools</span>
        <span>{agent.turnCount} turns</span>
        {agent.durationMs > 0 && <span>{formatDuration(agent.durationMs)}</span>}
      </div>
    </motion.div>
  );
}

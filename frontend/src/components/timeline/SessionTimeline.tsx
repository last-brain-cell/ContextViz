import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import type { TimelineEvent } from "@/lib/types";
import { toolColor } from "@/theme/toolColors";
import { formatDuration } from "@/lib/format";

export default function SessionTimeline({
  projectId,
  sessionId,
}: {
  projectId: string;
  sessionId: string;
}) {
  const { data } = useQuery({
    queryKey: ["timeline", projectId, sessionId],
    queryFn: () => api.timeline(projectId, sessionId),
  });
  const [hover, setHover] = useState<TimelineEvent | null>(null);

  // Width weight per event: compressed by sqrt so a 10-min call doesn't swamp a
  // 0.1s one, but longer calls still read as longer.
  const weights = useMemo(() => {
    if (!data) return [];
    return data.events.map((e) => Math.sqrt(Math.max(400, Math.min(e.durationMs, 180_000))));
  }, [data]);

  // Which events sit inside an "exploration" rabbit hole (for the overline).
  const holeMembers = useMemo(() => {
    const set = new Set<number>();
    data?.rabbitHoles.forEach((h) => {
      if (h.explore) for (let i = h.startIndex; i <= h.endIndex; i++) set.add(i);
    });
    return set;
  }, [data]);

  if (!data) {
    return <div className="h-[150px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }

  const shown = hover;
  const sortedTools = Object.entries(data.toolCounts).sort((a, b) => b[1] - a[1]);

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Tool timeline
        </h2>
        <div className="flex gap-4 text-[11px] text-mut">
          <span>
            <span className="tabular font-mono text-txt">{data.events.length}</span> calls
          </span>
          <span>
            <span className="tabular font-mono text-txt">{formatDuration(data.totalToolMs)}</span>{" "}
            in tools
          </span>
          <span>
            <span className="tabular font-mono text-txt">{formatDuration(data.spanMs)}</span> span
          </span>
        </div>
      </div>

      {/* detail line (reserves height so layout doesn't jump) */}
      <div className="mb-2 h-5 text-xs">
        {shown ? (
          <span className="text-mut">
            <span className="font-semibold" style={{ color: toolColor(shown.tool) }}>
              {shown.tool}
            </span>
            {shown.target && <span className="font-mono text-faint"> · {shown.target}</span>}
            <span className="tabular ml-2 font-mono text-txt">{formatDuration(shown.durationMs)}</span>
            {shown.isError && <span className="ml-2 text-danger">error</span>}
          </span>
        ) : (
          <span className="text-faint">hover a call · colored streaks are rabbit holes</span>
        )}
      </div>

      {/* flame strip */}
      <div className="flex h-12 w-full gap-px overflow-hidden rounded-lg" onMouseLeave={() => setHover(null)}>
        {data.events.map((e, i) => (
          <div
            key={e.index}
            className="group relative h-full min-w-[3px] cursor-pointer transition-opacity"
            style={{
              flexGrow: weights[i],
              flexBasis: 0,
              background: toolColor(e.tool),
              opacity: hover && hover.index !== e.index ? 0.45 : 1,
            }}
            onMouseEnter={() => setHover(e)}
          >
            {e.isError && <span className="absolute inset-x-0 top-0 h-1 bg-danger" />}
            {holeMembers.has(i) && (
              <span className="absolute inset-x-0 bottom-0 h-1 bg-white/70" />
            )}
          </div>
        ))}
      </div>

      {/* rabbit-hole chips */}
      {data.rabbitHoles.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {data.rabbitHoles.map((h, i) => (
            <span
              key={i}
              className={`rounded-md border px-2 py-0.5 text-[11px] ${
                h.explore ? "border-warn/40 text-warn" : "border-line text-mut"
              }`}
              title={`indices ${h.startIndex}–${h.endIndex}`}
            >
              {h.count}× {h.tool} · {formatDuration(h.totalMs)}
            </span>
          ))}
        </div>
      )}

      {/* tool legend */}
      <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line/60 pt-3 text-[11px] text-mut">
        {sortedTools.map(([tool, count]) => (
          <span key={tool} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: toolColor(tool) }} />
            {tool} <span className="tabular text-faint">{count}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

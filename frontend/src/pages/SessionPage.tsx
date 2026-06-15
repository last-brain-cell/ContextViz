import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { api } from "@/lib/api";
import { useLiveSession } from "@/lib/useLiveSession";
import ContextScrubber from "@/components/xray/ContextScrubber";
import ContextXray from "@/components/xray/ContextXray";
import CacheEconomics from "@/components/economics/CacheEconomics";
import RecommendationsPanel from "@/components/recommendations/RecommendationsPanel";
import SessionTimeline from "@/components/timeline/SessionTimeline";
import SubagentExplorer from "@/components/subagents/SubagentExplorer";
import RedundancyRadar from "@/components/redundancy/RedundancyRadar";
import FileTimeMachine from "@/components/filehistory/FileTimeMachine";
import CodebaseGraph from "@/components/graph/CodebaseGraph";

/** The Phase 1 hero: scrub the session and x-ray the context window at each turn. */
export default function SessionPage() {
  const { projectId = "", sessionId = "" } = useParams();
  const [index, setIndex] = useState<number | null>(null);
  const [live, setLive] = useState(false);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["sessionDetail", projectId, sessionId],
    queryFn: () => api.sessionDetail(projectId, sessionId),
    enabled: !!projectId && !!sessionId,
  });

  const { connected, tick } = useLiveSession(projectId, sessionId, live);

  // In live mode, follow the newest turn as fresh data streams in.
  useEffect(() => {
    if (live && data && data.stops.length > 0) setIndex(data.stops.length - 1);
  }, [live, tick, data]);

  // Default the playhead to the peak-context turn — the most interesting moment.
  useEffect(() => {
    if (data && index === null) {
      const peakIdx = data.stops.reduce(
        (best, s, i) => (s.total > data.stops[best].total ? i : best),
        0,
      );
      setIndex(peakIdx);
    }
  }, [data, index]);

  if (isLoading) {
    return <div className="h-[520px] animate-pulse rounded-2xl border border-line bg-panel/40" />;
  }
  if (isError || !data) {
    return (
      <div className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">
        Couldn’t load this session.
      </div>
    );
  }
  if (data.stops.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-2 bg-panel/40 px-6 py-16 text-center text-sm text-mut">
        No assistant turns with usage data in this session.
      </div>
    );
  }

  const sel = index ?? 0;
  const stop = data.stops[sel];
  const title = data.title || stop.label || "Session";

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-display text-xl font-semibold tracking-tight text-txt">
            {title}
          </h1>
          {data.models.map((m) => (
            <span
              key={m}
              className="rounded-md border border-line bg-ink-2 px-2 py-0.5 font-mono text-[11px] text-accent"
            >
              {m}
            </span>
          ))}
          <button
            type="button"
            onClick={() => setLive((v) => !v)}
            className={`ml-1 flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
              live
                ? "border-good/50 bg-good/10 text-good"
                : "border-line text-mut hover:border-line-2 hover:text-txt"
            }`}
            title="Live-tail this session — the X-ray refreshes as the transcript grows"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                live && connected ? "animate-pulse bg-good shadow-[0_0_8px] shadow-good" : "bg-faint"
              }`}
            />
            {live ? (connected ? "LIVE" : "connecting…") : "Go live"}
          </button>
        </div>
        <p className="mt-1 text-xs text-mut">
          {data.turnCount} turns · peak {data.peakTotal.toLocaleString()} tokens ·{" "}
          <span className="font-mono">{sessionId.slice(0, 8)}</span>
        </p>
      </div>

      {/* Current turn context label */}
      <div className="rounded-xl border border-line bg-ink-2/50 px-4 py-3">
        <div className="text-[10px] uppercase tracking-wider text-faint">
          turn {sel + 1} prompt
        </div>
        <div className="mt-0.5 line-clamp-2 text-sm text-txt">
          {stop.label || <span className="text-faint">— continued tool loop —</span>}
        </div>
      </div>

      <ContextScrubber
        stops={data.stops}
        selectedIndex={sel}
        contextWindow={data.contextWindow}
        onSelect={setIndex}
      />

      <ContextXray
        projectId={projectId}
        sessionId={sessionId}
        leaf={stop.uuid}
        fallbackWindow={data.contextWindow}
        onJumpToTurn={setIndex}
      />

      <RedundancyRadar
        projectId={projectId}
        sessionId={sessionId}
        onJumpToTurn={setIndex}
      />

      <SessionTimeline projectId={projectId} sessionId={sessionId} />

      <SubagentExplorer projectId={projectId} sessionId={sessionId} />

      <FileTimeMachine projectId={projectId} sessionId={sessionId} />

      <CodebaseGraph
        queryKey={["graph", "session", projectId, sessionId]}
        queryFn={() => api.graph(projectId, sessionId)}
        title="File Access Graph"
        subtitle={`files Claude touched this session`}
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <RecommendationsPanel projectId={projectId} sessionId={sessionId} />
        <CacheEconomics projectId={projectId} sessionId={sessionId} />
      </div>
    </div>
  );
}

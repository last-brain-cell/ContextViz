import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import RecommendationCard from "./RecommendationCard";

export default function RecommendationsPanel({
  projectId,
  sessionId,
}: {
  projectId: string;
  sessionId: string;
}) {
  const { data } = useQuery({
    queryKey: ["recommendations", projectId, sessionId],
    queryFn: () => api.recommendations(projectId, sessionId),
  });

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-4 flex items-center gap-2">
        <h2 className="font-display text-sm font-semibold tracking-tight text-txt">
          Recommendations
        </h2>
        <span className="rounded-full bg-accent/15 px-1.5 text-[11px] font-semibold text-accent">
          {data?.recommendations.length ?? 0}
        </span>
      </div>

      {!data ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl border border-line bg-ink-2/40" />
          ))}
        </div>
      ) : data.recommendations.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line-2 bg-ink-2/30 px-4 py-8 text-center text-sm text-mut">
          Nothing flagged — this session’s context is healthy.
        </div>
      ) : (
        <div className="space-y-3">
          {data.recommendations.map((rec, i) => (
            <RecommendationCard key={rec.id} rec={rec} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

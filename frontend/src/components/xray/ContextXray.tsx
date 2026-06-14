import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import XrayStackedBar from "./XrayStackedBar";
import XrayTreemap from "./XrayTreemap";
import XrayBreakdown from "./XrayBreakdown";

interface Props {
  projectId: string;
  sessionId: string;
  leaf: string;
  fallbackWindow: number;
  onJumpToTurn?: (index: number) => void;
}

export default function ContextXray({
  projectId,
  sessionId,
  leaf,
  fallbackWindow,
  onJumpToTurn,
}: Props) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [drill, setDrill] = useState<string | null>(null);

  // Reset the drill-down whenever we scrub to a different turn.
  useEffect(() => setDrill(null), [leaf]);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["context", projectId, sessionId, leaf],
    queryFn: () => api.context(projectId, sessionId, leaf),
    placeholderData: (prev) => prev, // keep the old x-ray visible while scrubbing
  });

  const breakdown = data;
  const total = breakdown?.total ?? 0;
  const win = breakdown?.contextWindow ?? fallbackWindow;

  return (
    <div className="rounded-2xl border border-line bg-panel/50 p-5">
      <div className="mb-5">
        <XrayStackedBar
          categories={breakdown?.categories ?? []}
          total={total}
          contextWindow={win}
          hovered={hovered}
          onHover={setHovered}
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="relative h-[400px] rounded-xl border border-line/70 bg-ink-2/40 p-2">
          {breakdown && (
            <XrayTreemap
              categories={breakdown.categories}
              hovered={hovered}
              drill={drill}
              onHover={setHovered}
              onDrill={setDrill}
            />
          )}
          {isLoading && !breakdown && <CenterNote text="reconstructing context…" />}
          {isError && <CenterNote text="couldn’t reconstruct this turn" />}
        </div>

        <div className="max-h-[400px] overflow-y-auto pr-1">
          {breakdown && (
            <XrayBreakdown
              categories={breakdown.categories}
              total={total}
              hovered={hovered}
              drill={drill}
              onHover={setHovered}
              onDrill={setDrill}
              onJumpToTurn={onJumpToTurn}
            />
          )}
        </div>
      </div>

      {breakdown && (
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-line/60 pt-3 text-[11px] text-faint">
          <span>
            cache read{" "}
            <span className="tabular font-mono text-good">
              {breakdown.exact.cacheRead.toLocaleString()}
            </span>
          </span>
          <span>
            cache write{" "}
            <span className="tabular font-mono text-warn">
              {breakdown.exact.cacheCreation.toLocaleString()}
            </span>
          </span>
          <span>
            fresh input{" "}
            <span className="tabular font-mono text-mut">
              {breakdown.exact.inputTokens.toLocaleString()}
            </span>
          </span>
          <span className="ml-auto">
            {breakdown.usingTiktoken ? "tiktoken estimate" : "char estimate"}
          </span>
        </div>
      )}
    </div>
  );
}

function CenterNote({ text }: { text: string }) {
  return (
    <div className="absolute inset-0 flex items-center justify-center text-sm text-faint">
      {text}
    </div>
  );
}

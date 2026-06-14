import { useCallback, useRef } from "react";
import type { Stop } from "@/lib/types";
import { useMeasure } from "@/lib/useMeasure";
import { formatCount } from "@/lib/format";

interface Props {
  stops: Stop[];
  selectedIndex: number;
  contextWindow: number;
  onSelect: (index: number) => void;
}

const H = 88;
const PAD = 6;

/**
 * Drag across the session and watch the window fill up. An area chart of the
 * exact context total per turn, with a draggable playhead that drives the X-ray.
 */
export default function ContextScrubber({
  stops,
  selectedIndex,
  contextWindow,
  onSelect,
}: Props) {
  const { ref, width } = useMeasure();
  const dragging = useRef(false);

  const n = stops.length;
  const peak = Math.max(...stops.map((s) => s.total), 1);
  const yMax = Math.max(peak * 1.12, contextWindow * 0.15);

  const xFor = (i: number) => (n <= 1 ? width / 2 : PAD + (i / (n - 1)) * (width - 2 * PAD));
  const yFor = (v: number) => H - PAD - (v / yMax) * (H - 2 * PAD);

  const pick = useCallback(
    (clientX: number, el: SVGSVGElement) => {
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const frac = (x - PAD) / Math.max(1, width - 2 * PAD);
      const idx = Math.round(frac * (n - 1));
      onSelect(Math.max(0, Math.min(n - 1, idx)));
    },
    [width, n, onSelect],
  );

  if (width < 10) return <div ref={ref} className="h-[88px] w-full" />;

  const linePts = stops.map((s, i) => `${xFor(i)},${yFor(s.total)}`).join(" ");
  const areaPath = `M ${xFor(0)},${H - PAD} L ${linePts.split(" ").join(" L ")} L ${xFor(n - 1)},${H - PAD} Z`;
  const sel = stops[selectedIndex];
  const selX = xFor(selectedIndex);

  return (
    <div ref={ref} className="w-full select-none">
      <svg
        width={width}
        height={H}
        className="cursor-ew-resize touch-none"
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as Element).setPointerCapture?.(e.pointerId);
          pick(e.clientX, e.currentTarget);
        }}
        onPointerMove={(e) => dragging.current && pick(e.clientX, e.currentTarget)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <defs>
          <linearGradient id="scrubFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" stopOpacity="0.42" />
            <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        <path d={areaPath} fill="url(#scrubFill)" />
        <polyline
          points={linePts}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />

        {/* playhead */}
        <line x1={selX} y1={PAD - 4} x2={selX} y2={H - PAD} stroke="var(--color-txt)" strokeWidth="1" strokeOpacity="0.55" />
        <circle cx={selX} cy={yFor(sel.total)} r="5" fill="var(--color-txt)" stroke="var(--color-ink)" strokeWidth="2" />
      </svg>

      <div className="mt-1 flex items-center justify-between text-[10px] text-faint">
        <span>turn 1</span>
        <span className="tabular font-mono text-mut">
          turn {selectedIndex + 1} / {n} · {formatCount(sel.total)} tokens
        </span>
        <span>turn {n}</span>
      </div>
    </div>
  );
}

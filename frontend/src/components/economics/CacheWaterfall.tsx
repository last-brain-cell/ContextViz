import type { EconomicsTurn } from "@/lib/types";
import { useMeasure } from "@/lib/useMeasure";

const H = 120;
const PAD = 4;

const LAYERS: { key: keyof EconomicsTurn; color: string; label: string }[] = [
  { key: "cacheRead", color: "var(--color-good)", label: "cache read (0.1×)" },
  { key: "cacheCreation", color: "var(--color-warn)", label: "cache write" },
  { key: "freshInput", color: "var(--color-faint)", label: "fresh input" },
];

/** Per-turn stacked composition of the prompt: cache read vs write vs fresh input.
 *  A wall of green = caching is doing its job. */
export default function CacheWaterfall({ perTurn }: { perTurn: EconomicsTurn[] }) {
  const { ref, width } = useMeasure();
  const n = perTurn.length;

  const max = Math.max(
    ...perTurn.map((t) => t.cacheRead + t.cacheCreation + t.freshInput),
    1,
  );
  const bw = n > 0 ? Math.max(1, (width - 2 * PAD) / n - 1) : 0;

  return (
    <div>
      <div ref={ref} className="w-full">
        {width > 10 && (
          <svg width={width} height={H}>
            {perTurn.map((t, i) => {
              const x = PAD + i * ((width - 2 * PAD) / n);
              let y = H;
              return (
                <g key={i}>
                  {LAYERS.map((layer) => {
                    const val = t[layer.key] as number;
                    const h = (val / max) * (H - PAD);
                    y -= h;
                    return (
                      <rect
                        key={layer.key}
                        x={x}
                        y={y}
                        width={bw}
                        height={Math.max(0, h)}
                        fill={layer.color}
                      >
                        <title>{`turn ${i + 1}: ${layer.label} ${val.toLocaleString()}`}</title>
                      </rect>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-mut">
        {LAYERS.map((l) => (
          <span key={l.key} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-sm" style={{ background: l.color }} />
            {l.label}
          </span>
        ))}
      </div>
    </div>
  );
}

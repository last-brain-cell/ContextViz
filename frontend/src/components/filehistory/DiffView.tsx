/** Shared unified-diff renderer with add/remove coloring. */
export default function DiffView({
  lines,
  loading,
  empty,
  caption,
}: {
  lines: string[];
  loading: boolean;
  empty: boolean;
  caption: string;
}) {
  const capped = lines.slice(0, 800);
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-[#0b0d11]">
      <div className="flex items-center justify-between border-b border-line/70 px-3 py-1.5 text-[10px] text-faint">
        <span className="font-mono">{caption}</span>
        {loading && <span>loading…</span>}
      </div>
      <div className="max-h-[420px] overflow-auto py-1 font-mono text-[11px] leading-[1.5]">
        {empty ? (
          <div className="px-3 py-6 text-center text-faint">select two different versions</div>
        ) : (
          capped.map((ln, i) => <DiffLine key={i} line={ln} />)
        )}
        {lines.length > capped.length && (
          <div className="px-3 py-2 text-faint">… {lines.length - capped.length} more lines</div>
        )}
      </div>
    </div>
  );
}

function DiffLine({ line }: { line: string }) {
  let cls = "text-mut";
  let bg = "";
  if (line.startsWith("@@")) cls = "text-accent-2";
  else if (line.startsWith("+++") || line.startsWith("---")) cls = "text-faint";
  else if (line.startsWith("+")) {
    cls = "text-good";
    bg = "bg-good/8";
  } else if (line.startsWith("-")) {
    cls = "text-danger";
    bg = "bg-danger/8";
  }
  return (
    <div className={`whitespace-pre px-3 ${bg}`}>
      <span className={cls}>{line || " "}</span>
    </div>
  );
}

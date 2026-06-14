import { useLayoutEffect, useRef, useState } from "react";

/** Track an element's content-box size. Measures synchronously on first layout
 *  (so SVG/treemap have dimensions on the very first paint) and keeps up to date
 *  with a ResizeObserver thereafter. */
export function useMeasure<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const measure = () => {
      const r = el.getBoundingClientRect();
      setSize((prev) =>
        prev.width === r.width && prev.height === r.height
          ? prev
          : { width: r.width, height: r.height },
      );
    };

    measure(); // immediate, doesn't wait for an observer callback
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return { ref, ...size };
}

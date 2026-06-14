import { useEffect, useState } from "react";

interface Props {
  value: number;
  prefix?: string;
  decimals?: number;
  className?: string;
}

/** Animated count-up to a number. Uses a stepped timer (not requestAnimationFrame)
 *  so it settles deterministically and survives headless capture. */
export default function SavingsCounter({ value, prefix = "", decimals = 2, className }: Props) {
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const steps = 26;
    let frame = 0;
    setDisplay(0);
    const id = setInterval(() => {
      frame += 1;
      const t = frame / steps;
      const eased = 1 - Math.pow(1 - t, 3);
      if (frame >= steps) {
        setDisplay(value);
        clearInterval(id);
      } else {
        setDisplay(value * eased);
      }
    }, 1000 / steps);
    return () => clearInterval(id);
  }, [value]);

  return (
    <span className={className}>
      {prefix}
      {display.toLocaleString(undefined, {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
    </span>
  );
}

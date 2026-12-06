"use client";
import { useEffect, useRef } from "react";

// Poll `fn` on an interval. A failed poll (network blip) must never surface
// as an unhandled rejection or kill the interval — the next tick retries.
export function usePoll(fn: () => void | Promise<unknown>, ms: number) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    const id = setInterval(() => {
      try {
        const r = ref.current();
        if (r instanceof Promise) r.catch(() => { /* keep polling */ });
      } catch { /* keep polling */ }
    }, ms);
    return () => clearInterval(id);
  }, [ms]);
}

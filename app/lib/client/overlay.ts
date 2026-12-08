"use client";
import { useEffect, useSyncExternalStore } from "react";

/* Shared "an overlay is open" signal for the guest-facing surfaces.
   Every sheet on those surfaces is the app's shared vaul Drawer, and
   the Drawer's root wrapper registers itself here while open (the
   website checkout flow — a full-screen step flow rather than a
   sheet — registers its state too). Consumers like the floating Ask
   button read useAnyOverlayOpen() and stay out of the way until the
   LAST overlay closes: the count, not a boolean, is what makes
   stacked/nested sheets behave. */
let openCount = 0;
const listeners = new Set<() => void>();

function emit() { for (const l of listeners) l(); }
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
function getSnapshot() { return openCount > 0; }

/** Register one overlay for as long as `active` is true. */
export function useOverlayOpen(active: boolean) {
  useEffect(() => {
    if (!active) return;
    openCount += 1; emit();
    return () => { openCount -= 1; emit(); };
  }, [active]);
}

/** True while at least one registered overlay is open. */
export function useAnyOverlayOpen(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

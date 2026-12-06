"use client";
import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { loadQueue, flushQueue } from "@/lib/client/offline";
import { notifySuccess } from "@/components/shared/notify";

export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); setCount(loadQueue().length); };
    update();
    const flush = async () => {
      update();
      const { attempted, remaining } = await flushQueue();
      setCount(remaining);
      if (attempted > 0 && remaining === 0) notifySuccess("Back online — queued changes synced", "queue-synced");
    };
    window.addEventListener("online", flush);
    window.addEventListener("offline", update);
    // Also retry the flush on a timer: an entry that failed replay used to
    // sit in the queue until the next offline→online transition.
    const id = setInterval(() => { update(); flush(); }, 5000);
    return () => { window.removeEventListener("online", flush); window.removeEventListener("offline", update); clearInterval(id); };
  }, []);
  if (online && count === 0) return null;
  return (
    <div className="sticky top-0 z-40 bg-amber-100 text-amber-900 text-sm px-4 py-2.5 border-b border-amber-200 flex items-center gap-2">
      <WifiOff className="w-4 h-4" />
      <span>{online ? `Back online — ${count} queued change${count === 1 ? "" : "s"} syncing…` : `Offline — changes will sync when you reconnect${count ? ` (${count} queued)` : ""}`}</span>
    </div>
  );
}

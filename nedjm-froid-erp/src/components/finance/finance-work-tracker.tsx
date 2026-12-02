"use client";

import { useEffect } from "react";
import { pingFinanceWork } from "@/lib/actions/finance-activity";
import type { FinanceWorkModule } from "@/lib/finance/work-activity";

const HEARTBEAT_MS = 60_000;

/**
 * Marks presence on a finance module while the page is visible.
 * Duration = time between first ping and last successful heartbeat (server-side).
 */
export function FinanceWorkTracker({ module }: { module: FinanceWorkModule }) {
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setInterval> | null = null;

    const beat = () => {
      if (cancelled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void pingFinanceWork(module);
    };

    beat();
    timer = setInterval(beat, HEARTBEAT_MS);

    const onVis = () => {
      if (document.visibilityState === "visible") beat();
    };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [module]);

  return null;
}

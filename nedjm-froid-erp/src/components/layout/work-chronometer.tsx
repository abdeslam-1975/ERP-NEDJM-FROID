"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Timer } from "lucide-react";
import { addWorkClockSeconds, getMyWorkClock } from "@/lib/actions/work-clock";
import {
  WORK_CLOCK_FLUSH_MS,
  algiersDateIso,
  createWorkClock,
  formatChronometer,
  moduleFromPath,
  noteWorkInteraction,
  setWorkClockModule,
  takePendingSeconds,
  tickWorkClock,
  type WorkClockState,
} from "@/lib/work-clock/engine";

function envNow() {
  return {
    visible: document.visibilityState === "visible",
    focused: document.hasFocus(),
  };
}

/**
 * Live chronometer of real work time for the signed-in employee.
 * Idle time, a hidden tab, and an unfocused window are not counted.
 */
export function WorkChronometer() {
  const pathname = usePathname();
  const [seconds, setSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const stateRef = useRef<WorkClockState>(createWorkClock(moduleFromPath(pathname)));
  const baseRef = useRef(0);
  const dayRef = useRef(algiersDateIso());
  const pathRef = useRef(pathname);

  useEffect(() => {
    pathRef.current = pathname;
    stateRef.current = setWorkClockModule(stateRef.current, moduleFromPath(pathname));
  }, [pathname]);

  useEffect(() => {
    let cancelled = false;
    let flushTimer: ReturnType<typeof setInterval> | null = null;
    let tickTimer: ReturnType<typeof setInterval> | null = null;
    let lastFlush = Date.now();

    const publish = () => {
      const local = Math.floor(stateRef.current.activeMs / 1000);
      setSeconds(baseRef.current + local);
      setRunning(stateRef.current.running);
    };

    const flush = async () => {
      const taken = takePendingSeconds(stateRef.current);
      stateRef.current = taken.state;
      if (taken.slices.length === 0) return;
      for (const slice of taken.slices) {
        await addWorkClockSeconds(slice.seconds, slice.module);
        if (cancelled) return;
      }
      lastFlush = Date.now();
      if (!cancelled) publish();
    };

    const mark = () => {
      stateRef.current = noteWorkInteraction(stateRef.current, Date.now());
    };

    const onTick = () => {
      const today = algiersDateIso();
      if (today !== dayRef.current) {
        dayRef.current = today;
        baseRef.current = 0;
        stateRef.current = createWorkClock(moduleFromPath(pathRef.current));
        void getMyWorkClock().then((result) => {
          if (!cancelled && result.ok) {
            baseRef.current = result.data.activeSeconds;
            publish();
          }
        });
      }
      stateRef.current = setWorkClockModule(stateRef.current, moduleFromPath(pathRef.current));
      stateRef.current = tickWorkClock(stateRef.current, Date.now(), envNow());
      publish();
      if (Date.now() - lastFlush >= WORK_CLOCK_FLUSH_MS) void flush();
    };

    void getMyWorkClock().then((result) => {
      if (!cancelled && result.ok) {
        baseRef.current = result.data.activeSeconds;
        dayRef.current = result.data.workDate || algiersDateIso();
        publish();
      }
    });

    const events: (keyof WindowEventMap)[] = [
      "pointerdown",
      "pointermove",
      "keydown",
      "wheel",
      "touchstart",
      "input",
    ];
    for (const name of events) window.addEventListener(name, mark, { capture: true, passive: true });
    document.addEventListener("scroll", mark, { capture: true, passive: true });

    const onVis = () => {
      stateRef.current = tickWorkClock(stateRef.current, Date.now(), envNow());
      publish();
      if (document.visibilityState === "hidden") void flush();
    };
    const onBlur = () => {
      stateRef.current = tickWorkClock(stateRef.current, Date.now(), envNow());
      publish();
      void flush();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("blur", onBlur);
    window.addEventListener("pagehide", onBlur);

    tickTimer = setInterval(onTick, 250);
    flushTimer = setInterval(() => void flush(), WORK_CLOCK_FLUSH_MS);

    return () => {
      cancelled = true;
      if (tickTimer) clearInterval(tickTimer);
      if (flushTimer) clearInterval(flushTimer);
      for (const name of events) window.removeEventListener(name, mark, { capture: true });
      document.removeEventListener("scroll", mark, { capture: true });
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("pagehide", onBlur);
      void flush();
    };
  }, []);

  return (
    <Link
      href="/administration/chronometre"
      title="Temps de travail réel aujourd'hui. Le compteur s'arrête dès que l'application reste ouverte sans activité. · وقت العمل الفعلي اليوم"
      aria-label={`Chronomètre de travail ${formatChronometer(seconds)}, ${running ? "en cours" : "en pause"}`}
      className="inline-flex h-10 items-center gap-2 rounded-xl border border-border/80 bg-surface px-2.5 text-sm font-semibold tabular-nums text-foreground/80 transition hover:bg-brand-muted/70"
    >
      <Timer className="h-4 w-4" aria-hidden />
      <span className={running ? "text-emerald-700 dark:text-emerald-400" : "text-foreground/55"}>
        {formatChronometer(seconds)}
      </span>
      <span
        className={`h-2 w-2 rounded-full ${running ? "bg-emerald-500" : "bg-foreground/25"}`}
        aria-hidden
      />
    </Link>
  );
}

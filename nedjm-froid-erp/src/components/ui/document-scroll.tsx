"use client";

import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Gives the register the height left on screen, so its two scrollbars stay visible and move the rows. */
export function DocumentScroll({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const top = el.getBoundingClientRect().top;
      const parent = el.parentElement;
      const next = el.nextElementSibling instanceof HTMLElement ? el.nextElementSibling : null;
      const footer = next && next.parentElement === parent ? next.offsetHeight : 0;
      const inParent = parent ? parent.clientHeight - footer : Number.POSITIVE_INFINITY;
      const onScreen = window.innerHeight - top - footer - 16;
      const height = Math.max(180, Math.floor(Math.min(inParent, onScreen)));
      const nextHeight = `${height}px`;
      if (el.style.height !== nextHeight) el.style.height = nextHeight;
    };
    fit();
    window.addEventListener("resize", fit);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    if (observer && el.parentElement) observer.observe(el.parentElement);
    return () => {
      window.removeEventListener("resize", fit);
      observer?.disconnect();
    };
  }, []);
  return (
    <div ref={ref} className={cn("doc-register-scroll", className)}>
      {children}
    </div>
  );
}

export function ScrollFrame({
  pinned,
  maxHeight,
  children,
}: {
  pinned: boolean;
  maxHeight?: string;
  children: ReactNode;
}) {
  if (pinned) return <DocumentScroll>{children}</DocumentScroll>;
  const style: CSSProperties | undefined = maxHeight ? { maxHeight } : undefined;
  return (
    <div className="overflow-auto" style={style}>
      {children}
    </div>
  );
}

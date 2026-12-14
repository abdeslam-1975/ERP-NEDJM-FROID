"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

const LOCKED = /^\/rh\/documents(?:\/(?:fiches|contrats|missions|conges|bulletins|autres))?$/;

/** Register pages fill the screen, so the table is the only scroller. The lot page keeps the page scroll. */
export function DocumentsShell({ bar, children }: { bar: ReactNode; children: ReactNode }) {
  const pathname = usePathname();
  if (!LOCKED.test(pathname)) {
    return (
      <div className="rh-scope space-y-5">
        {bar}
        {children}
      </div>
    );
  }
  return (
    <div className="rh-scope flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <div className="shrink-0">{bar}</div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</div>
    </div>
  );
}

"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** The overview draws its own meaning cards, so the shared band stays off that page only. */
export function RhBandGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/rh") return null;
  return children;
}

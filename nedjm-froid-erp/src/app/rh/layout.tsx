import type { ReactNode } from "react";
import { RhShell } from "@/components/rh/rh-shell";

/** The shell stays mounted while a tab loads, so the screen does not go blank. */
export default function RhLayout({ children }: { children: ReactNode }) {
  return <RhShell title="Ressources humaines">{children}</RhShell>;
}

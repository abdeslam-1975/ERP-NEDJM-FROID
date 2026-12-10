import type { ReactNode } from "react";
import { RhShell } from "@/components/rh/rh-shell";

/** Settings pages sit outside /rh, but their editors still confirm deletions. */
export default function RhSettingsLayout({ children }: { children: ReactNode }) {
  return <RhShell>{children}</RhShell>;
}

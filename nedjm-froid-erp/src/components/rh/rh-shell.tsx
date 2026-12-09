import type { ReactNode } from "react";
import { DeleteConfirmProvider } from "@/components/rh/delete-confirm";

/** Stable parent for the HR pages. The meaning cards live on the overview only. */
export function RhShell({ children }: { children: ReactNode }) {
  return <DeleteConfirmProvider>{children}</DeleteConfirmProvider>;
}

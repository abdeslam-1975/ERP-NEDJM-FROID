import { Suspense, type ReactNode } from "react";
import { DeleteConfirmProvider } from "@/components/rh/delete-confirm";
import { RhBandGate } from "@/components/rh/rh-band-gate";
import { RhSenseBand } from "@/components/rh/rh-sense-band";

/** The module band. The tabs live in the workspace bar, so they are already there on the click. */
export function RhShell({
  children,
  band = true,
}: {
  children: ReactNode;
  band?: boolean;
}) {
  return (
    <DeleteConfirmProvider>
      {band ? (
        <RhBandGate>
          <Suspense fallback={null}>
            <RhSenseBand />
          </Suspense>
        </RhBandGate>
      ) : null}
      {children}
    </DeleteConfirmProvider>
  );
}

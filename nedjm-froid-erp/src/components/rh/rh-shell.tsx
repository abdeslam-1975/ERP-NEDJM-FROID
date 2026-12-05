import { Suspense, type ReactNode } from "react";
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
    <>
      {band ? (
        <RhBandGate>
          <Suspense fallback={null}>
            <RhSenseBand />
          </Suspense>
        </RhBandGate>
      ) : null}
      {children}
    </>
  );
}

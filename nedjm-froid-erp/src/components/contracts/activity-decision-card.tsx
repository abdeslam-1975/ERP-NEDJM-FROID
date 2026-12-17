"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { decideContractActivity } from "@/lib/actions/contracts";
import {
  ACTIVITY_ABBREV,
  type ActivityDecision,
  type ActivityRegime,
  type ActivitySuggestion,
} from "@/lib/contracts/activity-regime";
import { Button } from "@/components/ui/button";

const REGIME_LABEL: Record<ActivityRegime, string> = {
  MAINTENANCE: "صيانة",
  BTPH: "أشغال",
};

function decisionLabel(decision: ActivityDecision, regime: ActivityRegime | null) {
  if (decision === "VALIDATED" && regime) {
    return `Validé · ${REGIME_LABEL[regime]} ${ACTIVITY_ABBREV[regime]}`;
  }
  if (decision === "REJECTED") return "Refusé · الورشة لم تتغير";
  return "En attente · في الانتظار";
}

export function ActivityDecisionCard({
  contractId,
  suggestion,
  decision,
  regime,
  canWrite,
}: {
  contractId: string;
  suggestion: ActivitySuggestion;
  decision: ActivityDecision;
  regime: ActivityRegime | null;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(action: "validate" | "reject" | "edit", next?: ActivityRegime) {
    setError(null);
    startTransition(async () => {
      const result = await decideContractActivity({ contract_id: contractId, action, regime: next });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const suggested = suggestion.regime;
  const diverged = decision === "VALIDATED" && suggested && regime && suggested !== regime;

  return (
    <section className="space-y-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">Classification de l'atelier · تصنيف الورشة</h3>
        <span className="text-sm text-foreground/70">{decisionLabel(decision, regime)}</span>
      </div>
      <p className="text-sm text-foreground/80">
        {suggested
          ? `Avis lu sur les postes : ${REGIME_LABEL[suggested]} · ${ACTIVITY_ABBREV[suggested]}`
          : "Les postes ne tranchent pas. Choisissez أشغال (BTP) ou صيانة (MAINT.)."}
      </p>
      {diverged ? (
        <p className="text-sm text-foreground/70">
          L'avis actuel diffère de la classification déjà validée. · الاقتراح يختلف عن التصنيف المثبت.
        </p>
      ) : null}
      {canWrite ? (
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending || !suggested} onClick={() => run("validate")}>
            Valider · مصادقة
          </Button>
          <Button variant="secondary" disabled={pending} onClick={() => run("reject")}>
            Refuser · رفض
          </Button>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => run("edit", "BTPH")}
          >
            Modifier : أشغال BTP
          </Button>
          <Button
            variant="secondary"
            disabled={pending}
            onClick={() => run("edit", "MAINTENANCE")}
          >
            Modifier : صيانة MAINT.
          </Button>
        </div>
      ) : (
        <p className="text-sm text-foreground/60">Lecture seule. La validation est réservée au responsable des contrats.</p>
      )}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
    </section>
  );
}

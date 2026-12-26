"use client";

import { useEffect, useState } from "react";
import { previewContractTrial, type TrialRequest } from "@/lib/actions/hr-contract-trial";
import type { TrialSlipView } from "@/lib/hr/contract-trial";
import { bi } from "@/components/rh/rh-ui";
import { Button } from "@/components/ui/button";
import { formatExactAmount } from "@/lib/hr/exact-amount";

const money = { format: (n: number) => formatExactAmount(n) };

function SlipCard({
  slip,
  note,
}: {
  slip: TrialSlipView;
  note?: string;
}) {
  return (
    <article className="rounded-xl border border-border/70 bg-white text-slate-900 shadow-sm">
      <header className="border-b border-slate-200 px-3 py-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
          {bi("Bulletin d'essai", "كشف تجريبي")}
        </p>
        <h3 className="text-sm font-semibold">
          {slip.title_fr} · {slip.title_ar}
        </h3>
      </header>
      <table className="w-full text-xs">
        <tbody>
          {slip.lines.map((line) => (
            <tr key={`${slip.kind}-${line.code}-${line.label_fr}`} className="border-b border-slate-100">
              <td className="px-3 py-1.5 font-mono text-slate-500">{line.code}</td>
              <td className="px-2 py-1.5">{line.label_fr}</td>
              <td className="px-2 py-1.5 text-right tabular-nums text-slate-500">{line.quantity}</td>
              <td className="px-3 py-1.5 text-right font-medium tabular-nums">{money.format(line.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 px-3 py-2 text-xs">
        <dt className="text-slate-500">{bi("Cotisable", "الخاضع للضمان")}</dt>
        <dd className="text-right tabular-nums">{money.format(slip.gross)}</dd>
        <dt className="text-slate-500">CNAS</dt>
        <dd className="text-right tabular-nums">{money.format(slip.cnas)}</dd>
        <dt className="text-slate-500">IRG</dt>
        <dd className="text-right tabular-nums">{money.format(slip.irg)}</dd>
        <dt className="font-semibold">{bi("Net à payer", "الصافي للدفع")}</dt>
        <dd className="text-right font-semibold tabular-nums">{money.format(slip.net)}</dd>
      </dl>
      {note ? <p className="border-t border-slate-200 px-3 py-2 text-[11px] leading-snug text-slate-600">{note}</p> : null}
    </article>
  );
}

export function ContractTrialBulletin({ request }: { request: TrialRequest }) {
  const [slips, setSlips] = useState<{ signature: string; work: TrialSlipView; recovery: TrialSlipView } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<string | null>(null);
  const signature = JSON.stringify(request);
  const ready = slips?.signature === signature ? slips : null;
  const approved = seen === signature && ready != null;

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void previewContractTrial(request).then((result) => {
        if (cancelled) return;
        if (!result.ok) {
          setError(result.error);
          setSlips(null);
          return;
        }
        setError(null);
        setSlips({ signature, work: result.data.work, recovery: result.data.recovery });
      });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [request, signature]);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-surface px-4 py-3">
        <div>
          <p className="font-display text-base font-semibold">{bi("Essai des rubriques", "تجربة بنود الأجر")}</p>
          <p className="text-xs text-foreground/60">
            {bi("Même calcul que la paie, sans enregistrer.", "نفس حساب الأجر، دون حفظ.")}
          </p>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {error && !ready ? <p className="text-sm text-alert-critical">{error}</p> : null}
        {!ready && !error ? <p className="text-sm text-foreground/60">{bi("Calcul…", "جارٍ الحساب…")}</p> : null}
        {ready ? (
          <>
            <SlipCard slip={ready.work} />
            {approved ? (
              <SlipCard
                slip={ready.recovery}
                note={bi(
                  "Les 30 jours sont des jours de récupération. Le salaire de base de ces jours n'est pas versé ; les rubriques CRP et les rubriques mensuelles fixes du travail restent.",
                  "الأيام الثلاثون عطلة استرجاعية. أجر الأساس لهذه الأيام لا يُصرف؛ تبقى بنود العطلة والبنود الشهرية الثابتة.",
                )}
              />
            ) : (
              <Button type="button" className="w-full" onClick={() => setSeen(signature)}>
                {bi("J'ai vu les 30 jours travaillés", "اطلعت على 30 يوم عمل")}
              </Button>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

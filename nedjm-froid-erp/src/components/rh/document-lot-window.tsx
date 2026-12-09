"use client";

import { useEffect, useState } from "react";
import { Table2, X } from "lucide-react";
import { DocumentLotSheet, type LotContractOption, type LotEmployee } from "@/components/rh/document-lot-sheet";
import { listHrContracts } from "@/lib/actions/hr-contracts";
import { listHrEmployeeRows } from "@/lib/actions/hr-employees";
import { loadHrLookups } from "@/lib/actions/hr-lookups";
import { activeOptions, leaveKindOptions } from "@/lib/hr/hr-lists";
import { todayIsoAlgiers } from "@/lib/hr/mission-order";

type LeaveKind = { code: string; fr: string; ar: string };
type SiteOption = { id: string; name_fr: string };

type Loaded = {
  employees: LotEmployee[];
  contracts: LotContractOption[];
  sites: SiteOption[];
  leaveKinds: LeaveKind[];
  loadError?: string;
};

/** The grouped preparation workspace. The card opens it over the register. */
export function DocumentLotWindow({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || loaded) return;
    let cancel = false;
    setLoading(true);
    void Promise.all([listHrEmployeeRows(), listHrContracts(), loadHrLookups()])
      .then(([employees, contracts, lookups]) => {
      if (cancel) return;
      const kinds = activeOptions(leaveKindOptions(lookups.catalogs));
      setLoaded({
        loadError: (!employees.ok && employees.error) || (!contracts.ok && contracts.error) || lookups.error || undefined,
        employees: employees.ok
          ? employees.data.map((emp) => ({
              id: emp.id,
              matricule: emp.matricule,
              last_name: emp.last_name,
              first_name: emp.first_name,
              last_name_ar: emp.last_name_ar,
              first_name_ar: emp.first_name_ar,
              fiche: Boolean(emp.fiche_done_at),
            }))
          : [],
        contracts: contracts.ok
          ? contracts.data.map((contract) => ({
              id: contract.id,
              employee_id: contract.employee_id,
              contract_number: contract.contract_number,
              start_date: String(contract.start_date).slice(0, 10),
              end_date: contract.end_date ? String(contract.end_date).slice(0, 10) : null,
              status: contract.status,
              affectation_principale: contract.affectation_principale,
              poste_fr: contract.poste_fr,
              salaire_base_monthly: contract.salaire_base_monthly,
              salaire_net_ref_monthly: contract.salaire_net_ref_monthly,
              site_name: contract.site_name,
            }))
          : [],
        sites: lookups.sites.map((site) => ({ id: site.id, name_fr: site.name_fr })),
        leaveKinds: kinds.map((kind) => ({ code: kind.code, fr: kind.fr, ar: kind.ar })),
      });
      setLoading(false);
    })
      .catch(() => {
        if (cancel) return;
        setLoaded({
          employees: [],
          contracts: [],
          sites: [],
          leaveKinds: [],
          loadError: "Chargement impossible.",
        });
        setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [open, loaded]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/45 p-3 backdrop-blur-sm sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="lot-window-title"
        className="flex max-h-[min(92vh,920px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-[0_32px_90px_-28px_rgba(15,23,42,0.6)] dark:border-slate-700 dark:bg-slate-950"
      >
        <div className="h-1 w-full shrink-0 bg-gradient-to-r from-[#e11d48] via-[#fb7185] to-[#e11d48]/30" />
        <div className="flex items-start justify-between gap-4 border-b border-border/60 px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-[#e11d48]/12 text-[#e11d48]">
              <Table2 className="size-5" strokeWidth={2.25} aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 id="lot-window-title" className="font-display text-lg font-semibold tracking-tight text-black dark:text-white">
                Préparation groupée
              </h2>
              <p className="mt-0.5 text-sm font-medium text-slate-800 dark:text-slate-100">
                Plusieurs documents dans la même fenêtre. Entrée passe au champ suivant.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl text-foreground/55 hover:bg-surface-muted hover:text-foreground"
            aria-label="Fermer"
            onClick={onClose}
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto bg-slate-50 px-4 py-4 sm:px-6 dark:bg-slate-950">
          {loading || !loaded ? (
            <p className="py-16 text-center text-sm text-foreground/55">Chargement de la préparation…</p>
          ) : (
            <DocumentLotSheet
              embedded
              today={todayIsoAlgiers()}
              loadError={loaded.loadError}
              employees={loaded.employees}
              contracts={loaded.contracts}
              sites={loaded.sites}
              leaveKinds={loaded.leaveKinds}
            />
          )}
        </div>
      </div>
    </div>
  );
}

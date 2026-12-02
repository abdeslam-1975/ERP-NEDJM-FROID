"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { getFinanceActivityReport } from "@/lib/actions/finance-activity";
import {
  FINANCE_WORK_MODULE_LABELS,
  formatAlgiersDateTime,
  formatDurationSeconds,
  type FinanceWorkDailyReport,
  type FinanceWorkModule,
} from "@/lib/finance/work-activity";
import { Button } from "@/components/ui/button";

function moduleLabel(module: string): string {
  const known = FINANCE_WORK_MODULE_LABELS[module as FinanceWorkModule];
  if (!known) return module;
  return `${known.fr} · ${known.ar}`;
}

export function FinanceActivityReport({
  initialReport,
  availableDates,
  loadError,
}: {
  initialReport: FinanceWorkDailyReport;
  availableDates: string[];
  loadError?: string;
}) {
  const router = useRouter();
  const [day, setDay] = useState(initialReport.work_date);
  const [report, setReport] = useState(initialReport);
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [pending, startTransition] = useTransition();

  const dateOptions = useMemo(() => {
    const set = new Set(availableDates);
    set.add(initialReport.work_date);
    set.add(day);
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [availableDates, initialReport.work_date, day]);

  const activeUsers = report.users.filter((u) => u.total_seconds > 0 || u.first_activity_at);
  const idleUsers = report.users.filter((u) => u.total_seconds === 0 && !u.first_activity_at);
  const totalSeconds = report.users.reduce((s, u) => s + u.total_seconds, 0);

  function loadDay(next: string) {
    setDay(next);
    setError(null);
    startTransition(async () => {
      const result = await getFinanceActivityReport(next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setReport(result.data);
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-brand">
            Finance · النشاط اليومي
          </p>
          <h1 className="text-2xl font-bold">Rapport d&apos;activité du département</h1>
          <p className="max-w-3xl text-sm text-foreground/60">
            Connexion, programmes utilisés (Banque, Caisse, Ventes, Achats) et durée de travail
            effective pour chaque utilisateur du périmètre finance. Fuseau : Africa/Algiers.
            Un rapport est aussi figé automatiquement en fin de journée.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm font-semibold text-foreground/70">
            Jour{" "}
            <input
              type="date"
              value={day}
              onChange={(e) => loadDay(e.target.value)}
              className="ml-2 h-10 rounded-md border border-border bg-background px-3 text-sm"
            />
          </label>
          <select
            value={day}
            onChange={(e) => loadDay(e.target.value)}
            className="h-10 rounded-md border border-border bg-background px-3 text-sm"
            aria-label="Jours disponibles"
          >
            {dateOptions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
          <Button type="button" variant="secondary" disabled={pending} onClick={() => loadDay(day)}>
            {pending ? "Chargement…" : "Actualiser"}
          </Button>
          <Button asChild variant="secondary">
            <a href="/finance">Retour Banque</a>
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">Jour</p>
          <p className="mt-1 text-xl font-bold">{report.work_date}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">
            Utilisateurs actifs
          </p>
          <p className="mt-1 text-xl font-bold">{activeUsers.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">
            Temps total
          </p>
          <p className="mt-1 text-xl font-bold">{formatDurationSeconds(totalSeconds)}</p>
        </div>
      </div>

      <p className="text-xs text-foreground/45">
        Généré le {formatAlgiersDateTime(report.generated_at)} (Alger). Durée = présence réelle sur
        l&apos;écran (heartbeat), pas seulement la connexion.
      </p>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-900 text-white">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Utilisateur</th>
              <th className="px-3 py-2 text-left font-semibold">Dernière connexion</th>
              <th className="px-3 py-2 text-left font-semibold">Début activité</th>
              <th className="px-3 py-2 text-left font-semibold">Fin activité</th>
              <th className="px-3 py-2 text-left font-semibold">Durée</th>
              <th className="px-3 py-2 text-left font-semibold">Programmes</th>
            </tr>
          </thead>
          <tbody>
            {report.users.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-foreground/45">
                  Aucun utilisateur finance trouvé.
                </td>
              </tr>
            ) : (
              report.users.map((u) => (
                <tr key={u.user_id} className="border-t border-border align-top">
                  <td className="px-3 py-3">
                    <div className="font-semibold">{u.name}</div>
                    <div className="text-xs text-foreground/50">{u.email}</div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {formatAlgiersDateTime(u.last_login_at)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {formatAlgiersDateTime(u.first_activity_at)}
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {formatAlgiersDateTime(u.last_activity_at)}
                  </td>
                  <td className="px-3 py-3 font-semibold whitespace-nowrap">
                    {formatDurationSeconds(u.total_seconds)}
                  </td>
                  <td className="px-3 py-3">
                    {u.modules.length === 0 ? (
                      <span className="text-foreground/40">Aucune activité ce jour</span>
                    ) : (
                      <ul className="space-y-1">
                        {u.modules
                          .filter((m) => m.module !== "app")
                          .map((m) => (
                            <li key={`${u.user_id}-${m.module}`} className="text-xs">
                              <span className="font-semibold">{moduleLabel(m.module)}</span>
                              {" · "}
                              {formatDurationSeconds(m.seconds)}
                              {" · "}
                              {formatAlgiersDateTime(m.first_start)} →{" "}
                              {formatAlgiersDateTime(m.last_activity)}
                            </li>
                          ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {idleUsers.length > 0 ? (
        <p className="text-xs text-foreground/50">
          Sans activité enregistrée ce jour : {idleUsers.map((u) => u.name).join(", ")}.
        </p>
      ) : null}

      <div className="flex justify-end">
        <Button type="button" variant="secondary" onClick={() => router.refresh()}>
          Recharger la page
        </Button>
      </div>
    </div>
  );
}

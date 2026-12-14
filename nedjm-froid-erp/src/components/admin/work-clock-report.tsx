"use client";

import { useMemo, useState, useTransition } from "react";
import { getWorkClockReport } from "@/lib/actions/work-clock";
import {
  WORK_CLOCK_MODULE_LABELS,
  formatAlgiersDateTime,
  formatChronometer,
  formatWorkDuration,
  isWorkClockModule,
  type WorkClockReport,
} from "@/lib/work-clock/engine";
import { Button } from "@/components/ui/button";

function moduleLabel(module: string): string {
  if (!isWorkClockModule(module)) return module;
  const known = WORK_CLOCK_MODULE_LABELS[module];
  return `${known.fr} · ${known.ar}`;
}

export function WorkClockReportView({
  initialReport,
  loadError,
}: {
  initialReport: WorkClockReport;
  loadError?: string;
}) {
  const [day, setDay] = useState(initialReport.work_date);
  const [report, setReport] = useState(initialReport);
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [pending, startTransition] = useTransition();

  const active = report.users.filter((u) => u.active_seconds > 0);
  const totalSeconds = report.users.reduce((sum, u) => sum + u.active_seconds, 0);
  const working = report.users.filter((u) => u.working_now).length;

  const rows = useMemo(
    () => [...report.users].sort((a, b) => b.active_seconds - a.active_seconds || a.name.localeCompare(b.name)),
    [report.users],
  );

  function loadDay(next: string) {
    setDay(next);
    setError(null);
    startTransition(async () => {
      const result = await getWorkClockReport(next);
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
            Chronomètre · الكرونومتر
          </p>
          <h1 className="text-2xl font-bold">Temps de travail réel</h1>
          <p className="max-w-3xl text-sm text-foreground/60">
            {report.scope === "all"
              ? "Durée pendant laquelle chaque employé travaille réellement dans l'application. Le temps où l'application reste simplement ouverte, sans interaction, n'est pas compté."
              : "Votre temps de travail réel dans l'application. Le compteur s'arrête lorsque l'application reste ouverte sans activité."}{" "}
            Fuseau : Africa/Algiers. Une pause est déclenchée après 90 secondes sans action, onglet masqué ou fenêtre inactive.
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
          <Button type="button" variant="secondary" disabled={pending} onClick={() => loadDay(day)}>
            {pending ? "Chargement…" : "Actualiser"}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">Jour</p>
          <p className="mt-1 text-xl font-bold">{report.work_date}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">En travail maintenant</p>
          <p className="mt-1 text-xl font-bold">{working}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-xs font-bold uppercase tracking-wide text-foreground/45">Temps de travail</p>
          <p className="mt-1 text-xl font-bold tabular-nums">{formatChronometer(totalSeconds)}</p>
          <p className="text-xs text-foreground/45">{active.length} personne{active.length > 1 ? "s" : ""} avec du temps enregistré</p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-900 text-white">
            <tr>
              <th className="px-3 py-2 text-left font-semibold">Employé</th>
              <th className="px-3 py-2 text-left font-semibold">Temps réel</th>
              <th className="px-3 py-2 text-left font-semibold">Début</th>
              <th className="px-3 py-2 text-left font-semibold">Dernière activité</th>
              <th className="px-3 py-2 text-left font-semibold">État</th>
              <th className="px-3 py-2 text-left font-semibold">Modules</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-foreground/45">
                  Aucun temps de travail enregistré pour ce jour.
                </td>
              </tr>
            ) : (
              rows.map((u) => (
                <tr key={u.user_id} className="border-t border-border align-top">
                  <td className="px-3 py-3">
                    <div className="font-semibold">{u.name}</div>
                    <div className="text-xs text-foreground/50">{u.email}</div>
                  </td>
                  <td className="px-3 py-3 font-semibold whitespace-nowrap tabular-nums">
                    {formatChronometer(u.active_seconds)}
                    <div className="text-xs font-normal text-foreground/50">{formatWorkDuration(u.active_seconds)}</div>
                  </td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatAlgiersDateTime(u.first_active_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">{formatAlgiersDateTime(u.last_active_at)}</td>
                  <td className="px-3 py-3 whitespace-nowrap">
                    {u.working_now ? (
                      <span className="font-semibold text-emerald-700">En cours</span>
                    ) : u.active_seconds > 0 ? (
                      <span className="text-foreground/55">En pause</span>
                    ) : (
                      <span className="text-foreground/40">Aucune activité</span>
                    )}
                  </td>
                  <td className="px-3 py-3">
                    {u.modules.length === 0 ? (
                      <span className="text-foreground/40">—</span>
                    ) : (
                      <ul className="space-y-1">
                        {u.modules.map((m) => (
                          <li key={`${u.user_id}-${m.module}`} className="text-xs">
                            <span className="font-semibold">{moduleLabel(m.module)}</span>
                            {" · "}
                            {formatChronometer(m.seconds)}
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
    </div>
  );
}

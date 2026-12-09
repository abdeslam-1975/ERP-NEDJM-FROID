"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { reorderJobTitles } from "@/lib/actions/hr-catalogs";
import type { AttendancePoste } from "@/lib/hr/attendance-order";

/** Super-admin rank of job titles. The first row is the highest poste on the attendance sheet. */
export function PosteOrderCard({ jobTitles }: { jobTitles: AttendancePoste[] }) {
  const router = useRouter();
  const [rows, setRows] = useState(jobTitles);
  const incoming = jobTitles.map((item) => `${item.id}:${item.label}`).join("|");
  const [seen, setSeen] = useState(incoming);
  if (incoming !== seen) {
    setSeen(incoming);
    setRows(jobTitles);
  }
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const dirty = rows.map((item) => item.id).join("|") !== jobTitles.map((item) => item.id).join("|");

  function move(index: number, delta: number) {
    setSaved(false);
    setRows((current) => {
      const next = index + delta;
      if (next < 0 || next >= current.length) return current;
      const copy = [...current];
      const [item] = copy.splice(index, 1);
      if (!item) return current;
      copy.splice(next, 0, item);
      return copy;
    });
  }

  function save() {
    setError(null);
    setSaved(false);
    start(async () => {
      const result = await reorderJobTitles(rows.map((item) => item.id));
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSaved(true);
      router.refresh();
    });
  }

  if (!jobTitles.length) return null;

  return (
    <section className="max-w-xl rounded-3xl border border-border/70 bg-surface p-5 shadow-[var(--card-shadow)]">
      <h2 className="font-display text-base font-semibold text-foreground">Ordre des postes</h2>
      <p className="mt-1 text-sm text-foreground/55">
        Le premier poste est le plus haut dans la feuille de présence. Pour un même poste, le matricule le plus ancien est en haut.
      </p>
      {error ? <p className="mt-3 text-sm text-rose-600">{error}</p> : null}
      {saved ? <p className="mt-3 text-sm text-emerald-700">Ordre enregistré.</p> : null}
      <ol className="mt-4 max-h-[32rem] space-y-1 overflow-auto">
        {rows.map((item, index) => (
          <li key={item.id} className="flex items-center gap-2 rounded-xl border border-border/60 px-3 py-2">
            <span className="w-6 text-center text-xs tabular-nums text-foreground/45">{index + 1}</span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{item.label}</span>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-xs text-foreground/60 transition hover:bg-surface-muted hover:text-foreground disabled:opacity-30"
              disabled={index === 0 || pending}
              onClick={() => move(index, -1)}
            >
              Monter
            </button>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-xs text-foreground/60 transition hover:bg-surface-muted hover:text-foreground disabled:opacity-30"
              disabled={index === rows.length - 1 || pending}
              onClick={() => move(index, 1)}
            >
              Descendre
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          className="inline-flex h-9 items-center rounded-xl border border-border/80 px-3 text-sm disabled:opacity-40"
          disabled={!dirty || pending}
          onClick={() => {
            setRows(jobTitles);
            setError(null);
            setSaved(false);
          }}
        >
          Annuler
        </button>
        <button
          type="button"
          className="ui-btn ui-btn-primary inline-flex h-9 items-center px-4 text-sm font-medium disabled:opacity-50"
          disabled={!dirty || pending}
          onClick={save}
        >
          Enregistrer
        </button>
      </div>
    </section>
  );
}

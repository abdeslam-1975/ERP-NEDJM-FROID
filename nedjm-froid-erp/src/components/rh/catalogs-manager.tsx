"use client";

import { useMemo, useState, useTransition } from "react";
import {
  setCatalogItemActive,
  upsertCatalogItem,
  upsertCatalogKind,
  upsertLegend,
  type CatalogItem,
  type CatalogKind,
  type LegendRow,
} from "@/lib/actions/hr-catalogs";
import { clearPrintKitCache } from "@/components/doc/use-print-kit";
import { Button } from "@/components/ui/button";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { LegendCoefficientRequest } from "@/components/rh/legend-coefficient-request";
import {
  formatLegendCoefficient,
  parseLegendCoefficient,
  sanitizeLegendCoefficientInput,
} from "@/lib/hr/legend-coefficient";
import {
  RhAlert,
  RhField,
  RhPageHeader,
  RhPanel,
  RhSectionTitle,
  bi,
  rhInput,
} from "@/components/rh/rh-ui";

const col = dataColumns<CatalogItem>();

const emptyLegend = {
  id: "",
  code: "",
  label_fr: "",
  label_ar: "",
  coefficient: "1",
  color_bg: "#10b981",
  color_fg: "#FFFFFF",
  source_mode: "BOTH",
  counts_as_presence: true,
};

export function CatalogsManager({
  kinds,
  items,
  legends,
  loadError,
}: {
  kinds: CatalogKind[];
  items: CatalogItem[];
  legends: LegendRow[];
  loadError?: string;
}) {
  const [kindList, setKindList] = useState(kinds);
  const [rows, setRows] = useState(items);
  const [legendRows, setLegendRows] = useState(legends);
  const [kind, setKind] = useState(kinds.find((row) => row.code !== "employee_status")?.code ?? kinds[0]?.code ?? "");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(loadError ?? null);
  const [info, setInfo] = useState<string | null>(null);
  const [newKind, setNewKind] = useState({
    code: "",
    label_ar: "",
    label_fr: "",
  });
  const [form, setForm] = useState({
    id: "",
    code: "",
    label_ar: "",
    label_fr: "",
    extra: "{}",
    sort_order: 10,
    is_active: true,
    working: false,
    isDefault: false,
  });
  const visibleKinds = kindList.filter((row) => row.code !== "employee_status");
  const [legOriginId, setLegOriginId] = useState("");
  const [legForm, setLegForm] = useState(emptyLegend);

  const filtered = useMemo(
    () => rows.filter((r) => r.kind === kind),
    [rows, kind],
  );
  const extraHint = kindList.find((k) => k.code === kind)?.extra_hint ?? null;

  const columns = useMemo(
    () => [
      col.accessor("code", { header: "Code", meta: { className: "font-mono text-xs" } }),
      col.accessor("label_fr", { header: "FR" }),
      col.accessor("label_ar", {
        header: "AR",
        cell: (info) => <span dir="rtl">{info.getValue()}</span>,
      }),
      col.accessor((r) => JSON.stringify(r.extra ?? {}), {
        id: "extra",
        header: "Extra",
        meta: { className: "font-mono text-xs text-foreground/60" },
        cell: (info) => (info.getValue() === "{}" ? "" : info.getValue()),
      }),
      col.accessor((r) => (r.is_active ? "Active" : "Archivée"), {
        id: "status",
        header: "Statut",
        cell: (info) => <span className={info.row.original.is_active ? "" : "text-foreground/45"}>{info.getValue()}</span>,
      }),
      col.display({
        id: "actions",
        header: "",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row: { original: row } }) => (
          <div className="flex justify-end gap-1 whitespace-nowrap">
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                setForm({
                  id: row.id,
                  code: row.code,
                  label_ar: row.label_ar,
                  label_fr: row.label_fr,
                  extra: JSON.stringify(row.extra ?? {}),
                  sort_order: row.sort_order,
                  is_active: row.is_active,
                  working: row.extra?.working === true,
                  isDefault: row.extra?.default === true,
                })
              }
            >
              Modifier
            </Button>
            {row.kind === "salary_tax_class" ? null : (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setError(null);
                start(async () => {
                  const r = await setCatalogItemActive({ id: row.id, is_active: !row.is_active });
                  if (!r.ok) {
                    setError(r.error);
                    return;
                  }
                  setRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, is_active: !row.is_active } : x)));
                  clearPrintKitCache();
                  setInfo(row.is_active ? "Valeur archivée." : "Valeur réactivée.");
                });
              }}
            >
              {row.is_active ? "Archiver" : "Réactiver"}
            </Button>
            )}
          </div>
        ),
      }),
    ],
    [],
  );

  return (
    <div className="space-y-5">
      <RhPageHeader
        title={bi("Listes et codes", "القوائم والرموز")}
        description={bi(
          "Les listes de la fiche employé et les légendes du pointage s’ajoutent ici. Rien n’est figé dans le programme.",
          "القوائم والرموز تُضاف من هنا. لا تُثبَّت في البرنامج.",
        )}
      />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {info && !error ? <RhAlert tone="success">{info}</RhAlert> : null}

      <RhPanel>
        <RhSectionTitle>{bi("Types de listes", "أنواع القوائم")}</RhSectionTitle>
        <div className="grid gap-3 sm:grid-cols-4">
          <input
            className={rhInput}
            placeholder="code (job_title)"
            value={newKind.code}
            onChange={(e) => setNewKind({ ...newKind, code: e.target.value })}
          />
          <input
            className={rhInput}
            placeholder="Libellé FR"
            value={newKind.label_fr}
            onChange={(e) => setNewKind({ ...newKind, label_fr: e.target.value })}
          />
          <input
            className={rhInput}
            dir="rtl"
            placeholder="التسمية"
            value={newKind.label_ar}
            onChange={(e) => setNewKind({ ...newKind, label_ar: e.target.value })}
          />
          <Button
            disabled={pending}
            onClick={() => {
              setError(null);
              start(async () => {
                const r = await upsertCatalogKind(newKind);
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                setKindList((prev) => {
                  if (prev.some((k) => k.code === r.data.code)) return prev;
                  return [
                    ...prev,
                    {
                      code: r.data.code,
                      label_ar: newKind.label_ar,
                      label_fr: newKind.label_fr,
                      extra_hint: null,
                      sort_order: 0,
                      is_active: true,
                    },
                  ];
                });
                setKind(r.data.code);
                setInfo("Type de liste enregistré.");
              });
            }}
          >
            Ajouter le type
          </Button>
        </div>
      </RhPanel>

      <RhPanel>
        <div className="flex flex-wrap items-end gap-3">
          <RhField label={bi("Liste", "القائمة")}>
            <select
              className={rhInput}
              value={visibleKinds.some((row) => row.code === kind) ? kind : visibleKinds[0]?.code ?? ""}
              onChange={(e) => setKind(e.target.value)}
            >
              {visibleKinds.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.label_fr} — {k.label_ar}
                </option>
              ))}
            </select>
          </RhField>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-5">
          <input
            className={rhInput}
            placeholder="Code"
            value={form.code}
            readOnly={kind === "salary_tax_class"}
            onChange={(e) => setForm({ ...form, code: e.target.value })}
          />
          <input
            className={rhInput}
            placeholder="Libellé FR"
            value={form.label_fr}
            onChange={(e) => setForm({ ...form, label_fr: e.target.value })}
          />
          <input
            className={rhInput}
            dir="rtl"
            placeholder="التسمية"
            value={form.label_ar}
            onChange={(e) => setForm({ ...form, label_ar: e.target.value })}
          />
          {kind === "employee_status" ? (
            <div className="flex flex-col justify-center gap-1 text-xs">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.working} onChange={(e) => setForm({ ...form, working: e.target.checked })} />
                Compte comme actif
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={form.isDefault} onChange={(e) => setForm({ ...form, isDefault: e.target.checked })} />
                Proposé à l&apos;import
              </label>
            </div>
          ) : (
            <input
              className={rhInput}
              placeholder={extraHint ? "Extra JSON" : 'Extra JSON {"work_days":28}'}
              value={form.extra}
              onChange={(e) => setForm({ ...form, extra: e.target.value })}
            />
          )}
          <Button
            disabled={pending || (kind === "salary_tax_class" && !form.id)}
            onClick={() => {
              setError(null);
              let extra: Record<string, unknown> = {};
              if (kind === "employee_status") {
                extra = { working: form.working, default: form.isDefault };
              } else {
                try {
                  extra = form.extra.trim() ? JSON.parse(form.extra) : {};
                } catch {
                  setError("JSON extra invalide.");
                  return;
                }
              }
              start(async () => {
                const r = await upsertCatalogItem({
                  id: form.id || undefined,
                  kind,
                  code: form.code,
                  label_ar: form.label_ar,
                  label_fr: form.label_fr,
                  extra,
                  sort_order: form.sort_order,
                  is_active: form.is_active,
                });
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                setRows((prev) => {
                  const next: CatalogItem = {
                    id: r.data.id,
                    kind,
                    code: form.code,
                    label_ar: form.label_ar,
                    label_fr: form.label_fr,
                    extra,
                    color_bg: null,
                    color_fg: null,
                    sort_order: form.sort_order,
                    is_active: form.is_active,
                  };
                  return [...prev.filter((x) => x.id !== r.data.id), next];
                });
                clearPrintKitCache();
                setForm({
                  id: "",
                  code: "",
                  label_ar: "",
                  label_fr: "",
                  extra: "{}",
                  sort_order: 10,
                  is_active: true,
                  working: false,
                  isDefault: false,
                });
                setInfo("Valeur enregistrée.");
              });
            }}
          >
            Enregistrer
          </Button>
        </div>
        {kind === "salary_tax_class" ? (
          <p className="mt-2 text-xs text-foreground/65">
            {bi(
              "Le super administrateur change ici le nom de chaque classe (libellé FR et AR), puis Enregistrer. Le code 1 à 5 reste fixe : c’est lui qui décide du calcul (CNAS, IRG, retenue). Le nouveau nom apparaît dans les rubriques, les contrats et la paie.",
              "يغيّر المشرف هنا اسم كل صنف (بالفرنسية والعربية) ثم يحفظ. الرمز من 1 إلى 5 ثابت لأنه يحدد الحساب. يظهر الاسم الجديد في البنود والعقود والأجر.",
            )}
          </p>
        ) : null}
        {extraHint ? (
          <p className="mt-2 font-mono text-xs text-foreground/60" dir="ltr">
            {bi("Clés extra", "مفاتيح extra")} : {extraHint}
          </p>
        ) : null}
        <div className="mt-4">
          <DataTable
            data={filtered}
            columns={columns}
            getRowId={(r) => r.id}
            searchPlaceholder="Code, libellé…"
            searchText={(r) => [r.code, r.label_fr, r.label_ar].filter(Boolean).join(" ")}
            columnToggle={false}
            emptyTitle="Aucune valeur dans cette liste"
          />
        </div>
      </RhPanel>

      <RhPanel>
        <RhSectionTitle>{bi("Légendes de présence", "رموز الحضور")}</RhSectionTitle>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-foreground/55">
            الرموز تُضاف من هنا. المعامل يُكتب من لوحة المفاتيح بالرقم والفاصلة، مثل 0,5 أو 1,5.
            تغيير الرمز ينشئ رمزاً جديداً ولا يغيّر رمزاً مستعملاً في الحضور. تغيير معامل رمز موجود يتم بطلب مؤرخ
            (قرار D14) يحدد شهر السريان.
          </p>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setLegOriginId("");
              setLegForm(emptyLegend);
            }}
          >
            Nouveau code
          </Button>
        </div>
        <div className="grid gap-3 sm:grid-cols-6">
          <input
            className={rhInput}
            placeholder="P"
            value={legForm.code}
            onChange={(e) => {
              const code = e.target.value;
              const origin = legendRows.find((l) => l.id === legOriginId);
              const same =
                origin != null && origin.code.toUpperCase() === code.trim().toUpperCase();
              setLegForm({ ...legForm, code, id: same ? origin.id : "" });
            }}
          />
          <input
            className={rhInput}
            placeholder="Présent"
            value={legForm.label_fr}
            onChange={(e) => setLegForm({ ...legForm, label_fr: e.target.value })}
          />
          <input
            className={rhInput}
            dir="rtl"
            placeholder="حاضر"
            value={legForm.label_ar}
            onChange={(e) => setLegForm({ ...legForm, label_ar: e.target.value })}
          />
          <input
            className={rhInput}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,5"
            aria-label="Coefficient"
            title={
              legForm.id
                ? "Coefficient en vigueur ce mois — se modifie par une demande datée (D14) ci-dessous"
                : "المعامل — رقم وفاصلة، مثل 0,5"
            }
            disabled={Boolean(legForm.id)}
            value={legForm.coefficient}
            onChange={(e) =>
              setLegForm({
                ...legForm,
                coefficient: sanitizeLegendCoefficientInput(e.target.value),
              })
            }
          />
          <input
            className={rhInput}
            type="color"
            value={legForm.color_bg}
            onChange={(e) => setLegForm({ ...legForm, color_bg: e.target.value })}
          />
          <Button
            disabled={pending}
            onClick={() => {
              setError(null);
              const coefficient = parseLegendCoefficient(legForm.coefficient);
              start(async () => {
                const r = await upsertLegend({
                  id: legForm.id || undefined,
                  code: legForm.code,
                  label_fr: legForm.label_fr,
                  label_ar: legForm.label_ar,
                  coefficient: legForm.coefficient,
                  color_bg: legForm.color_bg,
                  color_fg: legForm.color_fg,
                  source_mode: legForm.source_mode,
                  counts_as_presence: legForm.counts_as_presence,
                  triggers_an_passthrough: false,
                  is_active: true,
                });
                if (!r.ok) {
                  setError(r.error);
                  return;
                }
                const code = legForm.code.trim().toUpperCase();
                setLegendRows((prev) => {
                  const previous = prev.find((x) => x.id === r.data.id);
                  return [
                    ...prev.filter((x) => x.id !== r.data.id),
                    {
                      id: r.data.id,
                      code,
                      label_fr: legForm.label_fr,
                      label_ar: legForm.label_ar,
                      coefficient: previous ? previous.coefficient : (coefficient ?? 0),
                      counts_as_presence: legForm.counts_as_presence,
                      triggers_an_passthrough: false,
                      color_bg: legForm.color_bg,
                      color_fg: legForm.color_fg,
                      source_mode: legForm.source_mode,
                      is_active: true,
                      is_system: previous?.is_system ?? false,
                      coefficient_versions: previous?.coefficient_versions ?? [],
                    },
                  ];
                });
                setLegOriginId(r.data.id);
                setLegForm((f) => ({ ...f, id: r.data.id, code }));
                setInfo("Légende enregistrée.");
              });
            }}
          >
            Enregistrer le code
          </Button>
        </div>
        {legForm.id ? (
          <LegendCoefficientRequest
            key={legForm.id}
            legend={legendRows.find((l) => l.id === legForm.id) ?? null}
          />
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {legendRows.map((l) => (
            <button
              key={l.id}
              type="button"
              className="rounded-xl px-2.5 py-1 text-xs font-bold"
              style={{
                background: l.color_bg ?? "#e2e8f0",
                color: l.color_fg ?? "#111",
              }}
              onClick={() => {
                setLegOriginId(l.id);
                setLegForm({
                  id: l.id,
                  code: l.code,
                  label_fr: l.label_fr,
                  label_ar: l.label_ar ?? "",
                  coefficient: formatLegendCoefficient(Number(l.coefficient)),
                  color_bg: l.color_bg ?? "#e2e8f0",
                  color_fg: l.color_fg ?? "#111111",
                  source_mode: l.source_mode,
                  counts_as_presence: l.counts_as_presence,
                });
              }}
            >
              {l.code} · {formatLegendCoefficient(Number(l.coefficient))}
            </button>
          ))}
        </div>
      </RhPanel>
    </div>
  );
}

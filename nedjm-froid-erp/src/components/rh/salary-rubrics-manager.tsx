"use client";

import { useMemo, useState, useTransition } from "react";
import {
  deleteSalaryRubrique,
  setSalaryRubriqueActive,
  upsertSalaryRubrique,
  type SalaryRubrique,
} from "@/lib/actions/hr-salary";
import {
  RETENUE_CATEGORY,
  salaryClassFlags,
  sortBySalaryClass,
  suggestSalaryClass,
} from "@/lib/hr/payroll-calc";
import { Button } from "@/components/ui/button";
import { useDeleteConfirm } from "@/components/rh/delete-confirm";
import { DataTable, dataColumns } from "@/components/ui/data-table";
import { RhAlert, RhField, RhPageHeader, RhPanel, bi, rhInput } from "@/components/rh/rh-ui";

type Scope = SalaryRubrique["apply_scope"];

const emptyRubrique = (): Omit<SalaryRubrique, "id"> & { id: string } => ({
  id: "",
  code: "",
  label_fr: "",
  label_ar: "",
  definition_fr: "",
  definition_ar: "",
  nature: "indemnite",
  unit: "day",
  category: "1",
  cotisable: true,
  taxable: true,
  apply_scope: "site",
  default_amount: 0,
  sort_order: 10,
  is_active: true,
});

function classPatch(
  category: SalaryRubrique["category"],
  nature: SalaryRubrique["nature"],
): Pick<SalaryRubrique, "category" | "cotisable" | "taxable" | "nature"> {
  return {
    category,
    ...salaryClassFlags(category),
    nature: category === RETENUE_CATEGORY && nature !== "remboursement" ? "retenue" : nature,
  };
}

function scopeLabel(scope: Scope) {
  if (scope === "employee") return bi("Employé", "العامل");
  if (scope === "site") return bi("Chantier", "الورشة");
  if (scope === "poste") return bi("Poste", "المنصب");
  return bi("Contrat", "العقد");
}

function unitLabel(unit: SalaryRubrique["unit"]) {
  if (unit === "percent") return bi("Pourcentage *%", "نسبة");
  if (unit === "month") return bi("Montant /F", "مبلغ");
  if (unit === "month_days") return bi("Mensuel ÷ jours du mois", "شهري ÷ أيام الشهر");
  if (unit === "presence_day") return bi("Journalier présence", "برام حضور");
  return bi("Journalier *J", "برام");
}

const rubriqueCol = dataColumns<SalaryRubrique>();

export function SalaryRubricsManager({
  isSuperAdmin,
  rubriques,
}: {
  isSuperAdmin: boolean;
  rubriques: SalaryRubrique[];
}) {
  const [rows, setRows] = useState(rubriques);
  const [form, setForm] = useState(emptyRubrique());
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const confirmDelete = useDeleteConfirm();
  const canEdit = isSuperAdmin;

  const sorted = useMemo(() => sortBySalaryClass(rows), [rows]);

  const rubriqueColumns = [
    rubriqueCol.accessor("category", {
      header: bi("Classe", "الصنف"),
      meta: { className: "salary-rubric-classe", headerClassName: "salary-rubric-classe" },
    }),
    rubriqueCol.accessor("code", { header: "Code", meta: { className: "font-mono text-xs" } }),
    rubriqueCol.accessor("label_fr", { header: "FR" }),
    rubriqueCol.accessor("label_ar", { header: "AR", cell: (i) => <span dir="rtl">{i.getValue()}</span> }),
    rubriqueCol.accessor("definition_fr", {
      header: "Définition & Base légale (FR)",
      cell: (i) => <span className="block max-w-xs whitespace-normal">{i.getValue()}</span>,
    }),
    rubriqueCol.accessor("definition_ar", {
      header: "التعريف والسند القانوني (AR)",
      cell: (i) => (
        <span dir="rtl" className="block max-w-xs whitespace-normal">
          {i.getValue()}
        </span>
      ),
    }),
    rubriqueCol.accessor((row) => scopeLabel(row.apply_scope), { id: "apply_scope", header: bi("Application", "التطبيق") }),
    rubriqueCol.accessor((row) => unitLabel(row.unit), { id: "unit", header: bi("Unité", "الوحدة") }),
    rubriqueCol.accessor("default_amount", { header: bi("Défaut", "افتراضي"), meta: { className: "tabular-nums" } }),
    ...(canEdit
      ? [
          rubriqueCol.display({
            id: "actions",
            header: "",
            enableSorting: false,
            enableHiding: false,
            cell: ({ row: { original: row } }) => (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    setForm({ ...row });
                  }}
                >
                  Modifier
                </Button>
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    start(async () => {
                      const r = await setSalaryRubriqueActive({
                        id: row.id,
                        is_active: !row.is_active,
                      });
                      if (!r.ok) {
                        setError(r.error);
                        return;
                      }
                      setRows((prev) => prev.map((x) => (x.id === row.id ? { ...x, is_active: !x.is_active } : x)));
                    });
                  }}
                >
                  {row.is_active ? bi("Masquer", "إخفاء") : bi("Afficher", "إظهار")}
                </Button>
                <Button
                  variant="ghost"
                  disabled={pending}
                  onClick={() => {
                    void confirmDelete(
                      bi(`Supprimer ${row.label_fr} / ${row.label_ar} et ses valeurs ?`, `حذف ${row.label_ar} وكل قيمه؟`),
                    ).then((ok) => {
                      if (!ok) return;
                      start(async () => {
                        const r = await deleteSalaryRubrique(row.id);
                        if (!r.ok) {
                          setError(r.error);
                          return;
                        }
                        setRows((prev) => prev.filter((x) => x.id !== row.id));
                        if (form.id === row.id) setForm(emptyRubrique());
                        setInfo(bi("Rubrique supprimée.", "تم حذف البند."));
                      });
                    });
                  }}
                >
                  {bi("Supprimer", "حذف")}
                </Button>
              </div>
            ),
          }),
        ]
      : []),
  ];

  function saveRubrique() {
    setError(null);
    if (!canEdit) return;
    if (!form.code.trim() || !form.label_fr.trim() || !form.label_ar.trim()) {
      setError(bi("Saisissez le code et les deux libellés.", "أدخل الرمز والتسميتين."));
      return;
    }
    start(async () => {
      const result = await upsertSalaryRubrique({
        id: form.id || undefined,
        code: form.code,
        label_ar: form.label_ar,
        label_fr: form.label_fr,
        definition_fr: form.definition_fr,
        definition_ar: form.definition_ar,
        nature: form.nature,
        unit: form.unit,
        category: form.category,
        cotisable: form.cotisable,
        taxable: form.taxable,
        apply_scope: form.apply_scope,
        default_amount: Number(form.default_amount || 0),
        sort_order: form.sort_order,
        is_active: true,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const next: SalaryRubrique = {
        ...form,
        id: result.data.id,
        code: form.code.trim().toUpperCase(),
        is_active: true,
      };
      setRows((prev) => [...prev.filter((x) => x.id !== result.data.id), next]);
      if (result.data.cleared_assignments) {
        setInfo(
          bi(
            "Rubrique enregistrée. Les anciennes valeurs ont été effacées car le niveau d'application a changé.",
            "تم حفظ البند ومُسحت القيم القديمة لأن مستوى التطبيق تغيّر.",
          ),
        );
      } else {
        setInfo(bi("Rubrique enregistrée.", "تم حفظ البند."));
      }
      setForm(emptyRubrique());
    });
  }

  return (
    <div className="space-y-5">
      <RhPageHeader title={bi("Rubriques de salaire", "بنود الأجر")} />
      {error ? <RhAlert tone="danger">{error}</RhAlert> : null}
      {info && !error ? <RhAlert tone="success">{info}</RhAlert> : null}

      {canEdit ? (
        <RhPanel>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <RhField label="Code">
              <input
                className={rhInput}
                value={form.code}
                placeholder="302"
                onChange={(e) => {
                  const code = e.target.value;
                  const suggested = form.id ? null : suggestSalaryClass(code);
                  setForm({
                    ...form,
                    code,
                    ...(suggested ? classPatch(suggested, form.nature) : {}),
                  });
                }}
              />
            </RhField>
            <RhField label={bi("Libellé FR", "التسمية الفرنسية")}>
              <input
                className={rhInput}
                value={form.label_fr}
                onChange={(e) => setForm({ ...form, label_fr: e.target.value })}
              />
            </RhField>
            <RhField label={bi("Libellé AR", "التسمية العربية")}>
              <input
                dir="rtl"
                className={rhInput}
                value={form.label_ar}
                onChange={(e) => setForm({ ...form, label_ar: e.target.value })}
              />
            </RhField>
            <div className="sm:col-span-2">
              <RhField label="Définition & Base légale (FR)">
                <textarea
                  className={`${rhInput} h-24 py-2`}
                  value={form.definition_fr}
                  maxLength={2000}
                  onChange={(e) => setForm({ ...form, definition_fr: e.target.value })}
                />
              </RhField>
            </div>
            <div className="sm:col-span-2">
              <RhField label="التعريف والسند القانوني (AR)">
                <textarea
                  dir="rtl"
                  className={`${rhInput} h-24 py-2`}
                  value={form.definition_ar}
                  maxLength={2000}
                  onChange={(e) => setForm({ ...form, definition_ar: e.target.value })}
                />
              </RhField>
            </div>
            <RhField label={bi("S'applique à", "يُطبَّق على")}>
              <select
                className={rhInput}
                value={form.apply_scope}
                onChange={(e) => setForm({ ...form, apply_scope: e.target.value as Scope })}
              >
                <option value="site">{bi("Chantier", "الورشة")}</option>
                <option value="contract">{bi("Contrat", "العقد")}</option>
                <option value="employee">{bi("Employé", "العامل")}</option>
                <option value="poste">{bi("Poste", "المنصب")}</option>
              </select>
            </RhField>
            <RhField label={bi("Nature", "النوع")}>
              <select
                className={rhInput}
                value={form.nature}
                onChange={(e) =>
                  setForm({
                    ...form,
                    nature: e.target.value as SalaryRubrique["nature"],
                  })
                }
              >
                <option value="indemnite">{bi("Indemnité", "تعويض")}</option>
                <option value="prime">{bi("Prime", "منحة")}</option>
                <option value="rappel">{bi("Rappel", "تدارك")}</option>
                <option value="remboursement">{bi("Remboursement", "استرجاع")}</option>
                <option value="retenue">{bi("Retenue", "اقتطاع")}</option>
              </select>
            </RhField>
            <RhField label={bi("Mode (نسبة / مبلغ / برام)", "الضبط")}>
              <select
                className={rhInput}
                value={form.unit === "presence_day" ? "presence_day" : form.unit}
                onChange={(e) => setForm({ ...form, unit: e.target.value as SalaryRubrique["unit"] })}
              >
                <option value="percent">{bi("Pourcentage *%", "نسبة")}</option>
                <option value="month">{bi("Montant /F", "مبلغ")}</option>
                <option value="day">{bi("Journalier *J", "برام")}</option>
                <option value="presence_day">{bi("Journalier présence", "برام حضور")}</option>
                <option value="month_days">{bi("Mensuel ÷ jours du mois", "شهري ÷ أيام الشهر")}</option>
              </select>
            </RhField>
            <RhField label={bi("Classe fiscale", "الصنف الضريبي")}>
              <select
                className={rhInput}
                value={form.category}
                onChange={(e) => {
                  const category = e.target.value as SalaryRubrique["category"];
                  setForm({ ...form, ...classPatch(category, form.nature) });
                }}
              >
                <option value="1">1 · CNAS + IRG</option>
                <option value="2">2 · CNAS</option>
                <option value="3">3 · IRG</option>
                <option value="4">4 · {bi("Ni CNAS ni IRG", "لا ضمان ولا ضريبة")}</option>
                <option value="5">5 · {bi("Retenues", "الاقتطاعات")}</option>
              </select>
            </RhField>
            <RhField
              label={
                form.category === RETENUE_CATEGORY && form.nature === "remboursement"
                  ? bi("Montant positif (ajouté au net)", "مبلغ موجب (يُضاف إلى الصافي)")
                  : form.category === RETENUE_CATEGORY
                    ? bi("Montant positif (retenu du net)", "مبلغ موجب (يُقتطع من الصافي)")
                    : bi("Montant par défaut", "قيمة افتراضية")
              }
            >
              <input
                className={rhInput}
                type="number"
                value={form.default_amount}
                onChange={(e) => setForm({ ...form, default_amount: Number(e.target.value || 0) })}
              />
            </RhField>
            <label className="mt-6 flex items-center gap-2 text-sm text-foreground/70">
              <input type="checkbox" disabled checked={form.cotisable} readOnly />
              {bi("Cotisable CNAS (classe)", "خاضع للضمان حسب الصنف")}
            </label>
            <label className="mt-6 flex items-center gap-2 text-sm text-foreground/70">
              <input type="checkbox" disabled checked={form.taxable} readOnly />
              {bi("Imposable IRG (classe)", "خاضع للضريبة حسب الصنف")}
            </label>
          </div>
          <div className="mt-4 flex gap-2">
            <Button disabled={pending} onClick={saveRubrique}>
              {form.id ? bi("Modifier la rubrique", "تعديل البند") : bi("Ajouter une rubrique", "إضافة بند")}
            </Button>
            {form.id ? (
              <Button variant="secondary" onClick={() => setForm(emptyRubrique())}>
                {bi("Nouveau", "جديد")}
              </Button>
            ) : null}
          </div>
        </RhPanel>
      ) : null}

      <DataTable
        className="salary-rubrics-table"
        data={sorted}
        columns={rubriqueColumns}
        getRowId={(row) => row.id}
        searchPlaceholder={bi("Rechercher une rubrique…", "بحث")}
        searchText={(row) => [row.code, row.label_fr, row.label_ar, row.definition_fr, row.definition_ar].join(" ")}
        rowClassName={(row) => (row.is_active ? undefined : "opacity-50")}
        emptyTitle={bi("Aucune rubrique pour le moment.", "لا توجد بنود بعد.")}
      />
    </div>
  );
}

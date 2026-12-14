import {
  assignFicheReference,
  getHrEmployeeFiche,
  upsertHrEmployee,
  type HrEmployeeFiche,
  type HrEmployeeField,
} from "@/lib/actions/hr-employees";
import {
  archiveEmployeeFicheRenseignements,
  listHrFilesForEmployee,
  preserveCurrentFicheIssue,
} from "@/lib/actions/hr-documents";
import type { CatalogItem } from "@/lib/actions/hr-catalogs";
import { missingRequiredFields } from "@/lib/hr/employee-field-utils";
import { employeePayloadFromValues } from "@/lib/hr/employee-payload";
import { normalizeFicheValues, validateFicheConstraints } from "@/lib/hr/employee-fiche-constraints";
import { confirmAnotherCopy } from "@/lib/hr/document-notice";
import { missingRequiredDocuments } from "@/lib/hr/required-documents";
import { hireDay } from "@/components/rh/employee-identity";
import { isoToDayFirst } from "@/lib/hr/day-first-date";

function asText(value: unknown) {
  if (value == null || value === "") return "";
  return String(value);
}

/** Form values of an employee card, one per field (catalogue fields keep their code). */
export function valuesFromFiche(row: HrEmployeeFiche, fields: HrEmployeeField[]): Record<string, string> {
  const values: Record<string, string> = { id: row.id };
  for (const field of fields) {
    const raw =
      field.storage_group === "extra"
        ? row.attrs?.[field.code]
        : (row as unknown as Record<string, unknown>)[field.code];
    values[field.code] = asText(raw);
    if (field.code === "irg_category" && !values[field.code]) values[field.code] = "STANDARD";
  }
  values.fiche_reference = asText(row.fiche_reference);
  return values;
}

/** Values to open the employee window: an existing card, or a blank card. */
export async function ficheWindowValues(
  employeeId: string | null,
  fields: HrEmployeeField[],
): Promise<{ ok: true; values: Record<string, string> } | { ok: false; error: string }> {
  if (employeeId) {
    const result = await getHrEmployeeFiche(employeeId);
    return result.ok ? { ok: true, values: valuesFromFiche(result.data, fields) } : result;
  }
  const active = fields.filter((field) => field.is_active).sort((a, b) => a.sort_order - b.sort_order);
  return { ok: true, values: emptyFicheValues(active) };
}

export function emptyFicheValues(activeFields: HrEmployeeField[]) {
  const empty: Record<string, string> = {};
  for (const field of activeFields) {
    empty[field.code] =
      field.code === "status"
        ? "ACTIVE"
        : field.code === "irg_category"
          ? "STANDARD"
          : field.code === "nationality"
            ? "Algérienne"
            : "";
  }
  return empty;
}

/** Normalised values and the first blocking issue (required fields, then field constraints). */
export function checkFicheValues(values: Record<string, string>, activeFields: HrEmployeeField[]) {
  const normalized = normalizeFicheValues(values) as Record<string, string>;
  const missing = missingRequiredFields(normalized, activeFields);
  if (missing.length) {
    return {
      normalized,
      error: `Champs obligatoires manquants : ${missing
        .slice(0, 6)
        .map((f) => f.label_fr || f.label_ar || f.code)
        .join(", ")}`,
    };
  }
  const issues = validateFicheConstraints(normalized);
  return { normalized, error: issues.length ? issues.map((i) => i.message).join(" ") : null };
}

/** A failed save must stay in the card. The generic page hides the real cause. */
export function ficheSaveFailure(error: unknown) {
  const message = error instanceof Error ? error.message.trim() : "";
  if (
    !message ||
    message.includes("Server Components") ||
    message.includes("omitted in production") ||
    message.includes("unexpected response")
  ) {
    return "Le serveur n'a pas terminé l'enregistrement. Réessayez. · لم يكتمل الحفظ. أعد المحاولة.";
  }
  return message;
}

export type FicheSaveResult =
  | { ok: true; fiche: HrEmployeeFiche | null; info: string }
  | { ok: false; error: string; fiche?: HrEmployeeFiche | null };

function printedFicheChanged(
  before: Record<string, string> | null,
  after: Record<string, string>,
  fields: HrEmployeeField[],
) {
  if (!before) return true;
  return fields.some((field) => (before[field.code] ?? "").trim() !== (after[field.code] ?? "").trim());
}

function ficheFileDate(file: { issued_on: string | null; created_at: string | null }) {
  return file.issued_on || (file.created_at ? file.created_at.slice(0, 10) : "sans date");
}

/** Saves checked values, then archives a new fiche PDF beside the previous one. */
export async function saveEmployeeFiche(
  normalized: Record<string, string>,
  activeFields: HrEmployeeField[],
  ficheCatalogs: CatalogItem[],
  onStored?: () => void,
  options?: { newEntry?: boolean },
): Promise<FicheSaveResult> {
  let previous: Record<string, string> | null = null;
  let ficheDates: string[] = [];
  if (normalized.id) {
    const [files, current] = await Promise.all([
      listHrFilesForEmployee(normalized.id),
      getHrEmployeeFiche(normalized.id),
    ]);
    if (files.ok) {
      const missingDocs = missingRequiredDocuments(
        ficheCatalogs,
        files.data.map((f) => f.doc_type_code),
      );
      if (missingDocs.length) {
        return {
          ok: false,
          error: `Documents obligatoires manquants : ${missingDocs
            .slice(0, 6)
            .map((d) => d.label_fr || d.code)
            .join(", ")}. Onglet Documents.`,
        };
      }
      ficheDates = files.data
        .filter((file) => file.doc_type_code === "FICHE_RENSEIGNEMENTS")
        .map(ficheFileDate);
    }
    if (current.ok) previous = valuesFromFiche(current.data, activeFields);
  }
  let priorArchiveError = "";
  if (options?.newEntry && normalized.id) {
    const stored = hireDay(previous?.hired_at);
    const next = hireDay(normalized.hired_at);
    if (stored && next && stored === next) {
      const shown = isoToDayFirst(stored) || stored;
      return {
        ok: false,
        error: `La nouvelle entrée doit avoir une date différente de la date actuelle de la carte (${shown}). · تاريخ الدخول الجديد يجب أن يختلف عن تاريخ البطاقة الحالية (${shown}).`,
      };
    }
  }
  if (options?.newEntry && normalized.id) {
    try {
      const prior = await archiveEmployeeFicheRenseignements(normalized.id);
      if (!prior.ok) priorArchiveError = prior.error;
    } catch (error) {
      priorArchiveError = error instanceof Error ? error.message : "Échec génération PDF.";
    }
    const before = await getHrEmployeeFiche(normalized.id);
    if (before.ok && !(before.data.fiche_reference ?? "").trim()) {
      const first = await assignFicheReference(
        normalized.id,
        (before.data.hired_at ?? "").slice(0, 10),
        false,
      );
      if (!first.ok) return { ok: false, error: first.error };
    }
    await preserveCurrentFicheIssue(normalized.id);
    const reissued = await assignFicheReference(normalized.id, normalized.hired_at || "", true);
    if (!reissued.ok) return { ok: false, error: reissued.error };
  }
  const payload = employeePayloadFromValues(normalized, activeFields);
  const result = await upsertHrEmployee(payload);
  if (!result.ok) return { ok: false, error: result.error };
  const fiche = await getHrEmployeeFiche(result.data.id);
  const saved = fiche.ok ? fiche.data : null;
  if (!saved?.fiche_done_at) {
    return {
      ok: false,
      error:
        "Documents obligatoires manquants. Téléversez-les, puis enregistrez la fiche. · الوثائق الإجبارية ناقصة. ارفعوها ثم احفظوا البطاقة.",
      fiche: saved,
    };
  }
  if (!options?.newEntry) {
    const issued = await assignFicheReference(result.data.id, normalized.hired_at || "", false);
    if (!issued.ok) return { ok: false, error: issued.error, fiche: saved };
  }
  onStored?.();
  if (!options?.newEntry && !printedFicheChanged(previous, normalized, activeFields)) {
    return {
      ok: true,
      fiche: saved,
      info: "Fiche enregistrée. Aucun changement imprimé : l'ancienne fiche PDF est conservée.",
    };
  }
  if (
    !options?.newEntry &&
    ficheDates.length &&
    !confirmAnotherCopy("Fiche de renseignements", "بطاقة المعلومات", ficheDates)
  ) {
    return {
      ok: true,
      fiche: saved,
      info: "Fiche enregistrée. L'ancienne fiche PDF est conservée.",
    };
  }
  const cardNumber = (saved?.fiche_reference ?? "").trim();
  let info = cardNumber ? `Fiche enregistrée. Carte ${cardNumber}.` : "Fiche enregistrée.";
  try {
    const archived = await archiveEmployeeFicheRenseignements(result.data.id, {
      keepPreviousFile: true,
    });
    const savedLabel = cardNumber ? `Fiche enregistrée. Carte ${cardNumber}.` : "Fiche enregistrée.";
    info = archived.ok
      ? `${savedLabel} PDF : ${archived.data.file_name}`
      : `${savedLabel} PDF plus tard : ${archived.error}`;
  } catch {
    info = cardNumber
      ? `Fiche enregistrée. Carte ${cardNumber}. Génération PDF reportée.`
      : "Fiche enregistrée. Génération PDF reportée.";
  }
  if (priorArchiveError) {
    info = `${info} L'ancienne fiche PDF n'a pas été régénérée : ${priorArchiveError}`;
  }
  return { ok: true, fiche: saved, info };
}

import { dayFirstToIso, isoToDayFirst } from "@/lib/hr/day-first-date";
import { matriculeKey } from "@/lib/hr/contract-import";
import type { ExistingEmployee } from "@/lib/hr/employee-import";
import {
  matchCloseName,
  matchStrongIdentity,
  reviewLiveFiche,
  type PersonHit,
} from "@/lib/hr/employee-matricule";

export type IdentityDecision =
  | { ok: true; values: Record<string, string>; note?: string }
  | { ok: false; error: string };

function ask(message: string) {
  return typeof window === "undefined" || window.confirm(message);
}

/** Calendar day as AAAA-MM-JJ, from an ISO value or from JJ/MM/AAAA. */
export function hireDay(value: string | undefined) {
  const text = (value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  return dayFirstToIso(text) ?? "";
}

/** Date shown in the recruitment box, when that box holds a complete day. */
export function visibleHiredAt(fallback: string) {
  if (typeof document === "undefined") return fallback;
  const input = document.querySelector<HTMLInputElement>('[data-fiche-field="hired_at"]');
  if (!input) return fallback;
  return hireDay(input.value) || fallback;
}

function knownMessage(person: PersonHit) {
  return (
    `Employé déjà connu : ${person.name}, matricule ${person.matricule}.\n` +
    `La fiche sera mise à jour et l'ancienne fiche PDF conservée.`
  );
}

function closeMessage(person: PersonHit) {
  const born = person.birthDate ? `, né(e) le ${person.birthDate}` : "";
  return (
    `Ressemble à ${person.name} (${person.matricule})${born}.\n` +
    `Même personne ?`
  );
}

/**
 * Applies the matricule rules on every fiche save.
 * A manual number that is not the expected one is refused.
 * `newEntry` keeps the same matricule and archives the previous fiche under its own reference.
 */
export function confirmFicheIdentity(
  values: Record<string, string>,
  existing: ExistingEmployee[],
  manualMatricule: boolean,
  options?: { newEntry?: boolean; previousHiredAt?: string },
): IdentityDecision {
  if (options?.newEntry) {
    const hired = hireDay(values.hired_at);
    if (!values.id || !values.matricule.trim()) {
      return { ok: false, error: "Ouvrez la fiche existante : le matricule est conservé. · افتحوا البطاقة الحالية: الرقم التسلسلي يبقى." };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(hired)) {
      return { ok: false, error: "Indiquez la date de la nouvelle entrée : jour, mois et année." };
    }
    const previous = hireDay(options.previousHiredAt);
    if (previous && hired === previous) {
      const shown = isoToDayFirst(previous) || previous;
      return {
        ok: false,
        error: `La nouvelle entrée doit avoir une date différente de la date actuelle de la carte (${shown}). · تاريخ الدخول الجديد يجب أن يختلف عن تاريخ البطاقة الحالية (${shown}).`,
      };
    }
    return {
      ok: true,
      values: { ...values, hired_at: hired },
      note: `Nouvelle entrée. Matricule ${values.matricule.trim()} conservé. L'ancienne fiche reste archivée avec son numéro.`,
    };
  }

  const strong = matchStrongIdentity(values, existing);
  if (strong.conflict) return { ok: false, error: strong.conflict };
  if (strong.person) {
    if (!ask(knownMessage(strong.person))) return { ok: false, error: "Enregistrement annulé." };
    return {
      ok: true,
      values: { ...values, id: strong.person.id, matricule: strong.person.matricule },
      note: `Matricule conservé : ${strong.person.matricule}.`,
    };
  }

  const close = matchCloseName(values, existing);
  if (close && ask(closeMessage(close))) {
    return {
      ok: true,
      values: { ...values, id: close.id, matricule: close.matricule },
      note: `Même personne, matricule ${close.matricule} conservé.`,
    };
  }

  if (values.id) return { ok: true, values };

  const planned = close
    ? reviewLiveFiche(values, existing, "other")
    : reviewLiveFiche(values, existing);
  if (planned.status === "conflict" || planned.status === "duplicate" || planned.status === "confirm") {
    return { ok: false, error: planned.issues[0] || planned.warnings[0] || "Matricule refusé." };
  }
  const expected = planned.expectedMatricule || planned.matricule;
  if (planned.employeeId) {
    if (!ask(knownMessage({ id: planned.employeeId, matricule: expected, name: planned.name, birthDate: "" }))) {
      return { ok: false, error: "Enregistrement annulé." };
    }
    return { ok: true, values: { ...values, id: planned.employeeId, matricule: expected } };
  }
  if (!manualMatricule || !values.matricule.trim()) {
    return {
      ok: true,
      values: { ...values, matricule: expected },
      note: planned.warnings.find((warning) => warning.includes("ordre non vérifié")),
    };
  }
  if (matriculeKey(values.matricule) !== matriculeKey(expected)) {
    return {
      ok: false,
      error: `Matricule ${values.matricule}, matricule attendu ${expected}. Le numéro suit l'année d'embauche, sans combler les trous.`,
    };
  }
  return { ok: true, values: { ...values, matricule: expected } };
}

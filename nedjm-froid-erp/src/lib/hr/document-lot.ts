import { addDaysIso } from "@/lib/hr/mission-order";
import { dayBefore, OPEN_PRINCIPAL_STATUSES } from "@/lib/hr/principal-contract";
import { coversWorkPeriod, hasOpenWorkContract } from "@/lib/hr/work-cycle";

export const LOT_KINDS = ["contrat", "mission", "conge"] as const;
export type LotKind = (typeof LOT_KINDS)[number];

export type RenewalSource = {
  id: string;
  start_date: string;
  end_date: string | null;
  status: string;
  affectation_principale: boolean;
};

export type RenewalClose = { id: string; end_date: string; keptEnd: boolean };

const OPEN = new Set<string>(OPEN_PRINCIPAL_STATUSES);

function shown(iso: string) {
  return iso.split("-").reverse().join("/");
}

/** The principal contract a renewal copies. An open one wins over an older ended one. */
export function pickRenewalSource<T extends RenewalSource>(rows: readonly T[]): T | null {
  const principals = rows.filter((row) => row.affectation_principale);
  if (!principals.length) return null;
  const open = principals.filter((row) => OPEN.has(row.status));
  const pool = open.length ? open : principals;
  return [...pool].sort((a, b) => b.start_date.localeCompare(a.start_date))[0] ?? null;
}

/**
 * A renewal never overwrites the old contract.
 * When that contract already has an end date, the date stays and the row is only marked ended.
 * An open-ended contract is closed the day before the new start, because a second principal cannot overlap it.
 */
export function renewalPlan(
  source: RenewalSource,
  nextStart: string,
): { ok: true; close: RenewalClose | null } | { ok: false; error: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nextStart)) {
    return { ok: false, error: "Date de début requise. · تاريخ البداية مطلوب." };
  }
  if (nextStart <= source.start_date) {
    const since = shown(source.start_date);
    return {
      ok: false,
      error: `Le nouveau contrat doit commencer après le ${since}. · يجب أن يبدأ العقد الجديد بعد ${since}.`,
    };
  }
  const open = source.affectation_principale && OPEN.has(source.status);
  if (!open) {
    if (source.end_date && nextStart <= source.end_date) {
      const end = shown(source.end_date);
      return {
        ok: false,
        error: `Le nouveau contrat doit commencer après la fin du précédent (${end}). · يجب أن يبدأ العقد الجديد بعد نهاية العقد السابق (${end}).`,
      };
    }
    return { ok: true, close: null };
  }
  if (source.end_date) {
    if (nextStart <= source.end_date) {
      const end = shown(source.end_date);
      return {
        ok: false,
        error: `Le nouveau contrat doit commencer après la fin du précédent (${end}). · يجب أن يبدأ العقد الجديد بعد نهاية العقد السابق (${end}).`,
      };
    }
    return { ok: true, close: { id: source.id, end_date: source.end_date, keptEnd: true } };
  }
  const closeEnd = dayBefore(nextStart);
  if (closeEnd < source.start_date) {
    return {
      ok: false,
      error: "La nouvelle date tombe pendant le contrat en cours. · التاريخ الجديد يقع داخل العقد الحالي.",
    };
  }
  return { ok: true, close: { id: source.id, end_date: closeEnd, keptEnd: false } };
}

/** First day of the next contract: the day after the current end, otherwise today when it is already later. */
export function suggestContractDates(source: Pick<RenewalSource, "start_date" | "end_date">, today: string) {
  const afterEnd = source.end_date ? addDaysIso(source.end_date, 1) : today;
  const start = afterEnd > source.start_date ? afterEnd : addDaysIso(source.start_date, 1);
  return { start_date: start, end_date: "" };
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export type LotEligibilityContract = RenewalSource & { employee_id: string };

/**
 * Who may receive this document.
 * A renewal needs a saved information card and a principal contract.
 * A mission or a leave needs an open contract, and once the period is known that contract must cover every day of it.
 */
export function eligibleEmployeeIds(
  kind: LotKind,
  employees: readonly { id: string; fiche: boolean }[],
  contracts: readonly LotEligibilityContract[],
  period?: { start: string; end: string },
): Set<string> {
  const byEmployee = new Map<string, LotEligibilityContract[]>();
  for (const contract of contracts) {
    const list = byEmployee.get(contract.employee_id) ?? [];
    list.push(contract);
    byEmployee.set(contract.employee_id, list);
  }
  const start = period?.start && ISO_DAY.test(period.start) ? period.start : "";
  const end = period?.end && ISO_DAY.test(period.end) && period.end >= start ? period.end : start;
  const ids = new Set<string>();
  for (const employee of employees) {
    const mine = byEmployee.get(employee.id) ?? [];
    if (kind === "contrat") {
      if (employee.fiche && pickRenewalSource(mine)) ids.add(employee.id);
      continue;
    }
    if (!hasOpenWorkContract(mine, employee.id)) continue;
    if (start && !mine.some((contract) => coversWorkPeriod(contract, start, end))) continue;
    ids.add(employee.id);
  }
  return ids;
}

/** Why this worker is absent from the list. Null means the document can be prepared for them. */
export function employeeCoverNote(
  kind: LotKind,
  employee: { id: string; fiche: boolean },
  contracts: readonly LotEligibilityContract[],
  periods: readonly { start: string; end: string }[],
): string | null {
  const mine = contracts.filter((contract) => contract.employee_id === employee.id);
  if (kind === "contrat") {
    if (!employee.fiche) return "La fiche n'est pas enregistrée. · البطاقة غير محفوظة.";
    if (!pickRenewalSource(mine)) return "Pas de contrat principal. · لا يوجد عقد رئيسي.";
    return null;
  }
  if (!hasOpenWorkContract(mine, employee.id)) return "Pas de contrat ouvert. · لا يوجد عقد مفتوح.";
  for (const period of periods) {
    if (!ISO_DAY.test(period.start)) continue;
    const end = period.end && ISO_DAY.test(period.end) && period.end >= period.start ? period.end : period.start;
    if (mine.some((contract) => coversWorkPeriod(contract, period.start, end))) continue;
    const label = period.start === end ? shown(period.start) : `${shown(period.start)} – ${shown(end)}`;
    return `Le contrat ne couvre pas ${label}. · العقد لا يغطي ${label}.`;
  }
  return null;
}

/** One row can describe several copies of a mission or a leave. A renewal stays a single contract. */
export const LOT_COPY_MAX = 12;

export type LotSpan = "workers" | "periods";
export type LotDateSpan = { start: string; end: string };

export function lotHeadcount(kind: LotKind | "", count: number | undefined): number {
  if (kind !== "mission" && kind !== "conge") return 1;
  const n = Math.floor(Number(count));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(LOT_COPY_MAX, n);
}

/** Several workers share one period. Several periods belong to one worker. A count of one is always a single document. */
export function lotSpan(kind: LotKind | "", count: number | undefined, span: LotSpan | undefined): LotSpan {
  if (lotHeadcount(kind, count) < 2) return "workers";
  return span === "periods" ? "periods" : "workers";
}

/** The workers who each receive one copy. Period mode keeps a single worker. An absent list keeps the worker already chosen. */
export function lotCrew(
  kind: LotKind | "",
  employeeId: string,
  crew: readonly string[] | undefined,
  count: number | undefined,
  span?: LotSpan,
): string[] {
  const limit = lotSpan(kind, count, span) === "periods" ? 1 : lotHeadcount(kind, count);
  const source = crew ?? (employeeId ? [employeeId] : []);
  const unique: string[] = [];
  for (const id of source) {
    if (!id || unique.includes(id)) continue;
    unique.push(id);
    if (unique.length === limit) break;
  }
  return unique;
}

/** One shared period, or one period per copy. The first stored period keeps the dates already typed. */
export function lotPeriods(
  kind: LotKind | "",
  count: number | undefined,
  span: LotSpan | undefined,
  shared: LotDateSpan,
  periods: readonly LotDateSpan[] | undefined,
): LotDateSpan[] {
  if (lotSpan(kind, count, span) !== "periods") return [shared];
  const source = periods?.length ? periods.map((period) => ({ start: period.start, end: period.end })) : [shared];
  const sized = [...source];
  while (sized.length < lotHeadcount(kind, count)) sized.push({ start: "", end: "" });
  return sized.slice(0, lotHeadcount(kind, count));
}

/** Contracts first, so a renewal covers the missions and leaves of the same batch. */
export function lotKindRank(kind: LotKind) {
  if (kind === "contrat") return 0;
  if (kind === "mission") return 1;
  return 2;
}

export type LotOutcomeTone = "success" | "warning" | "danger";

export type LotOutcomeLine = {
  title: string;
  detail: string | null;
  tone: LotOutcomeTone;
};

const ARCHIVE_MARK = /archive non créée\s*:\s*/i;

function looksTechnical(text: string) {
  return /duplicate key|unique constraint|violates|sqlstate|null value in column|hr_employee_files_/i.test(text);
}

/** Turns a batch result into one readable line. Database errors stay out of the sentence. */
export function lotOutcomeLine(message: string, ok: boolean): LotOutcomeLine {
  const text = message.replace(/\s+/g, " ").trim();
  const splitAt = text.search(ARCHIVE_MARK);
  const head = (splitAt >= 0 ? text.slice(0, splitAt) : text).replace(/[.\s]+$/, "");
  const archive = splitAt >= 0 ? text.slice(splitAt).replace(ARCHIVE_MARK, "").trim() : "";
  if (!ok) {
    return {
      title: head || "Document refusé",
      detail: looksTechnical(text) || text.length > 220 ? "Ce document n'a pas pu être enregistré." : text,
      tone: "danger",
    };
  }
  if (!archive) return { title: head || "Document enregistré", detail: null, tone: "success" };
  const duplicate = /duplicate key|unique constraint|hr_employee_files_one_type/i.test(archive);
  return {
    title: head || "Document enregistré",
    detail: duplicate
      ? "Une archive de ce type existe déjà pour cet employé. Le document est enregistré, et le PDF n'a pas été ajouté une seconde fois."
      : looksTechnical(archive) || archive.length > 180
        ? "Le document est enregistré. L'archive PDF n'a pas pu être créée."
        : archive.replace(/[.\s]+$/, "") + ".",
    tone: "warning",
  };
}

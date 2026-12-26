import {
  applyContributions,
  sumContributions,
  type AppliedContribution,
  type ContributionRate,
} from "@/lib/hr/contributions";
import { exactAmount } from "@/lib/hr/exact-amount";

export const SALARY_CATEGORIES = ["1", "2", "3", "4", "5"] as const;
export type SalaryCategory = (typeof SALARY_CATEGORIES)[number];
/** Class 5 = retenues, except nature « remboursement » which is added to the net. */
export const RETENUE_CATEGORY: SalaryCategory = "5";

/** Class 5 is withheld from the net. A remboursement in that class is entered positive and added. */
export function class5Withheld(category: string | null | undefined, nature: string | null | undefined) {
  return category === RETENUE_CATEGORY && nature !== "remboursement";
}

export function isSalaryCategory(value: unknown): value is SalaryCategory {
  return SALARY_CATEGORIES.includes(String(value) as SalaryCategory);
}

export const NEGATIVE_AMOUNT_ERROR =
  "Montant négatif accepté seulement en classe 5 (retenues). · المبلغ السالب مقبول فقط في الصنف 5 (الاقتطاعات).";

export function amountAllowedForClass(category: string | null | undefined, amount: number) {
  return amount >= 0 || category === RETENUE_CATEGORY;
}
export type SalaryUnit = "day" | "month" | "percent" | "presence_day" | "month_days";
export type SalaryNature =
  | "indemnite"
  | "prime"
  | "rappel"
  | "remboursement"
  | "retenue";
export type LineSource =
  | "base"
  | "site"
  | "contract"
  | "employee"
  | "exception"
  | "advance"
  | "overtime"
  | "exit"
  | "poste";
export type LineUnit = SalaryUnit | "hour";

export type PayrollRubrique = {
  id: string;
  code: string;
  label_ar: string;
  label_fr: string;
  nature: SalaryNature;
  unit: SalaryUnit;
  category: SalaryCategory;
  cotisable: boolean;
  taxable: boolean;
  is_active: boolean;
};

export type PayrollAssignment = {
  rubrique_id: string;
  employee_id: string | null;
  site_id: string | null;
  contract_id: string | null;
  poste_id?: string | null;
  amount: number;
  unit?: SalaryUnit | null;
  is_active: boolean;
  /** WORK (default) = days actually worked; CRP = paid only on récupération days. */
  period_scope?: "WORK" | "CRP" | null;
};

export function isCrpAssignment(a: Pick<PayrollAssignment, "period_scope">) {
  return a.period_scope === "CRP";
}

export type SalaryGridRow = {
  poste_id: string;
  grade: string;
  base_monthly: number;
  net_ref_monthly: number | null;
  effective_from: string;
};

/** Grid row in force at `asOf` for a poste and grade. */
export function gridAsOf(grid: SalaryGridRow[], posteId: string | null | undefined, grade: string | null | undefined, asOf: string) {
  if (!posteId) return null;
  const g = (grade || "A").toUpperCase();
  let best: SalaryGridRow | null = null;
  for (const row of grid) {
    if (row.poste_id !== posteId || row.grade.toUpperCase() !== g || row.effective_from > asOf) continue;
    if (!best || row.effective_from > best.effective_from) best = row;
  }
  return best;
}

export type PayrollException = {
  id: string;
  employee_id: string;
  rubrique_id: string;
  amount: number;
  period_year: number;
  period_month: number;
  duration_mode: "once" | "until";
  until_year: number | null;
  until_month: number | null;
  status_code: "DRAFT" | "APPROVED" | "CANCELLED";
  is_active: boolean;
  unit?: SalaryUnit | null;
};

export type PayrollLine = {
  rubrique_id: string | null;
  exception_id: string | null;
  advance_id?: string | null;
  source_code: LineSource;
  code: string;
  label_ar: string;
  label_fr: string;
  category: SalaryCategory;
  nature: SalaryNature;
  unit: LineUnit;
  cotisable: boolean;
  taxable: boolean;
  quantity: number;
  unit_amount: number;
  amount: number;
  sort_order: number;
};

export type PayrollSummary = {
  lines: PayrollLine[];
  days_worked: number;
  days_paid: number;
  gross_cotisable: number;
  taxable_gross: number;
  employee_ss: number;
  employer_ss: number;
  cacobatph: number;
  intemperies_employee: number;
  intemperies_employer: number;
  extra_contributions: AppliedContribution[];
  extra_employee: number;
  extra_employer: number;
  irg_base: number;
  irg_amount: number;
  net_payable: number;
};

export type LegalPayrollRates = {
  cnasEmployee: number;
  cnasEmployer: number;
  cnasFos: number;
  cacobatph: number;
  intemperiesEmployee: number;
  intemperiesEmployer: number;
  appliesCacobatph: boolean;
  appliesIntemperies: boolean;
  irgAmount: number;
  /** User-defined contributions due for this employee (unit 05). */
  extraContributions?: readonly ContributionRate[];
};

export function salaryClassFlags(category: string): { cotisable: boolean; taxable: boolean } {
  if (category === "1") return { cotisable: true, taxable: true };
  if (category === "2") return { cotisable: true, taxable: false };
  if (category === "3") return { cotisable: false, taxable: true };
  return { cotisable: false, taxable: false };
}

/** Suggested class from the code series (1xx → 1 … 5xx → 5); null when the code does not start with 1–5. */
export function suggestSalaryClass(code: string): SalaryCategory | null {
  const first = String(code ?? "").trim().charAt(0);
  return isSalaryCategory(first) ? first : null;
}

/** Centime rounding kept for modules outside the payslip, such as the attendance net. */
export function roundMoney(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function ymIndex(year: number, month: number) {
  return year * 12 + month;
}

export const PAYROLL_CONTRACT_STATUSES = ["DRAFT", "ACTIVE"] as const;

/** Open contracts, plus a closed contract in the month of its last day (final payslip). */
export function contractPayableInPeriod(
  c: { status: string; start_date: string; end_date: string | null },
  periodStart: string,
  periodEnd: string,
) {
  const end = c.end_date ? c.end_date.slice(0, 10) : null;
  if (c.status === "ENDED") {
    if (!end || end < periodStart || end > periodEnd) return false;
  } else if (!(PAYROLL_CONTRACT_STATUSES as readonly string[]).includes(c.status)) {
    return false;
  }
  return contractCoversPeriod(c.start_date.slice(0, 10), end, periodStart, periodEnd);
}

export type ContractPayrollRole = "payable" | "review";

/**
 * Who can receive a slip this month. Payable: open contract, or a closed contract
 * in the month of its last day. Review: a closed contract still covers an earlier
 * month, so a slip can be produced. The user chooses, at production, whether that
 * slip is for review or for payment; this role is only the fallback.
 */
export function contractPayrollRole(
  c: { status: string; start_date: string; end_date: string | null },
  periodStart: string,
  periodEnd: string,
): ContractPayrollRole | null {
  if (contractPayableInPeriod(c, periodStart, periodEnd)) return "payable";
  if (c.status !== "ENDED") return null;
  const end = c.end_date ? c.end_date.slice(0, 10) : null;
  if (!end || end <= periodEnd) return null;
  if (!contractCoversPeriod(c.start_date.slice(0, 10), end, periodStart, periodEnd)) return null;
  return "review";
}

export type PayslipPurpose = "review" | "payment";

/**
 * Review slips are produced and are not paid. An explicit choice wins.
 * Without one, a slip already computed keeps its flag; a new slip follows the
 * contract role (earlier months of a closed contract stay review).
 */
export function slipReviewOnly(input: {
  purpose: PayslipPurpose | null;
  existing: boolean | null;
  contractRoles: readonly ContractPayrollRole[];
}): boolean {
  if (input.purpose === "review") return true;
  if (input.purpose === "payment") return false;
  if (input.existing !== null) return input.existing;
  return input.contractRoles.length > 0 && input.contractRoles.every((role) => role === "review");
}

/** Choice stored on the payroll decision: one for the run, or one per employee. */
export function payslipPurposeFromScope(scope: unknown): {
  purpose: PayslipPurpose | null;
  byEmployee: Record<string, PayslipPurpose>;
} {
  const row = scope && typeof scope === "object" && !Array.isArray(scope) ? (scope as Record<string, unknown>) : {};
  const byEmployee: Record<string, PayslipPurpose> = {};
  const map = row.payslip_purposes;
  if (map && typeof map === "object" && !Array.isArray(map)) {
    for (const [id, value] of Object.entries(map as Record<string, unknown>)) {
      if (value === "review" || value === "payment") byEmployee[id] = value;
    }
  }
  const purpose = row.payslip_purpose;
  return { purpose: purpose === "review" || purpose === "payment" ? purpose : null, byEmployee };
}

/** What the decision screen shows when several choices share one request. */
export function payslipPurposeLabel(
  scope: unknown,
): "review" | "payment" | "mixed" | null {
  const { purpose, byEmployee } = payslipPurposeFromScope(scope);
  const values = [...(purpose ? [purpose] : []), ...Object.values(byEmployee)];
  if (values.length === 0) return null;
  return values.every((value) => value === values[0]) ? values[0] : "mixed";
}

export function contractCoversPeriod(
  startDate: string,
  endDate: string | null | undefined,
  periodStart: string,
  periodEnd: string,
) {
  if (!startDate || startDate > periodEnd) return false;
  if (endDate && endDate < periodStart) return false;
  return true;
}

export function resolvePayrollPeriod(year?: string, month?: string) {
  const now = new Date();
  const y = Number(year);
  const m = Number(month);
  return {
    year: Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : now.getFullYear(),
    month: Number.isInteger(m) && m >= 1 && m <= 12 ? m : now.getMonth() + 1,
  };
}

export function exceptionAppliesToPeriod(
  row: PayrollException,
  year: number,
  month: number,
) {
  if (!row.is_active || row.status_code !== "APPROVED") return false;
  const current = ymIndex(year, month);
  const start = ymIndex(row.period_year, row.period_month);
  if (row.duration_mode === "once") return current === start;
  if (row.until_year == null || row.until_month == null) return false;
  const until = ymIndex(row.until_year, row.until_month);
  return current >= start && current <= until;
}

const DAY_MS = 86_400_000;

function isoDayIndex(iso: string) {
  return Math.floor(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY_MS);
}

/** Days of the period covered by a contract (inclusive bounds, open end allowed). */
export function coveredDaysInPeriod(
  startDate: string,
  endDate: string | null | undefined,
  periodStart: string,
  periodEnd: string,
) {
  const from = Math.max(isoDayIndex(startDate), isoDayIndex(periodStart));
  const to = Math.min(endDate ? isoDayIndex(endDate) : Number.POSITIVE_INFINITY, isoDayIndex(periodEnd));
  return to >= from ? to - from + 1 : 0;
}

/**
 * Share of the monthly salary earned: calendar prorata of the contract's covered days,
 * minus 1/divisor per unpaid covered day. A fully paid month is exactly 1 whatever its length,
 * and split contracts (mid-month transfer) sum to 1.
 */
export function paidMonthFraction(input: {
  daysPaid: number;
  coveredDays: number;
  calendarDays: number;
  divisor: number;
}) {
  const cal = input.calendarDays > 0 ? input.calendarDays : 30;
  const den = input.divisor > 0 ? input.divisor : 30;
  const covered = Math.min(Math.max(input.coveredDays, 0), cal);
  const unpaid = Math.max(0, covered - Math.max(input.daysPaid, 0));
  const fraction = covered / cal - unpaid / den;
  return Math.min(1, Math.max(0, Math.round(fraction * 10_000) / 10_000));
}

export function quantityForUnit(
  unit: SalaryUnit,
  daysPaid: number,
  daysWorked: number,
  monthFraction: number,
) {
  if (unit === "day") return daysPaid;
  if (unit === "presence_day" || unit === "month_days") return daysWorked;
  return monthFraction;
}

type ContractForPeriod = {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string | null;
};

/**
 * One slip per employee and run: several principal contracts in the same month
 * (mid-month change) are merged on the most recent one, with their covered days summed.
 */
export function groupContractsByEmployee<T extends ContractForPeriod>(
  contracts: T[],
  periodStart: string,
  periodEnd: string,
): Array<{ contract: T; coveredDays: number; contractCount: number }> {
  const byEmp = new Map<string, T[]>();
  for (const c of contracts) {
    const list = byEmp.get(c.employee_id) ?? [];
    list.push(c);
    byEmp.set(c.employee_id, list);
  }
  return [...byEmp.values()].map((list) => {
    const sorted = [...list].sort((a, b) => b.start_date.localeCompare(a.start_date));
    const coveredDays = list.reduce(
      (sum, c) => sum + coveredDaysInPeriod(c.start_date, c.end_date, periodStart, periodEnd),
      0,
    );
    return { contract: sorted[0], coveredDays, contractCount: list.length };
  });
}

export type SalaryVersion = {
  id?: string;
  contract_id: string;
  effective_from: string;
  salaire_base_monthly: number;
  salaire_net_ref_monthly: number;
};

/** Version in force on `asOf` (latest effective_from ≤ asOf); null = contract fields apply. */
export function salaryVersionAt(versions: SalaryVersion[], contractId: string, asOf: string): SalaryVersion | null {
  let best: SalaryVersion | null = null;
  for (const v of versions) {
    if (v.contract_id !== contractId || v.effective_from.slice(0, 10) > asOf) continue;
    if (!best || v.effective_from > best.effective_from) best = v;
  }
  return best;
}

/** Salary of the version in force on `asOf` (latest effective_from ≤ asOf), else the contract fields. */
export function salaryAsOf(
  versions: SalaryVersion[],
  contractId: string,
  asOf: string,
  fallback: { base: number; net: number },
): { base: number; net: number } {
  const best = salaryVersionAt(versions, contractId, asOf);
  return best ? { base: best.salaire_base_monthly, net: best.salaire_net_ref_monthly } : fallback;
}

export type OvertimeSpec = { code: string; rate: number; label_fr: string; label_ar: string };

/** Overtime: hourly rate = base / legal monthly hours, paid hours × rate × (1 + premium). */
export function overtimeLines(input: {
  hours: Record<string, number>;
  baseMonthly: number;
  monthlyHours: number;
  specs: OvertimeSpec[];
}): PayrollLine[] {
  if (input.baseMonthly <= 0 || input.monthlyHours <= 0) return [];
  const hourly = input.baseMonthly / input.monthlyHours;
  const lines: PayrollLine[] = [];
  for (const spec of input.specs) {
    const qty = input.hours[spec.code] ?? 0;
    if (!(qty > 0)) continue;
    const unitAmount = exactAmount(hourly * (1 + spec.rate));
    lines.push({
      rubrique_id: null,
      exception_id: null,
      advance_id: null,
      source_code: "overtime",
      code: spec.code,
      label_ar: spec.label_ar,
      label_fr: spec.label_fr,
      category: "1",
      nature: "prime",
      unit: "hour",
      cotisable: true,
      taxable: true,
      quantity: exactAmount(qty),
      unit_amount: unitAmount,
      amount: exactAmount(qty * hourly * (1 + spec.rate)),
      sort_order: 0,
    });
  }
  return lines;
}

export type PayrollAdvance = {
  id: string;
  employee_id: string;
  kind: "ADVANCE" | "LOAN";
  principal_amount: number;
  installment_amount: number;
  start_year: number;
  start_month: number;
  status: "ACTIVE" | "CANCELLED";
};

/**
 * Monthly installments of active advances/loans started on or before the period, limited to
 * the remaining balance (principal − deducted in other runs) and to the net still available.
 */
export function advanceDeductionLines(input: {
  advances: PayrollAdvance[];
  deductedElsewhere: ReadonlyMap<string, number>;
  employeeId: string;
  year: number;
  month: number;
  availableNet: number;
  /** Exit month: the whole remaining balance is due. */
  settleAll?: boolean;
}): { lines: PayrollLine[]; capped: boolean } {
  const period = ymIndex(input.year, input.month);
  let available = Math.max(0, exactAmount(input.availableNet));
  let capped = false;
  const lines: PayrollLine[] = [];
  const due = input.advances
    .filter(
      (a) =>
        a.employee_id === input.employeeId &&
        a.status === "ACTIVE" &&
        ymIndex(a.start_year, a.start_month) <= period,
    )
    .sort((a, b) => ymIndex(a.start_year, a.start_month) - ymIndex(b.start_year, b.start_month));
  for (const adv of due) {
    const remaining = exactAmount(adv.principal_amount - (input.deductedElsewhere.get(adv.id) ?? 0));
    if (remaining <= 0) continue;
    const wanted = input.settleAll ? remaining : Math.min(adv.installment_amount, remaining);
    const amount = exactAmount(Math.min(wanted, available));
    if (amount < wanted) capped = true;
    if (amount <= 0) continue;
    available = exactAmount(available - amount);
    const loan = adv.kind === "LOAN";
    lines.push({
      rubrique_id: null,
      exception_id: null,
      advance_id: adv.id,
      source_code: "advance",
      code: loan ? "PRET" : "AVANCE",
      label_ar: loan ? "اقتطاع قرض" : "اقتطاع تسبيق",
      label_fr: loan ? "Remboursement prêt" : "Retenue avance",
      category: RETENUE_CATEGORY,
      nature: "retenue",
      unit: "month",
      cotisable: false,
      taxable: false,
      quantity: 1,
      unit_amount: amount,
      amount: -amount,
      sort_order: 0,
    });
  }
  return { lines, capped };
}

/** Final-settlement lines of a validated exit (positive = indemnité, negative = retenue). */
export function exitSettlementLines(
  lines: { code: string; label_fr: string; label_ar: string; category: SalaryCategory; amount: number }[],
): PayrollLine[] {
  return lines
    .filter((l) => Number.isFinite(l.amount) && l.amount !== 0)
    .map((l) => ({
      rubrique_id: null,
      exception_id: null,
      advance_id: null,
      source_code: "exit" as const,
      code: l.code,
      label_ar: l.label_ar,
      label_fr: l.label_fr,
      category: l.category,
      nature:
        l.amount < 0 || l.category === RETENUE_CATEGORY ? ("retenue" as const) : ("indemnite" as const),
      unit: "month" as const,
      ...salaryClassFlags(l.category),
      quantity: 1,
      unit_amount: exactAmount(Math.abs(l.amount)),
      amount: exactAmount(l.amount),
      sort_order: 0,
    }));
}

export function computeLineAmount(input: {
  unit: SalaryUnit;
  unitAmount: number;
  quantity: number;
  baseMonthly: number;
  nature: SalaryNature;
  category?: SalaryCategory;
  /** Days of the period month; `month_days` spreads the monthly amount over them. */
  calendarDays?: number;
}) {
  if (input.unit === "month_days") {
    const cal = input.calendarDays && input.calendarDays > 0 ? input.calendarDays : 30;
    const raw = (input.unitAmount * Math.min(Math.max(input.quantity, 0), cal)) / cal;
    const negative = class5Withheld(input.category, input.nature) || input.nature === "retenue";
    return exactAmount(negative ? -Math.abs(raw) : raw);
  }
  const qty = input.quantity;
  if (class5Withheld(input.category, input.nature)) {
    const raw =
      input.unit === "percent" ? input.baseMonthly * (input.unitAmount / 100) * qty : input.unitAmount * qty;
    return exactAmount(-Math.abs(raw));
  }
  if (input.unit === "percent") {
    const signed = input.nature === "retenue" ? -Math.abs(input.unitAmount) : input.unitAmount;
    return exactAmount(input.baseMonthly * (signed / 100) * qty);
  }
  const raw = input.unitAmount * qty;
  if (input.nature === "retenue") return exactAmount(-Math.abs(raw));
  return exactAmount(raw);
}

export function resolvePermanentAssignment(
  rubriqueId: string,
  assignments: PayrollAssignment[],
  ctx: { employeeId: string; siteId: string; contractId: string; posteId?: string | null },
): { amount: number; source: "site" | "contract" | "employee" | "poste"; unit: SalaryUnit | null } | null {
  const related = assignments.filter(
    (a) => a.rubrique_id === rubriqueId && a.is_active,
  );
  const emp = related.find((a) => a.employee_id === ctx.employeeId);
  if (emp) return { amount: emp.amount, source: "employee", unit: emp.unit ?? null };
  const ctr = related.find((a) => a.contract_id === ctx.contractId);
  if (ctr) return { amount: ctr.amount, source: "contract", unit: ctr.unit ?? null };
  const poste = ctx.posteId ? related.find((a) => a.poste_id === ctx.posteId) : undefined;
  if (poste) return { amount: poste.amount, source: "poste", unit: poste.unit ?? null };
  const site = related.find((a) => a.site_id === ctx.siteId);
  if (site) return { amount: site.amount, source: "site", unit: site.unit ?? null };
  return null;
}

type MergeablePayslipLine = {
  rubrique_id?: string | null;
  code: string;
  label_fr: string;
  unit: string;
  unit_amount: number;
  category?: string;
  nature: string;
  quantity: number;
  amount: number;
};

function asNature(value: string): SalaryNature {
  if (value === "retenue" || value === "prime" || value === "rappel" || value === "remboursement") return value;
  return "indemnite";
}

function sliceKey(line: MergeablePayslipLine) {
  const sign = line.amount < 0 ? "-" : "+";
  return `${line.rubrique_id ?? ""}|${line.code}|${line.unit}|${line.unit_amount}|${line.category ?? ""}|${line.nature}|${sign}`;
}

function isCrpPayslipLine(line: MergeablePayslipLine) {
  return line.label_fr.includes(CRP_LABEL_FR);
}

/**
 * The same rubrique, unit and amount on work days and récupération days is one entitlement.
 * The payslip shows it once, and the amount is the exact share of the days it covers.
 * Already stored slips are merged the same way when the bulletin is printed.
 */
export function mergeSameWorkAndCrpLines<T extends MergeablePayslipLine>(lines: T[], calendarDays: number): T[] {
  const crpAt = new Map<string, number>();
  lines.forEach((line, index) => {
    if (isCrpPayslipLine(line)) crpAt.set(sliceKey(line), index);
  });
  const consumed = new Set<number>();
  const merged: T[] = [];
  lines.forEach((line, index) => {
    if (consumed.has(index)) return;
    const match = isCrpPayslipLine(line) ? undefined : crpAt.get(sliceKey(line));
    if (match == null) {
      merged.push(line);
      return;
    }
    consumed.add(match);
    const quantity = exactAmount(line.quantity + lines[match].quantity);
    const unit = line.unit === "hour" ? null : line.unit;
    const amount =
      unit === "day" || unit === "presence_day" || unit === "month_days"
        ? computeLineAmount({
            unit,
            unitAmount: line.unit_amount,
            quantity,
            baseMonthly: 0,
            nature: asNature(line.nature),
            category: isSalaryCategory(line.category) ? line.category : undefined,
            calendarDays,
          })
        : exactAmount(line.amount + lines[match].amount);
    merged.push({ ...line, quantity, amount });
  });
  return merged;
}

/**
 * Work days and récupération days of one monthly amount are computed apart.
 * The slices must add up to the exact monthly amount for the days they cover.
 */
export function settleSplitMonthDays(lines: PayrollLine[], calendarDays: number): PayrollLine[] {
  const cal = calendarDays > 0 ? calendarDays : 30;
  const groups = new Map<string, number[]>();
  lines.forEach((line, index) => {
    if (line.unit !== "month_days" || !(line.unit_amount > 0)) return;
    const key = `${line.rubrique_id ?? line.code}|${line.unit_amount}`;
    const list = groups.get(key) ?? [];
    list.push(index);
    groups.set(key, list);
  });
  const next = lines.slice();
  for (const indexes of groups.values()) {
    if (indexes.length < 2) continue;
    const qty = indexes.reduce((sum, i) => sum + next[i].quantity, 0);
    const capped = Math.min(Math.max(qty, 0), cal);
    const expectedAbs = exactAmount((Math.abs(next[indexes[0]].unit_amount) * capped) / cal);
    const negative = next[indexes[0]].amount < 0;
    const expected = negative ? -expectedAbs : expectedAbs;
    const actual = exactAmount(indexes.reduce((sum, i) => sum + next[i].amount, 0));
    const drift = exactAmount(actual - expected);
    if (drift === 0) continue;
    const last = indexes[indexes.length - 1];
    next[last] = { ...next[last], amount: exactAmount(next[last].amount - drift) };
  }
  return next;
}

function toLine(
  rubrique: PayrollRubrique,
  source: LineSource,
  unitAmount: number,
  quantity: number,
  amount: number,
  sortOrder: number,
  exceptionId: string | null,
): PayrollLine {
  return {
    rubrique_id: rubrique.id,
    exception_id: exceptionId,
    source_code: source,
    code: rubrique.code,
    label_ar: rubrique.label_ar,
    label_fr: rubrique.label_fr,
    category: rubrique.category,
    nature: class5Withheld(rubrique.category, rubrique.nature) ? "retenue" : rubrique.nature,
    unit: rubrique.unit,
    ...salaryClassFlags(rubrique.category),
    quantity: exactAmount(quantity),
    unit_amount: unitAmount,
    amount,
    sort_order: sortOrder,
  };
}

export const CRP_LABEL_FR = " (récupération)";
export const CRP_LABEL_AR = " (عطلة تعويضية)";

/**
 * A payslip line keeps the name stored when it was calculated. Printing uses the
 * current rubrique name, and a recovery line keeps its recovery mark.
 */
export function payslipCatalogLabel(stored: string, catalog: string | null | undefined, mark: string) {
  const name = (catalog ?? "").trim();
  if (!name) return stored;
  if (!stored.includes(mark)) return name;
  return name.includes(mark) ? name : `${name}${mark}`;
}

/**
 * CRP rubrique line: per-day units pay each récupération day; monthly amounts and
 * percentages are spread over the days of the month.
 */
function crpLine(
  rub: PayrollRubrique,
  picked: { amount: number; source: LineSource; unit: SalaryUnit | null },
  daysCrp: number,
  calendarDays: number,
  baseMonthly: number,
  sortOrder: number,
): PayrollLine {
  const declared = picked.unit ?? rub.unit;
  const unit: SalaryUnit = declared === "month" ? "month_days" : declared;
  const qty = unit === "percent" ? daysCrp / calendarDays : daysCrp;
  const amount = computeLineAmount({
    unit,
    unitAmount: picked.amount,
    quantity: qty,
    baseMonthly,
    nature: rub.nature,
    category: rub.category,
    calendarDays,
  });
  const line = toLine({ ...rub, unit }, picked.source, picked.amount, qty, amount, sortOrder, null);
  return {
    ...line,
    label_fr: `${rub.label_fr}${CRP_LABEL_FR}`,
    label_ar: `${rub.label_ar}${CRP_LABEL_AR}`,
  };
}

export function buildPayrollLines(input: {
  employeeId: string;
  siteId: string;
  contractId: string;
  posteId?: string | null;
  baseMonthly: number;
  daysPaid: number;
  /** Days actually worked, récupération days excluded. */
  daysWorked: number;
  /**
   * Récupération (CRP) days: paid by the CRP rubriques only. The base salary, monthly class 5
   * retenues and per-day work rubriques skip them; other fixed work rubriques (monthly, percent)
   * stay whole and are not repeated by the same CRP rubrique.
   */
  daysCrp?: number;
  /** From paidMonthFraction: quantity of monthly and percent lines. */
  monthFraction: number;
  year: number;
  month: number;
  rubriques: PayrollRubrique[];
  assignments: PayrollAssignment[];
  exceptions: PayrollException[];
  /** Computed elsewhere (overtime, advances); sorted with the rest. */
  extraLines?: PayrollLine[];
}): PayrollLine[] {
  const lines: PayrollLine[] = [...(input.extraLines ?? [])];
  const calendarDays = new Date(input.year, input.month, 0).getDate();
  const daysCrp = Math.max(0, input.daysCrp ?? 0);
  const workDaysPaid = Math.max(0, input.daysPaid - daysCrp);
  const workAssignments = input.assignments.filter((a) => !isCrpAssignment(a));
  const crpAssignments = input.assignments.filter(isCrpAssignment);
  let sort = 10;
  const ctx = {
    employeeId: input.employeeId,
    siteId: input.siteId,
    contractId: input.contractId,
    posteId: input.posteId ?? null,
  };

  if (input.baseMonthly > 0) {
    const workShare = daysCrp > 0 && input.daysPaid > 0 ? workDaysPaid / input.daysPaid : 1;
    const qty = exactAmount(input.monthFraction * workShare);
    const amount = exactAmount(input.baseMonthly * input.monthFraction * workShare);
    lines.push({
      rubrique_id: null,
      exception_id: null,
      source_code: "base",
      code: "BASE",
      label_ar: "الأجر الأساسي",
      label_fr: "Salaire de base",
      category: "1",
      nature: "indemnite",
      unit: "month",
      cotisable: true,
      taxable: true,
      quantity: exactAmount(qty),
      unit_amount: input.baseMonthly,
      amount,
      sort_order: 1,
    });
  }

  const active = input.rubriques.filter((r) => r.is_active);
  /** Work rubriques paid as a fixed monthly amount or percent: a CRP copy would repeat them. */
  const fixedWork = new Set<string>();
  for (const rub of active) {
    const picked = resolvePermanentAssignment(rub.id, workAssignments, ctx);
    if (!picked) continue;
    const declared = picked.unit ?? rub.unit;
    const retenue = class5Withheld(rub.category, rub.nature);
    const perWorkedDay = retenue && declared === "month";
    const unit: SalaryUnit = perWorkedDay ? "month_days" : declared;
    const qty = perWorkedDay
      ? workDaysPaid
      : quantityForUnit(unit, workDaysPaid, input.daysWorked, input.monthFraction);
    const fixed = unit === "month" || unit === "percent";
    if (daysCrp > 0 && !fixed && !retenue && qty <= 0) continue;
    if (fixed) fixedWork.add(rub.id);
    const amount = computeLineAmount({
      unit,
      unitAmount: picked.amount,
      quantity: qty,
      baseMonthly: input.baseMonthly,
      nature: rub.nature,
      category: rub.category,
      calendarDays,
    });
    lines.push(toLine({ ...rub, unit }, picked.source, picked.amount, qty, amount, sort, null));
    sort += 10;
  }

  if (daysCrp > 0) {
    for (const rub of active) {
      if (fixedWork.has(rub.id)) continue;
      const picked = resolvePermanentAssignment(rub.id, crpAssignments, ctx);
      if (!picked) continue;
      const line = crpLine(rub, picked, daysCrp, calendarDays, input.baseMonthly, sort);
      lines.push(line);
      sort += 10;
    }
  }

  for (const ex of input.exceptions) {
    if (ex.employee_id !== input.employeeId) continue;
    if (!exceptionAppliesToPeriod(ex, input.year, input.month)) continue;
    const rub = active.find((r) => r.id === ex.rubrique_id);
    if (!rub) continue;
    const unit = ex.unit ?? rub.unit;
    const qty = quantityForUnit(unit, input.daysPaid, input.daysWorked, input.monthFraction);
    const amount = computeLineAmount({
      unit,
      unitAmount: ex.amount,
      quantity: qty,
      baseMonthly: input.baseMonthly,
      nature: rub.nature,
      category: rub.category,
      calendarDays,
    });
    lines.push(toLine({ ...rub, unit }, "exception", ex.amount, qty, amount, sort, ex.id));
    sort += 10;
  }

  return sortBySalaryClass(
    settleSplitMonthDays(mergeSameWorkAndCrpLines(lines, calendarDays), calendarDays),
  ).map((line, index) => ({
    ...line,
    sort_order: (index + 1) * 10,
  }));
}

function codeRank(code: string) {
  const digits = Number.parseInt(String(code).replace(/\D/g, ""), 10);
  return Number.isFinite(digits) ? Math.min(digits, 99_999) : 99_999;
}

export function salaryClassRank(row: {
  category: string;
  code: string;
  source_code?: string;
}) {
  if (row.source_code === "base" || row.code === "BASE") return 0;
  const cat = Number(row.category);
  const classPart = isSalaryCategory(row.category) ? cat : 9;
  return classPart * 100_000 + codeRank(row.code);
}

/** Payslip rows that are not salary rubriques: employee CNAS share and IRG. */
export const PAYSLIP_CNAS_SECTION = "CNAS";
export const PAYSLIP_IRG_SECTION = "IRG";

const PAYSLIP_SLOTS: Record<string, number> = {
  "1": 1,
  "2": 2,
  [PAYSLIP_CNAS_SECTION]: 3,
  "3": 4,
  [PAYSLIP_IRG_SECTION]: 5,
  "4": 6,
  "5": 7,
};

/**
 * Payslip order: classe 1, classe 2, CNAS salarié, classe 3, IRG, classe 4, classe 5 (retenues).
 * Rubriques sort by code inside their class; section rows keep their insertion order.
 */
export function payslipRank(row: { category: string; code: string; source_code?: string }) {
  if (row.source_code === "base" || row.code === "BASE") return 0;
  const slot = PAYSLIP_SLOTS[row.category] ?? 9;
  const isSection = row.category === PAYSLIP_CNAS_SECTION || row.category === PAYSLIP_IRG_SECTION;
  return slot * 1_000_000 + (isSection ? 0 : codeRank(row.code));
}

export function sortForPayslip<T extends { category: string; code: string; source_code?: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => payslipRank(a) - payslipRank(b));
}

export function sortBySalaryClass<T extends { category: string; code: string; source_code?: string }>(
  rows: T[],
): T[] {
  return [...rows].sort((a, b) => {
    const diff = salaryClassRank(a) - salaryClassRank(b);
    if (diff !== 0) return diff;
    return String(a.code).localeCompare(String(b.code), "fr", { numeric: true });
  });
}

export function summarizeLines(lines: PayrollLine[], rates: LegalPayrollRates): PayrollSummary {
  const grossCotisable = exactAmount(
    lines.filter((l) => l.cotisable).reduce((s, l) => s + l.amount, 0),
  );
  const taxableGross = exactAmount(
    lines.filter((l) => l.taxable).reduce((s, l) => s + l.amount, 0),
  );
  const gains = exactAmount(
    lines.filter((l) => l.nature !== "retenue").reduce((s, l) => s + l.amount, 0),
  );
  const retenues = exactAmount(
    lines
      .filter((l) => l.nature === "retenue" || class5Withheld(l.category, l.nature))
      .reduce((s, l) => s + (class5Withheld(l.category, l.nature) ? -Math.abs(l.amount) : l.amount), 0),
  );
  const baseSs = Math.max(0, grossCotisable);
  const employeeSs = exactAmount(baseSs * rates.cnasEmployee);
  // Décret 15-236: 25 % employer and 0.5 % FOS are separate. FOS must not be folded into cnasEmployer.
  const employerSs = exactAmount(baseSs * (rates.cnasEmployer + rates.cnasFos));
  const cacobatph = rates.appliesCacobatph ? exactAmount(baseSs * rates.cacobatph) : 0;
  const intemperiesEmployee = rates.appliesIntemperies
    ? exactAmount(baseSs * rates.intemperiesEmployee)
    : 0;
  const intemperiesEmployer = rates.appliesIntemperies
    ? exactAmount(baseSs * rates.intemperiesEmployer)
    : 0;
  const extra = applyContributions(rates.extraContributions ?? [], {
    cotisable: grossCotisable,
    taxable: taxableGross,
  });
  const extraEmployee = sumContributions(extra, "EMPLOYEE");
  const extraEmployer = sumContributions(extra, "EMPLOYER");
  const extraIrgRelief = exactAmount(
    extra.filter((c) => c.part === "EMPLOYEE" && c.reduces_irg).reduce((s, c) => s + c.amount, 0),
  );
  const irgBase = exactAmount(Math.max(0, taxableGross - employeeSs - extraIrgRelief));
  const irgAmount = exactAmount(Math.max(0, rates.irgAmount));
  const netPayable = exactAmount(
    gains + retenues - employeeSs - intemperiesEmployee - extraEmployee - irgAmount,
  );
  return {
    lines,
    days_worked: 0,
    days_paid: 0,
    gross_cotisable: grossCotisable,
    taxable_gross: taxableGross,
    employee_ss: employeeSs,
    employer_ss: employerSs,
    cacobatph,
    intemperies_employee: intemperiesEmployee,
    intemperies_employer: intemperiesEmployer,
    extra_contributions: extra,
    extra_employee: extraEmployee,
    extra_employer: extraEmployer,
    irg_base: irgBase,
    irg_amount: irgAmount,
    net_payable: netPayable,
  };
}

export function payrollLegalWarnings(input: {
  matricule: string;
  nss: string | null | undefined;
  baseMonthly: number;
  snmg: number;
  grossCotisable: number;
}): string[] {
  const who = input.matricule.trim() || "—";
  const warnings: string[] = [];
  if (input.grossCotisable > 0 && !String(input.nss ?? "").trim()) {
    warnings.push(`${who} : NSS manquant pour la déclaration CNAS · رقم الضمان ناقص`);
  }
  if (input.snmg > 0 && input.baseMonthly > 0 && input.baseMonthly < input.snmg) {
    warnings.push(`${who} : salaire de base < SNMG · الأجر الأساسي دون الأجر الوطني الأدنى`);
  }
  return warnings;
}

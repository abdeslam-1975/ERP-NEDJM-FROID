import {
  BULLETIN_AVANT_17_MARKER,
  DEFAULT_BULLETIN_SETTINGS,
  resolveBulletinLetterhead,
  type BulletinLegalRates,
  type HrBulletinSettings,
} from "@/lib/hr/bulletin-settings";
import QRCode from "qrcode";
import { formatDa, renderTemplate } from "@/lib/doc/engine";
import { frenchExactAmountWords } from "@/lib/hr/doc-format";
import { exactAmount, formatExactAmount, formatExactDailyRate } from "@/lib/hr/exact-amount";
import { movementCounts } from "@/lib/doc/movement-labels";
import {
  PAYSLIP_CNAS_SECTION,
  PAYSLIP_IRG_SECTION,
  class5Withheld,
  mergeSameWorkAndCrpLines,
  sortForPayslip,
} from "@/lib/hr/payroll-calc";
import { baseDailyTaux, daysInMonth, legendCrpShare } from "@/lib/hr/attendance-movements";
import { explainMonthlyIrg, type IrgBracket, type IrgRule } from "@/lib/hr/irg-calc";

export type BulletinLine = {
  code: string;
  label: string;
  category: string;
  unit: string;
  source_code?: string;
  nombre: number;
  taux: number;
  tauxSuffix: string;
  gain: number | null;
  retenue: number | null;
  /** IRG is a barème, not a single rate. */
  hideTaux?: boolean;
  /** Separate Nbr / Base / Taux columns (null = empty cell): count, amount the rate applies to, unit rate. */
  nbr: number | null;
  /** Printed Nbr cell: day counts as « 28 j », other quantities without the day unit. */
  nbr_text: string;
  base: number | null;
  rate: number | null;
  rateSuffix: string;
  /** Printed Taux cell when the column is a unit label, such as « DA/j site » or « Par relève ». */
  taux_text: string;
  /** Combined BASE / QTÉ cell of the replacement payslip body. */
  base_qte: string;
  /** TAUX cell of the replacement payslip body. */
  taux_print: string;
};

/** Payslip line before the combined BASE / QTÉ and TAUX cells are filled. */
type BulletinLineDraft = Omit<BulletinLine, "base_qte" | "taux_print">;

export type BulletinCotisationRow = {
  organisme: string;
  assiette: string;
  taux_sal: string;
  part_sal: string;
  taux_pat: string;
  part_pat: string;
};

export type BulletinModel = {
  values: Record<string, string>;
  matricule: string;
  period_text: string;
  /** First and last day of the pay month (ISO). */
  period_from: string;
  period_to: string;
  lines: BulletinLine[];
  total_gain: number;
  total_retenue: number;
  net_payable: number;
  days_worked: number;
  days_weekend: number;
  days_rappel: number;
  days_abandon: number;
  days_leave: number;
  days_absence: number;
  days_by_code: Record<string, number>;
  employee_ss: number;
  employer_ss: number;
  /** Employer FOS (0.5 %), split out of employer_ss for its own box. */
  fos_amount: number;
  charges_salariales: number;
  charges_patronales: number;
  charges_totales: number;
  cout_global: number;
  base_cotisable: number;
  cacobatph: number;
  intemperies_employee: number;
  intemperies_employer: number;
  irg_base: number;
  irg_amount: number;
  /** Bulletin-only annual-leave counter (calendar year). Not the leave-request balance. */
  leave_ca: string;
  leave_sud: string;
  leave_taken: string;
  leave_balance: string;
  leave_previous: string;
  leave_acquis: string;
  jours_presence: string;
  jours_crp: string;
  rotations_text: string;
  jours_mois: string;
  /** Four fixed movement columns, then the other movement types that have days. */
  mouvements: { label: string; value: string }[];
  mv_cols: number;
  cotisations: BulletinCotisationRow[];
  cot_part_sal: string;
  cot_taux_pat: string;
  cot_part_pat: string;
  charges_a_payer: string;
  exercice: string;
  activity_line: string;
  regime_line: string;
  observation: string;
  observation_days: string;
  treasury_previous: string;
  treasury_net: string;
  treasury_transfer: string;
  treasury_remainder: string;
  bulletin_ref: string;
  qr_src: string;
  footer_note: string;
  net_words: string;
  edited_at: string;
  sha256: string;
  cnas_pat_pct: number | null;
  /** Visible columns of the contributions table, so the title spans the full width. */
  cot_cols: number;
  payment_mode: string;
  payment_date: string;
  account_no: string;
  account_key: string;
  review_only: boolean;
  layout: HrBulletinSettings;
  rates: BulletinLegalRates;
  /** Applied IRG / CNAS / CACOBATPH regime labels. */
  compliance: { irg: string; cnas: string; cacobatph: string } | null;
  /** Principal barème, the two secondary IRG scales and how the amount was reached. */
  irg: BulletinIrgData | null;
};

export type BulletinIrgData = {
  brackets: { from: number; to: number | null; rate_pct: number }[];
  abatement: { rate_pct: number; min: number; max: number } | null;
  exempt_max: number | null;
  lissage: { min: number; max: number } | null;
  mode: "EXEMPT" | "FIXED" | "BAREME";
  fixed_rate_pct: number | null;
  base: number;
  raw: number;
  abatement_amount: number;
  lissage_applied: boolean;
  zone_tax_pct: number;
  exempt: boolean;
  amount: number;
};

export { formatDa };

export function formatDateDot(iso: string | null | undefined) {
  if (!iso) return "";
  const d = iso.slice(0, 10);
  const [y, m, day] = d.split("-");
  if (!y || !m || !day) return iso;
  return `${day}.${m}.${y}`;
}

export function periodLabel(year: number, month: number, months: string[]) {
  return `${months[month - 1] ?? month} / ${year}`;
}

function periodBounds(year: number, month: number) {
  const mm = String(month).padStart(2, "0");
  return {
    period_from: `${year}-${mm}-01`,
    period_to: `${year}-${mm}-${String(daysInMonth(year, month)).padStart(2, "0")}`,
  };
}

type SourceLine = {
  code: string;
  label_fr: string;
  nature: string;
  unit: string;
  category?: string;
  quantity: number;
  unit_amount: number;
  amount: number;
  cotisable?: boolean;
  taxable?: boolean;
};

function mapBaseCode(code: string, settings: HrBulletinSettings) {
  if (code === "BASE") return settings.base_code;
  return code;
}

function mapBaseLabel(code: string, label: string, settings: HrBulletinSettings) {
  if (code === "BASE") return settings.base_label;
  return bulletinRubricLabel(label);
}

/** Uppercase payslip label, with the missing accent restored on RELÈVE. */
export function bulletinRubricLabel(label: string) {
  return label.toUpperCase().replace(/\bRELEVE\b/g, "RELÈVE");
}

const DAY_NBR_UNITS = new Set(["day", "presence_day", "month_days"]);

function isDayNbr(line: Pick<BulletinLine, "nbr" | "unit" | "source_code" | "code">, baseCode: string) {
  if (line.nbr == null) return false;
  if (line.source_code === "base" || line.code === baseCode) return true;
  return DAY_NBR_UNITS.has(line.unit);
}

/** « 28 j » for a day count, « 1 » for a quantity that is not a day. */
export function formatBulletinNbr(n: number | null, day: boolean) {
  if (n == null || !Number.isFinite(n)) return "";
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  const raw = Number.isInteger(abs) ? String(abs) : abs.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  const [int, dec] = raw.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const body = dec ? `${grouped},${dec}` : grouped;
  return `${sign}${body}${day ? " j" : ""}`;
}

function formatLeaveDays(n: number, signed: boolean) {
  const sign = signed ? (n > 0 ? "+" : n < 0 ? "-" : "") : n < 0 ? "-" : "";
  const [int, dec] = Math.abs(n).toFixed(2).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${sign}${grouped},${dec} j`;
}

/**
 * Payslip counter only: +2,50 j and +0,83 j for each month from January through the bulletin month,
 * minus the annual-leave days pointed on this bulletin. January with nothing taken prints 3,33 j.
 * The leave-request balance (rate × months since hire) is left unchanged.
 */
export function bulletinLeaveCounter(month: number, takenThisMonth: number) {
  const m = Math.min(12, Math.max(1, Math.trunc(month) || 1));
  const takenCenti = Math.round((Number.isFinite(takenThisMonth) ? takenThisMonth : 0) * 100);
  const accruedCenti = (250 + 83) * m;
  return {
    ca: formatLeaveDays(2.5, true),
    sud: formatLeaveDays(0.83, true),
    taken: formatLeaveDays(takenCenti / 100, false),
    balance: formatLeaveDays((accruedCenti - takenCenti) / 100, false),
  };
}

export function buildBulletinLines(input: {
  lines: SourceLine[];
  daysPaid: number;
  periodYear: number;
  periodMonth: number;
  grossCotisable: number;
  employeeSs: number;
  irgBase: number;
  irgAmount: number;
  ssRatePct: number;
  intemperiesEmployee?: number;
  intemperiesRatePct?: number;
  /** Employee share of the user-defined contributions (unit 05). */
  extraEmployee?: { code: string; label: string; base: number; ratePct: number; amount: number; group?: string }[];
  settings?: HrBulletinSettings;
}): BulletinLine[] {
  const settings = input.settings ?? DEFAULT_BULLETIN_SETTINGS;
  const rateCols = (base: number, ratePct: number) => ({
    nbr: null,
    base,
    rate: ratePct,
    rateSuffix: settings.unit_percent,
    taux_text: "",
  });
  const keepCodes = new Set([
    settings.base_code,
    settings.ss_code,
    settings.irg_code,
    settings.intemp_code,
  ]);
  const rows: BulletinLineDraft[] = mergeSameWorkAndCrpLines(input.lines, daysInMonth(input.periodYear, input.periodMonth))
    .filter((line) => {
      if (!settings.hide_zero_lines) return true;
      if (keepCodes.has(mapBaseCode(line.code, settings))) return true;
      return Math.abs(line.amount) > 0;
    })
    .map((line) => {
    const abs = Math.abs(line.amount);
    const classRetenue = class5Withheld(line.category, line.nature);
    const isRetenue = classRetenue || line.nature === "retenue" || line.amount < 0;
    const mapped = mapBaseCode(line.code, settings);
    const isBase = line.code === "BASE" || mapped === settings.base_code;
    let nombre = 0;
    let taux = 0;
    let tauxSuffix = settings.unit_da;
    let cols: Pick<BulletinLine, "nbr" | "base" | "rate">;
    if (line.unit === "percent") {
      taux = line.unit_amount;
      nombre = taux !== 0 ? abs / (taux / 100) : 0;
      tauxSuffix = settings.unit_percent;
      cols = { nbr: null, base: nombre, rate: taux };
    } else if (line.unit === "month_days") {
      nombre = line.quantity;
      taux = baseDailyTaux(Math.abs(line.unit_amount), input.periodYear, input.periodMonth);
      tauxSuffix = settings.unit_day;
      cols = { nbr: nombre, base: Math.abs(line.unit_amount), rate: taux };
    } else if (line.unit === "day" || line.unit === "presence_day") {
      nombre = line.quantity;
      taux = line.unit_amount;
      tauxSuffix = settings.unit_day;
      cols = { nbr: nombre, base: line.unit_amount, rate: null };
    } else if (isBase) {
      nombre = input.daysPaid;
      taux = baseDailyTaux(line.unit_amount, input.periodYear, input.periodMonth);
      tauxSuffix = settings.unit_day;
      cols = { nbr: nombre, base: line.unit_amount, rate: taux };
    } else {
      nombre = line.quantity;
      taux = line.unit_amount;
      tauxSuffix = settings.unit_da;
      cols = { nbr: nombre, base: taux, rate: null };
    }
    return {
      code: mapped,
      label: mapBaseLabel(line.code, line.label_fr, settings),
      category: isBase ? "1" : (line.category ?? "1"),
      unit: line.unit,
      source_code: isBase ? "base" : "",
      nombre,
      taux,
      tauxSuffix,
      gain: isRetenue ? null : abs,
      retenue: isRetenue ? (classRetenue ? Math.abs(line.amount) : abs) : null,
      ...cols,
      rateSuffix: cols.rate == null ? "" : tauxSuffix,
      taux_text:
        line.unit === "day" || line.unit === "presence_day"
          ? "DA/j site"
          : /\bREL[EÈ]VE\b/i.test(line.label_fr)
            ? "Par relève"
            : "",
      nbr_text: "",
    };
    });

  const hideZero = settings.hide_zero_lines;
  const statutory = (code: string) => {
    const at = rows.findIndex((r) => r.code === code);
    return at >= 0 ? rows.splice(at, 1)[0] : null;
  };
  const ssRow = statutory(settings.ss_code);
  if (ssRow) {
    rows.push({ ...ssRow, category: PAYSLIP_CNAS_SECTION });
  } else if (!hideZero || input.employeeSs > 0) {
    rows.push({
      code: settings.ss_code,
      label: settings.ss_label,
      category: PAYSLIP_CNAS_SECTION,
      unit: "percent",
      nombre: input.grossCotisable,
      taux: input.ssRatePct,
      tauxSuffix: settings.unit_percent,
      gain: null,
      retenue: input.employeeSs,
      ...rateCols(input.grossCotisable, input.ssRatePct),
      taux_text: "",
      nbr_text: "",
    });
  }
  const intempAmount = input.intemperiesEmployee ?? 0;
  const intempRow = statutory(settings.intemp_code);
  if (intempRow) {
    rows.push({ ...intempRow, category: PAYSLIP_CNAS_SECTION });
  } else if (intempAmount > 0) {
    rows.push({
      code: settings.intemp_code,
      label: settings.intemp_label,
      category: PAYSLIP_CNAS_SECTION,
      unit: "percent",
      nombre: input.grossCotisable,
      taux: input.intemperiesRatePct ?? 0,
      tauxSuffix: settings.unit_percent,
      gain: null,
      retenue: intempAmount,
      ...rateCols(input.grossCotisable, input.intemperiesRatePct ?? 0),
      taux_text: "",
      nbr_text: "",
    });
  }
  const extraRow = (extra: NonNullable<typeof input.extraEmployee>[number]): BulletinLineDraft => ({
    code: extra.code,
    label: extra.label.toUpperCase(),
    category: extra.group === "irg" ? PAYSLIP_IRG_SECTION : PAYSLIP_CNAS_SECTION,
    unit: "percent",
    nombre: extra.base,
    taux: extra.ratePct,
    tauxSuffix: settings.unit_percent,
    gain: null,
    retenue: extra.amount,
    ...rateCols(extra.base, extra.ratePct),
    taux_text: "",
    nbr_text: "",
  });
  const extras = (input.extraEmployee ?? []).filter((e) => e.amount > 0);
  for (const extra of extras.filter((e) => e.group !== "irg")) rows.push(extraRow(extra));
  const irgRow = statutory(settings.irg_code);
  const irgLine: BulletinLineDraft = {
    code: settings.irg_code,
    label: settings.irg_label,
    category: PAYSLIP_IRG_SECTION,
    unit: "month",
    nombre: input.irgBase,
    taux: 0,
    tauxSuffix: "",
    hideTaux: true,
    gain: null,
    retenue: input.irgAmount,
    nbr: null,
    base: input.irgBase,
    rate: null,
    rateSuffix: "",
    taux_text: "",
    nbr_text: "",
  };
  if (irgRow || !hideZero || input.irgAmount > 0) {
    rows.push(irgLine);
  }
  for (const extra of extras.filter((e) => e.group === "irg")) rows.push(extraRow(extra));
  return sortForPayslip(rows).map((row) => ({
    ...row,
    label: row.code === settings.base_code ? row.label : bulletinRubricLabel(row.label),
    nbr_text: nbrCell(row, settings.base_code),
    taux_text: row.taux_text || (/\bRELÈVE\b/.test(bulletinRubricLabel(row.label)) ? "Par relève" : ""),
    base_qte: baseQteCell(row, settings.base_code),
    taux_print: tauxPrintCell(row),
  }));
}

function qtyText(n: number) {
  return formatExactAmount(n);
}

function baseQteCell(row: BulletinLineDraft, baseCode: string) {
  if (row.nbr != null) {
    const qty = qtyText(row.nbr);
    if (/\bRELÈVE\b/.test(row.label)) return `${qty} rot.`;
    if (isDayNbr(row, baseCode)) return `${qty} j`;
    return qty;
  }
  if (row.base != null) return formatExactAmount(row.base);
  return "—";
}

function tauxPrintCell(row: BulletinLineDraft) {
  if (row.hideTaux || row.category === PAYSLIP_IRG_SECTION) return "Barème";
  if ((row.unit === "month_days" || row.source_code === "base") && row.base != null && row.taux) {
    const days = row.base / row.taux;
    if (Math.abs(days - Math.round(days)) < 1e-6 && Math.round(days) > 0) {
      return formatExactDailyRate(row.base, Math.round(days));
    }
  }
  if (row.rate != null) {
    if (row.rateSuffix.includes("%")) return pctCell(row.rate);
    return formatExactAmount(row.rate);
  }
  if (/\bRELÈVE\b/.test(row.label) && row.taux) return formatExactAmount(row.taux);
  if (row.nbr != null && row.taux) return formatExactAmount(row.taux);
  return "";
}

function pctCell(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  const fine = n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
  const digits = fine.split(".")[1]?.length ?? 0;
  const raw = digits > 2 ? fine : n.toFixed(2);
  const [int, dec] = raw.split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${dec ? `${grouped},${dec}` : grouped} %`;
}

function moneyCell(n: number) {
  return formatExactAmount(n);
}

function dayCell(n: number) {
  const value = Number.isFinite(n) ? n : 0;
  return Number.isInteger(value) ? `${value} j` : `${formatExactAmount(value)} j`;
}

function formatRotation(n: number) {
  if (!Number.isFinite(n)) return "0";
  return Number.isInteger(n) ? String(n) : formatExactAmount(n);
}

function cotisationRows(input: {
  year: number;
  base: number;
  employeeSs: number;
  employerSs: number;
  ssPct: number | null;
  patPct: number | null;
  fosAmount: number;
  fosPct: number | null;
  cacobatph: number;
  cacoPct: number | null;
  intempSal: number;
  intempPat: number;
  intempSalPct: number | null;
  intempPatPct: number | null;
  extras: NonNullable<BulletinSlipInput["extra_contributions"]>;
  irgBase: number;
  irgAmount: number;
}): BulletinCotisationRow[] {
  const rows: BulletinCotisationRow[] = [
    {
      organisme: "CNAS",
      assiette: moneyCell(input.base),
      taux_sal: pctCell(input.ssPct),
      part_sal: moneyCell(input.employeeSs),
      taux_pat: pctCell(input.patPct),
      part_pat: moneyCell(input.employerSs),
    },
    {
      organisme: "FNPOS",
      assiette: moneyCell(input.base),
      taux_sal: "—",
      part_sal: moneyCell(0),
      taux_pat: input.fosAmount > 0 ? pctCell(input.fosPct) : "0,00 %",
      part_pat: moneyCell(input.fosAmount),
    },
    {
      organisme: "CACOBATPH",
      assiette: moneyCell(input.cacobatph > 0 ? input.base : 0),
      taux_sal: "—",
      part_sal: moneyCell(0),
      taux_pat: input.cacobatph > 0 ? pctCell(input.cacoPct) : "0,00 %",
      part_pat: moneyCell(input.cacobatph),
    },
  ];
  if (input.intempSal > 0) {
    rows.push({
      organisme: "INTEMPÉRIES SAL.",
      assiette: moneyCell(input.base),
      taux_sal: pctCell(input.intempSalPct),
      part_sal: moneyCell(input.intempSal),
      taux_pat: "—",
      part_pat: moneyCell(0),
    });
  }
  if (input.intempPat > 0) {
    rows.push({
      organisme: "INTEMPÉRIES PAT.",
      assiette: moneyCell(input.base),
      taux_sal: "—",
      part_sal: moneyCell(0),
      taux_pat: pctCell(input.intempPatPct),
      part_pat: moneyCell(input.intempPat),
    });
  }
  for (const extra of input.extras) {
    if (!(extra.amount > 0)) continue;
    const ratePct = Math.round(extra.rate * 1_000_000) / 10_000;
    const employee = extra.part === "EMPLOYEE";
    rows.push({
      organisme: extra.label_fr.toUpperCase(),
      assiette: moneyCell(extra.base_amount),
      taux_sal: employee ? pctCell(ratePct) : "—",
      part_sal: moneyCell(employee ? extra.amount : 0),
      taux_pat: employee ? "—" : pctCell(ratePct),
      part_pat: moneyCell(employee ? 0 : extra.amount),
    });
  }
  rows.push({
    organisme: `IRG — Barème ${input.year}`,
    assiette: moneyCell(input.irgBase),
    taux_sal: "Barème",
    part_sal: moneyCell(input.irgAmount),
    taux_pat: "",
    part_pat: moneyCell(0),
  });
  return rows;
}

/** SHA-256 hex digest. Kept in this module because the payslip printer is imported by client screens. */
function sha256Hex(message: string) {
  const bytes = new TextEncoder().encode(message);
  const bitLen = bytes.length * 8;
  const withPad = new Uint8Array(((bytes.length + 9 + 63) >> 6) << 6);
  withPad.set(bytes);
  withPad[bytes.length] = 0x80;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 4, bitLen >>> 0);
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let offset = 0; offset < withPad.length; offset += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(offset + i * 4);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + s1 + ch + k[i] + w[i]) >>> 0;
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (s0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, "0")).join("");
}

function nbrCell(row: BulletinLineDraft, baseCode: string) {
  if (row.nbr == null) return "—";
  if (/\bRELÈVE\b/.test(row.label)) return `${formatBulletinNbr(row.nbr, false)} rot.`;
  return formatBulletinNbr(row.nbr, isDayNbr(row, baseCode));
}

function moneyDa(n: number) {
  return `${formatExactAmount(n)} DA`;
}

function dayCountText(n: number) {
  const raw = Number.isInteger(n) ? String(n) : String(n).replace(".", ",");
  return `${raw} j`;
}

function qrDataUrl(text: string) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  let path = "";
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (qr.modules.get(x, y)) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path d="${path}"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function activityLine(regime: BulletinSlipInput["activity_regime"]) {
  if (regime === "MAINTENANCE") return "Maintenance Industrielle & HVAC — Régime Général (Hors BTP)";
  if (regime === "BTPH") return "BTPH — CACOBATPH";
  return "";
}

function regimeLine(slip: BulletinSlipInput) {
  if (slip.regime_label?.trim()) return slip.regime_label.trim();
  if (slip.activity_regime === "MAINTENANCE") return "Hors BTP";
  if (slip.activity_regime === "BTPH") return "BTPH";
  return "";
}

function affectationLine(slip: BulletinSlipInput) {
  return [(slip.site_name ?? "").trim().toUpperCase(), slip.contract_number?.trim() ?? ""].filter(Boolean).join(" ");
}

function treasuryAmount(value: number | null | undefined, signed = false) {
  if (value == null || !Number.isFinite(value)) return "—";
  const text = moneyDa(value);
  return signed && value > 0 ? `+${text}` : text;
}

function paymentModeLabel(code: string) {
  const raw = code.replace(/_/g, " ").trim();
  if (!raw) return "";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

function observationText(slip: BulletinSlipInput, worked: number, crp: number) {
  const regime =
    slip.activity_regime === "MAINTENANCE"
      ? "Maintenance — Hors BTP"
      : slip.activity_regime === "BTPH"
        ? "BTPH"
        : "";
  const rc = slip.company_rc?.trim() ? ` (RC ${slip.company_rc.trim()})` : "";
  const bits = [regime ? `${regime}${rc}` : rc.trim(), slip.cacobatph > 0 ? "" : "Sans CACOBATPH"].filter(Boolean);
  const head = bits.length ? bits.join(" | ") : "—";
  const contract = slip.contract_number?.trim() ? `Contrat N° ${slip.contract_number.trim()}` : "Contrat N° —";
  return {
    observation: `Observation : ${head}`,
    observation_days: `${contract} — ${dayCountText(worked)} travaillés & ${dayCountText(crp)} CRP`,
  };
}

export type BulletinSlipInput = {
  employee_name: string;
  poste_fr?: string | null;
  /** Workshop regime confirmed on the client contract. Prints beside the profession. */
  activity_regime?: "BTPH" | "MAINTENANCE" | null;
  site_name?: string | null;
  contract_number?: string | null;
  company_rc?: string | null;
  hired_at?: string | null;
  birth_date?: string | null;
  marital_code?: string | null;
  address_fr?: string | null;
  commune?: string | null;
  nss?: string | null;
  qualification_code?: string | null;
  matricule: string;
  period_year: number;
  period_month: number;
  days_worked: number;
  days_paid: number;
  days_leave?: number;
  days_absence?: number;
  days_weekend?: number;
  days_abandon?: number;
  days_rappel?: number;
  /** Days pointed with each legend code (CA, CRP, CM…). */
  days_by_code?: Record<string, number> | null;
  gross_amount: number;
  employee_ss: number;
  employer_ss: number;
  cacobatph: number;
  intemperies_employee?: number;
  intemperies_employer?: number;
  extra_employee?: number;
  extra_employer?: number;
  extra_contributions?: {
    code: string;
    label_fr: string;
    part: string;
    rate: number;
    base_amount: number;
    amount: number;
    group?: string;
  }[];
  irg_base?: number;
  irg_amount: number;
  net_payable: number;
  treasury_previous_amount?: number | null;
  treasury_transfer_amount?: number | null;
  regime_label?: string | null;
  edited_at?: string | null;
  sha256?: string | null;
  payment_mode_code?: string | null;
  account_no?: string | null;
  account_key?: string | null;
  /** Closed-contract month kept for review: printed, account omitted, not paid. */
  review_only?: boolean;
  compliance?: {
    labels: { irg: string; cnas: string; cacobatph: string };
    irg?: {
      option?: string;
      category?: string;
      zone_rate?: number;
      zone_applies_to?: string;
      fixed_rate?: number | null;
    };
  } | null;
  lines: SourceLine[];
};

export type PayrollIrgScales = {
  brackets: IrgBracket[];
  rulesByCategory: Record<string, IrgRule[]>;
};

function ruleOf(rules: IrgRule[], kind: string) {
  return rules.find((r) => r.kind === kind);
}

function numRule(rule: IrgRule | undefined, key: string) {
  const v = rule?.params[key];
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

const pct100 = (rate: number) => Math.round(rate * 10000) / 100;

function irgData(slip: BulletinSlipInput, scales: PayrollIrgScales | null | undefined): BulletinIrgData | null {
  if (!scales?.brackets.length) return null;
  const category = slip.compliance?.irg?.category || "STANDARD";
  const rules = scales.rulesByCategory[category] ?? scales.rulesByCategory.STANDARD ?? [];
  const irg = slip.compliance?.irg;
  const exempt = ruleOf(rules, "EXEMPTION_THRESHOLD");
  const abatement = ruleOf(rules, "ABATEMENT_ON_TAX");
  const lissage = ruleOf(rules, "LISSAGE");
  const data: BulletinIrgData = {
    brackets: [...scales.brackets]
      .sort((a, b) => a.min_annual - b.min_annual)
      .map((b) => ({ from: b.min_annual, to: b.max_annual ?? null, rate_pct: pct100(b.rate) })),
    abatement: abatement
      ? {
          rate_pct: pct100(numRule(abatement, "rate")),
          min: numRule(abatement, "min_monthly"),
          max: numRule(abatement, "max_monthly"),
        }
      : null,
    exempt_max: exempt ? numRule(exempt, "monthly_max") : null,
    lissage: lissage ? { min: numRule(lissage, "monthly_min"), max: numRule(lissage, "monthly_max") } : null,
    mode: irg?.option === "EXEMPT" ? "EXEMPT" : irg?.fixed_rate != null ? "FIXED" : "BAREME",
    fixed_rate_pct: irg?.fixed_rate != null ? pct100(irg.fixed_rate) : null,
    base: slip.irg_base ?? 0,
    raw: 0,
    abatement_amount: 0,
    lissage_applied: false,
    zone_tax_pct: irg?.zone_applies_to === "TAX" && (irg.zone_rate ?? 0) > 0 ? pct100(irg.zone_rate ?? 0) : 0,
    exempt: false,
    amount: slip.irg_amount,
  };
  if (data.mode === "BAREME") {
    let base = slip.irg_base ?? 0;
    if (irg?.zone_applies_to === "BASE" && (irg.zone_rate ?? 0) > 0) {
      base = exactAmount(base * (1 - (irg.zone_rate ?? 0)));
    }
    const steps = explainMonthlyIrg({ irgBaseMonthly: base, brackets: scales.brackets, rules });
    data.raw = steps.rawMonthly;
    data.abatement_amount = steps.abatement;
    data.lissage_applied = steps.lissageApplied;
    data.exempt = steps.exempt;
  }
  return data;
}

export function slipToBulletin(
  slip: BulletinSlipInput,
  settings: HrBulletinSettings = DEFAULT_BULLETIN_SETTINGS,
  rates: BulletinLegalRates = { ss_pct: null, pat_pct: null, caco_pct: null, intemp_sal_pct: null, intemp_pat_pct: null },
  irgScales: PayrollIrgScales | null = null,
): BulletinModel {
  const taxable = slip.lines.filter((l) => l.taxable).reduce((s, l) => s + l.amount, 0);
  const irgBase = slip.irg_base ?? Math.max(0, taxable - slip.employee_ss);
  const intempSal = slip.intemperies_employee ?? 0;
  const intempPat = slip.intemperies_employer ?? 0;
  const crpDays = Object.entries(slip.days_by_code ?? {}).reduce(
    (sum, [code, count]) => sum + legendCrpShare(code) * Number(count || 0),
    0,
  );
  const lines = buildBulletinLines({
    lines: slip.lines,
    daysPaid: Math.max(0, slip.days_paid - crpDays),
    periodYear: slip.period_year,
    periodMonth: slip.period_month,
    grossCotisable: slip.gross_amount,
    employeeSs: slip.employee_ss,
    irgBase,
    irgAmount: slip.irg_amount,
    ssRatePct: rates.ss_pct ?? 0,
    intemperiesEmployee: intempSal,
    intemperiesRatePct: rates.intemp_sal_pct ?? 0,
    extraEmployee: (slip.extra_contributions ?? [])
      .filter((c) => c.part === "EMPLOYEE")
      .map((c) => ({
        code: c.code,
        label: c.label_fr,
        base: c.base_amount,
        ratePct: Math.round(c.rate * 1_000_000) / 10_000,
        amount: c.amount,
        group: c.group,
      })),
    settings,
  });
  const totalGain = lines.reduce((s, l) => s + (l.gain ?? 0), 0);
  const totalRetenue = lines.reduce((s, l) => s + (l.retenue ?? 0), 0);
  const fosPct = rates.fos_pct ?? null;
  const fosAmount =
    fosPct != null && fosPct > 0 ? exactAmount(slip.gross_amount * (fosPct / 100)) : 0;
  const fosInEmployer = fosAmount > 0 && fosAmount <= slip.employer_ss + 0.001;
  const employerWithoutFos = fosInEmployer
    ? exactAmount(slip.employer_ss - fosAmount)
    : slip.employer_ss;
  const chargesSalariales = slip.employee_ss + intempSal + (slip.extra_employee ?? 0);
  const chargesPatronales = slip.employer_ss + slip.cacobatph + intempPat + (slip.extra_employer ?? 0);
  const charges = chargesSalariales + chargesPatronales;
  const residence = [slip.address_fr, slip.commune].filter(Boolean).join(" ").trim();
  const reviewOnly = slip.review_only === true;
  const counts = movementCounts(slip);
  const leave = bulletinLeaveCounter(slip.period_month, counts.CA ?? 0);
  const leaveMonth = Math.min(12, Math.max(1, Math.trunc(slip.period_month) || 1));
  const leavePrevious = leaveMonth <= 1 ? 0 : ((250 + 83) * (leaveMonth - 1)) / 100;
  const releveQty = lines.find((line) => /\bRELÈVE\b/.test(line.label))?.nbr ?? 0;
  const pat = rates.pat_pct;
  const fos = rates.fos_pct;
  const cnasPat = pat != null && fos != null ? exactAmount(pat - fos) : pat;
  const cotisations = cotisationRows({
    year: slip.period_year,
    base: slip.gross_amount,
    employeeSs: slip.employee_ss,
    employerSs: employerWithoutFos,
    ssPct: rates.ss_pct,
    patPct: cnasPat ?? null,
    fosAmount,
    fosPct: fosPct,
    cacobatph: slip.cacobatph,
    cacoPct: rates.caco_pct,
    intempSal,
    intempPat,
    intempSalPct: rates.intemp_sal_pct ?? null,
    intempPatPct: rates.intemp_pat_pct ?? null,
    extras: slip.extra_contributions ?? [],
    irgBase,
    irgAmount: slip.irg_amount,
  });
  const bounds = periodBounds(slip.period_year, slip.period_month);
  const observed = observationText(slip, counts.TRAVAILLES ?? slip.days_worked, counts.CRP ?? crpDays);
  const bulletinRef = `BP-${slip.period_year}-${String(slip.period_month).padStart(2, "0")}-${slip.matricule.replace(/\W/g, "")}`;
  const values: Record<string, string> = {
    employee_name: slip.employee_name.toUpperCase(),
    fonction: [(slip.poste_fr ?? "").trim().toUpperCase(), slip.activity_regime === "MAINTENANCE" ? "MAINTENANCE" : slip.activity_regime === "BTPH" ? "BTPH" : ""]
      .filter(Boolean)
      .join(" — "),
    affectation: affectationLine(slip),
    hired_at: formatDateDot(slip.hired_at),
    birth_date: formatDateDot(slip.birth_date),
    marital_code: (slip.marital_code ?? "").toUpperCase(),
    residence: residence.toUpperCase(),
    nss: slip.nss ?? "",
    category: slip.qualification_code ?? "",
    matricule: slip.matricule,
    account_no: reviewOnly ? "" : (slip.account_no ?? ""),
  };
  const mouvements = movementColumns(counts, {
    presence: dayCell(counts.TRAVAILLES ?? slip.days_worked),
    crp: dayCell(counts.CRP ?? crpDays),
    rotations: `${formatRotation(releveQty)} A/R`,
    month: dayCell(daysInMonth(slip.period_year, slip.period_month)),
  });
  return {
    values,
    matricule: slip.matricule,
    period_text: `${periodLabel(slip.period_year, slip.period_month, settings.months)}${reviewOnly ? " · للمراجعة فقط" : ""}`,
    ...bounds,
    lines,
    total_gain: totalGain,
    total_retenue: totalRetenue,
    net_payable: slip.net_payable,
    days_worked: slip.days_worked,
    days_weekend: slip.days_weekend ?? 0,
    days_rappel: slip.days_rappel ?? 0,
    days_abandon: slip.days_abandon ?? 0,
    days_leave: slip.days_leave ?? 0,
    days_absence: slip.days_absence ?? 0,
    days_by_code: { ...(slip.days_by_code ?? {}) },
    employee_ss: slip.employee_ss,
    employer_ss: employerWithoutFos,
    fos_amount: fosInEmployer ? fosAmount : 0,
    charges_salariales: chargesSalariales,
    charges_patronales: chargesPatronales,
    charges_totales: charges,
    cout_global: slip.net_payable + charges,
    base_cotisable: slip.gross_amount,
    cacobatph: slip.cacobatph,
    intemperies_employee: intempSal,
    intemperies_employer: intempPat,
    irg_base: irgBase,
    irg_amount: slip.irg_amount,
    leave_ca: leave.ca,
    leave_sud: leave.sud,
    leave_taken: leave.taken,
    leave_balance: leave.balance,
    leave_previous: formatLeaveDays(leavePrevious, false),
    leave_acquis: `${leave.ca} / ${leave.sud} Sud`,
    jours_presence: dayCell(counts.TRAVAILLES ?? slip.days_worked),
    jours_crp: dayCell(counts.CRP ?? crpDays),
    rotations_text: `${formatRotation(releveQty)} A/R`,
    jours_mois: dayCell(daysInMonth(slip.period_year, slip.period_month)),
    mouvements,
    mv_cols: mouvements.length,
    cotisations,
    cot_part_sal: moneyCell(chargesSalariales),
    cot_taux_pat: pctCell(rates.pat_pct),
    cot_part_pat: moneyCell(chargesPatronales),
    charges_a_payer: moneyCell(charges),
    exercice: String(slip.period_year),
    activity_line: activityLine(slip.activity_regime),
    regime_line: regimeLine(slip),
    observation: observed.observation,
    observation_days: observed.observation_days,
    treasury_previous: treasuryAmount(slip.treasury_previous_amount),
    treasury_net: moneyDa(slip.net_payable),
    treasury_transfer: treasuryAmount(slip.treasury_transfer_amount),
    treasury_remainder:
      slip.treasury_previous_amount == null || slip.treasury_transfer_amount == null
        ? "—"
        : treasuryAmount(slip.treasury_previous_amount + slip.net_payable - slip.treasury_transfer_amount, true),
    bulletin_ref: bulletinRef,
    qr_src: qrDataUrl(bulletinRef),
    net_words: frenchExactAmountWords(slip.net_payable),
    edited_at: slip.edited_at?.trim() || "",
    sha256: slip.sha256?.trim() || sha256Hex(bulletinRef),
    footer_note: reviewOnly
      ? "Revue uniquement — ce mois n'est pas payé."
      : "Le compte et la clé sont repris du dossier salarié lorsqu'ils sont renseignés. Le QR identifie la référence du bulletin.",
    cnas_pat_pct: cnasPat ?? null,
    cot_cols: 6 + (slip.cacobatph ? 1 : 0) + (intempSal ? 1 : 0) + (intempPat ? 1 : 0),
    payment_mode: reviewOnly ? "Revue uniquement" : paymentModeLabel(slip.payment_mode_code || settings.default_payment),
    payment_date: `${bounds.period_to.slice(8, 10)}/${bounds.period_to.slice(5, 7)}/${bounds.period_to.slice(0, 4)}`,
    account_no: reviewOnly ? "" : (slip.account_no ?? ""),
    account_key: reviewOnly ? "" : (slip.account_key ?? ""),
    review_only: reviewOnly,
    layout: settings,
    rates,
    compliance: slip.compliance ? { ...slip.compliance.labels } : null,
    irg: irgData({ ...slip, irg_base: irgBase }, irgScales),
  };
}

const MOVEMENT_COLUMNS = [
  { label: "WeekEnd et Fériés du Mois", key: "REPOS" },
  { label: "Congés Annuel", key: "CA" },
  { label: "Absense autorisée payée", key: "AOP" },
  { label: "Congés Maladie", key: "CM" },
  { label: "Absense justifiée", key: "AJ" },
  { label: "Congé Sans Solde", key: "CSS" },
  { label: "Absence non Justifiées", key: "AN" },
  { label: "Absences pour Décé", key: "DC" },
] as const;

function movementColumns(
  counts: Record<string, number>,
  fixed: { presence: string; crp: string; rotations: string; month: string },
) {
  const always = [
    { label: "JOURS PRÉSENCE SITE", value: fixed.presence },
    { label: "JOURS CRP", value: fixed.crp },
    { label: "ROTATIONS (A/R)", value: fixed.rotations },
    { label: "JOURS DU MOIS", value: fixed.month },
  ];
  const extra = MOVEMENT_COLUMNS
    .map((col) => ({ label: col.label, days: counts[col.key] ?? 0 }))
    .filter((col) => col.days > 0)
    .map((col) => ({ label: col.label, value: dayCell(col.days) }));
  return [...always, ...extra];
}

const PRINTED_MOVEMENTS = ["TRAVAILLES", "CRP", "REPOS", "CA", "AOP", "CM", "AN", "CSS"] as const;

function printedMovementCounts(m: BulletinModel) {
  const counts = movementCounts(m);
  for (const key of PRINTED_MOVEMENTS) counts[key] = counts[key] ?? 0;
  return { ...counts, SANS_SOLDE: counts.CSS ?? 0 };
}

/** Everything a bulletin template can print, one entry per page. */
export function bulletinDocData(models: BulletinModel[], origin = "") {
  return {
    pages: models.map((m) => {
      const s = m.layout;
      return {
        letterhead: s.preprinted_paper ? "" : resolveBulletinLetterhead(s, origin),
        matricule: m.matricule,
        period_text: m.period_text,
        period_from: m.period_from,
        period_to: m.period_to,
        values: m.values,
        units: { da: s.unit_da, percent: s.unit_percent, day: s.unit_day },
        lines: m.lines.map((l) => ({
          code: l.code,
          label: l.label,
          category: l.category,
          unit: l.unit,
          nombre: l.nombre,
          taux: l.taux,
          taux_suffix: l.tauxSuffix,
          hide_taux: Boolean(l.hideTaux),
          gain: l.gain,
          retenue: l.retenue,
          nbr: l.nbr,
          nbr_text: l.nbr_text,
          base: l.base,
          rate: l.rate,
          rate_suffix: l.rateSuffix,
          taux_text: l.taux_text,
          base_qte: l.base_qte,
          taux_print: l.taux_print,
        })),
        total_gain: m.total_gain,
        total_retenue: m.total_retenue,
        net_payable: m.net_payable,
        days_worked: m.days_worked,
        days_weekend: m.days_weekend,
        days_rappel: m.days_rappel,
        days_abandon: m.days_abandon,
        days_leave: m.days_leave,
        days_absence: m.days_absence,
        jours: m.days_by_code,
        comptes: printedMovementCounts(m),
        employee_ss: m.employee_ss,
        employer_ss: m.employer_ss,
        fos_amount: m.fos_amount,
        charges_salariales: m.charges_salariales,
        charges_patronales: m.charges_patronales,
        charges_totales: m.charges_totales,
        cout_global: m.cout_global,
        base_cotisable: m.base_cotisable,
        cacobatph: m.cacobatph,
        intemperies_employee: m.intemperies_employee,
        intemperies_employer: m.intemperies_employer,
        irg_base: m.irg_base,
        irg_amount: m.irg_amount,
        leave_ca: m.leave_ca,
        leave_sud: m.leave_sud,
        leave_taken: m.leave_taken,
        leave_balance: m.leave_balance,
        leave_previous: m.leave_previous,
        leave_acquis: m.leave_acquis,
        jours_presence: m.jours_presence,
        jours_crp: m.jours_crp,
        rotations_text: m.rotations_text,
        jours_mois: m.jours_mois,
        mouvements: m.mouvements,
        mv_cols: m.mv_cols,
        cotisations: m.cotisations,
        cot_part_sal: m.cot_part_sal,
        cot_taux_pat: m.cot_taux_pat,
        cot_part_pat: m.cot_part_pat,
        charges_a_payer: m.charges_a_payer,
        exercice: m.exercice,
        activity_line: m.activity_line,
        regime_line: m.regime_line,
        observation: m.observation,
        observation_days: m.observation_days,
        treasury_previous: m.treasury_previous,
        treasury_net: m.treasury_net,
        treasury_transfer: m.treasury_transfer,
        treasury_remainder: m.treasury_remainder,
        bulletin_ref: m.bulletin_ref,
        qr_src: m.qr_src,
        footer_note: m.footer_note,
        net_words: m.net_words,
        edited_at: m.edited_at,
        sha256: m.sha256,
        cnas_pat_pct: m.cnas_pat_pct,
        cot_cols: m.cot_cols,
        rates: m.rates,
        payment_mode: m.payment_mode,
        payment_date: m.payment_date,
        account_no: m.account_no,
        account_key: m.account_key,
        compliance: m.compliance,
        irg: m.irg,
        employer: {
          name: s.employer_name,
          address: s.employer_address,
          nif: s.employer_nif,
          nis: s.employer_nis,
          cnas_no: s.employer_cnas_no,
          cacobatph_no: s.employer_cacobatph_no,
        },
      };
    }),
  };
}

const ZERO_CACOBATPH_COLUMNS = [
  { amount: "cacobatph", rate: "rates.caco_pct" },
  { amount: "intemperies_employee", rate: "rates.intemp_sal_pct" },
  { amount: "intemperies_employer", rate: "rates.intemp_pat_pct" },
] as const;

function withAmountIf(attrs: string, expr: string) {
  return ` data-if="${expr}"${attrs.replace(/\s*data-if="[^"]*"/gi, "")}`;
}

/**
 * Congés payés and the two intempéries columns are the CACOBATPH block.
 * A zero amount drops the column, even when the legal rate is still filled in.
 */
export function hideZeroCacobatphColumns(template: string) {
  let html = template;
  for (const col of ZERO_CACOBATPH_COLUMNS) {
    html = html.replace(/<th\b([^>]*)>([\s\S]*?)<\/th>/gi, (full, attrs: string, inner: string) => {
      if (!inner.includes(`data-field="${col.rate}"`)) return full;
      return `<th${withAmountIf(attrs, col.amount)}>${inner}</th>`;
    });
    html = html.replace(/<td\b([^>]*)>/gi, (full, attrs: string) => {
      if (!attrs.includes(`data-field="${col.amount}"`)) return full;
      return `<td${withAmountIf(attrs, col.amount)}>`;
    });
  }
  return html;
}

/** Prints bulletins with a document template (the approved one, or a draft being edited). */
const REVIEW_BANNER =
  '<div style="margin:8px 16px;padding:6px 10px;border:2px solid #9a3412;color:#9a3412;font:700 13px Arial,sans-serif;text-align:center;">للمراجعة فقط — غير قابل للصرف · Revue uniquement, ce mois n\'est pas payé</div>';

export function renderBulletinHtml(template: string, models: BulletinModel[], origin = "") {
  const source = template.includes(BULLETIN_AVANT_17_MARKER)
    ? template
    : hideZeroCacobatphColumns(template);
  const html = renderTemplate(source, bulletinDocData(models, origin));
  if (!models.length || !models.every((m) => m.review_only)) return html;
  return html.replace(/<body([^>]*)>/i, `<body$1>${REVIEW_BANNER}`);
}

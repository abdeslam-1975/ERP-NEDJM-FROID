/** Payslip amounts stay exact: no rounding to the centime. */

const PRECISION = 15;

/** Drop binary floating noise and keep the decimal value. */
export function exactAmount(n: number) {
  if (!Number.isFinite(n)) return 0;
  return Number(n.toPrecision(PRECISION));
}

function nearly(a: number, b: number, eps = 1e-8) {
  return Math.abs(a - b) <= eps;
}

function groupInt(digits: string) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y) {
    const next = x % y;
    x = y;
    y = next;
  }
  return x || 1;
}

function terminatingPlaces(abs: number) {
  for (let places = 0; places <= 12; places += 1) {
    const scaled = abs * 10 ** places;
    if (nearly(scaled, Math.round(scaled), 1e-7)) return places;
  }
  return null;
}

function formatTerminating(abs: number, places: number) {
  const digits = Math.max(2, places);
  const fixed = abs.toFixed(digits);
  const [int, dec] = fixed.split(".");
  return `${groupInt(int)},${dec}`;
}

function formatFraction(abs: number) {
  for (let den = 2; den <= 366; den += 1) {
    const num = abs * den;
    if (!nearly(num, Math.round(num), 1e-6)) continue;
    const rounded = Math.round(num);
    const divisor = gcd(rounded, den);
    return `${groupInt(String(rounded / divisor))} / ${den / divisor}`;
  }
  return null;
}

/** French payslip amount: terminating decimals, otherwise a reduced fraction. */
export function formatExactAmount(n: number) {
  if (!Number.isFinite(n)) return "";
  const cleaned = exactAmount(n);
  const sign = cleaned < 0 ? "-" : "";
  const abs = Math.abs(cleaned);
  const places = terminatingPlaces(abs);
  const fraction = formatFraction(abs);
  // A repeating division becomes a long float. Prefer the fraction over that truncated decimal.
  if (places != null && (places <= 6 || !fraction)) return `${sign}${formatTerminating(abs, places)}`;
  if (fraction) return `${sign}${fraction}`;
  const raw = abs.toPrecision(12).replace(/\.?0+$/, "");
  const [int, dec] = raw.split(".");
  return `${sign}${groupInt(int)}${dec ? `,${dec}` : ""}`;
}

/** Daily rate printed as the monthly amount over the days of the month when the division does not terminate. */
export function formatExactDailyRate(monthly: number, days: number) {
  if (!(days > 0) || !Number.isFinite(monthly)) return "";
  const daily = exactAmount(monthly / days);
  const dailyPlaces = terminatingPlaces(Math.abs(daily));
  if (dailyPlaces != null && dailyPlaces <= 6) return formatExactAmount(daily);
  const cleaned = exactAmount(monthly);
  const sign = cleaned < 0 ? "-" : "";
  const abs = Math.abs(cleaned);
  const places = terminatingPlaces(abs);
  const head = places == null ? formatExactAmount(abs) : formatTerminating(abs, places).replace(/,00$/, "");
  return `${sign}${head} / ${days}`;
}

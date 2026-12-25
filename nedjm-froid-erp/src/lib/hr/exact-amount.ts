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
    return { num: Math.round(num), den };
  }
  return null;
}

function decimalUnits(n: number) {
  const abs = exactAmount(Math.abs(n));
  for (let places = 0; places <= 6; places += 1) {
    const scaled = abs * 10 ** places;
    if (nearly(scaled, Math.round(scaled), 1e-7)) return { units: Math.round(scaled), places };
  }
  return null;
}

/** Cut a quotient to `places` decimals. Digits after that place are dropped, never rounded up. */
export function truncateQuotient(numerator: number, denominator: number, places = 2) {
  if (!(denominator > 0) || !Number.isFinite(numerator) || !Number.isFinite(denominator)) return 0;
  const sign = numerator < 0 ? -1 : 1;
  const num = decimalUnits(numerator);
  const den = decimalUnits(denominator);
  if (num && den) {
    const ten = BigInt(10);
    const top = BigInt(num.units) * ten ** BigInt(den.places + places);
    const bottom = BigInt(den.units) * ten ** BigInt(num.places);
    return sign * Number(top / bottom) / 10 ** places;
  }
  return sign * truncateAbs(Math.abs(numerator / denominator), places);
}

function truncateAbs(abs: number, places: number) {
  const text = exactAmount(abs).toFixed(places + 10);
  const [int, dec = ""] = text.split(".");
  return Number(`${int}.${dec.slice(0, places)}`);
}

function formatTruncated(abs: number) {
  const fraction = formatFraction(abs);
  const cut = fraction ? truncateQuotient(fraction.num, fraction.den, 2) : truncateAbs(abs, 2);
  return formatTerminating(cut, 2);
}

/** French payslip amount. A terminating value keeps every decimal. A division that does not terminate is cut to two decimals. */
export function formatExactAmount(n: number) {
  if (!Number.isFinite(n)) return "";
  const cleaned = exactAmount(n);
  const sign = cleaned < 0 ? "-" : "";
  const abs = Math.abs(cleaned);
  const places = terminatingPlaces(abs);
  const fraction = formatFraction(abs);
  if (places != null && (places <= 6 || !fraction)) return `${sign}${formatTerminating(abs, places)}`;
  return `${sign}${formatTruncated(abs)}`;
}

/** Daily rate. When the monthly amount does not divide evenly, the rate is cut to two decimals. */
export function formatExactDailyRate(monthly: number, days: number) {
  if (!(days > 0) || !Number.isFinite(monthly)) return "";
  const daily = exactAmount(monthly / days);
  const dailyPlaces = terminatingPlaces(Math.abs(daily));
  if (dailyPlaces != null && dailyPlaces <= 6) return formatExactAmount(daily);
  const cut = truncateQuotient(monthly, days, 2);
  return formatExactAmount(cut);
}

/** Amount used when the payslip writes a non-terminating value: two decimals, cut and not rounded. */
export function displayedPayslipAmount(n: number) {
  if (!Number.isFinite(n)) return 0;
  const cleaned = exactAmount(n);
  const abs = Math.abs(cleaned);
  const places = terminatingPlaces(abs);
  const fraction = formatFraction(abs);
  if (places != null && (places <= 6 || !fraction)) return cleaned;
  const cut = fraction ? truncateQuotient(fraction.num, fraction.den, 2) : truncateAbs(abs, 2);
  return cleaned < 0 ? -cut : cut;
}

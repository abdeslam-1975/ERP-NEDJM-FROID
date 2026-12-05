/** AAAA-MM-JJ → JJ/MM/AAAA. An empty or unreadable value stays empty. */
export function isoToDayFirst(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Unshifted top row on an AZERTY keyboard. Minus and underscore stay separators when a real digit is already present. */
const AZERTY_DIGIT: Record<string, string> = {
  "&": "1",
  "é": "2",
  "É": "2",
  '"': "3",
  "'": "4",
  "(": "5",
  "è": "7",
  "È": "7",
  "ç": "9",
  "Ç": "9",
  "à": "0",
  "À": "0",
};

function westernDigits(raw: string): string {
  return raw
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\uff10-\uff19]/g, (digit) => String(digit.charCodeAt(0) - 0xff10));
}

/** Digits typed into one date box. AZERTY's unshifted number row counts as 1–0, including `-` and `_`. */
export function typedDigits(raw: string, max: number): string {
  const text = westernDigits(raw);
  const normalized = text.replace(/./gu, (character) => {
    if (AZERTY_DIGIT[character]) return AZERTY_DIGIT[character];
    if (character === "-") return "6";
    if (character === "_") return "8";
    return character;
  });
  return normalized.replace(/\D/g, "").slice(0, max);
}

/** Day, then month, then year. A single-digit day or month is padded. A two-digit year becomes 19xx or 20xx. */
export function composeDayMonthYear(day: string, month: string, year: string): string | null {
  const paddedDay = day.length === 1 ? day.padStart(2, "0") : day;
  const paddedMonth = month.length === 1 ? month.padStart(2, "0") : month;
  let paddedYear = year;
  if (paddedYear.length === 2) paddedYear = `${Number(paddedYear) >= 70 ? "19" : "20"}${paddedYear}`;
  if (paddedDay.length !== 2 || paddedMonth.length !== 2 || paddedYear.length !== 4) return null;
  return dayFirstToIso(`${paddedDay}/${paddedMonth}/${paddedYear}`);
}

/** Keeps only the digits the user typed and inserts the slashes: JJ/MM/AAAA. */
export function maskDayFirst(raw: string): string {
  const text = westernDigits(raw);
  const hasDigit = /[0-9]/.test(text);
  const normalized = text.replace(/./gu, (character) => {
    const mapped = AZERTY_DIGIT[character];
    if (mapped) return mapped;
    if (!hasDigit && character === "-") return "6";
    if (!hasDigit && character === "_") return "8";
    return character;
  });
  const digits = normalized.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** JJ/MM/AAAA → AAAA-MM-JJ when the calendar day exists, otherwise null. */
export function dayFirstToIso(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || year < 1900) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

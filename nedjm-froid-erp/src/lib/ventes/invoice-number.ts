/** Next sales-invoice number for one fiscal year: highest numeric value + 1. */

export function invoiceNumberValue(raw: string): number | null {
  const text = raw.trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const n = Number(text);
    return Number.isSafeInteger(n) ? n : null;
  }
  const match = text.match(/(\d+)\s*$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isSafeInteger(n) ? n : null;
}

export function nextSalInvoiceNumber(numbers: readonly string[]): string {
  let max = 0;
  for (const raw of numbers) {
    const n = invoiceNumberValue(raw);
    if (n != null) max = Math.max(max, n);
  }
  return String(max + 1);
}

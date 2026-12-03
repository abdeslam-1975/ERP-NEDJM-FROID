export type EndingContract = {
  name: string;
  site: string;
  endDate: string;
  days: number;
};

export function algiersToday(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Algiers" }).format(now);
}

export function daysUntil(today: string, endDate: string): number {
  const start = Date.parse(`${today}T00:00:00Z`);
  const end = Date.parse(`${endDate.slice(0, 10)}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

/** Active contracts with an end date inside the next 30 days, including today. */
export function selectEndingContracts(
  rows: { name: string; site: string; status: string; endDate: string | null }[],
  today: string,
): EndingContract[] {
  return rows
    .filter((row) => row.status === "ACTIVE" && row.endDate)
    .map((row) => ({
      name: row.name,
      site: row.site,
      endDate: row.endDate!.slice(0, 10),
      days: daysUntil(today, row.endDate!),
    }))
    .filter((row) => row.days >= 0 && row.days <= 30)
    .sort((a, b) => a.endDate.localeCompare(b.endDate) || a.name.localeCompare(b.name));
}

function when(days: number): string {
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "dans 1 jour";
  return `dans ${days} jours`;
}

export function contractDigestText(rows: EndingContract[], today: string): { subject: string; text: string } | null {
  if (!rows.length) return null;
  const lines = rows.map((row) => `${row.endDate} (${when(row.days)}) — ${row.name} — ${row.site || "—"}`);
  return {
    subject: `Contrats arrivant à échéance — ${rows.length}`,
    text: [`Contrats actifs qui se terminent dans les 30 jours. Date : ${today}.`, "", ...lines].join("\n"),
  };
}

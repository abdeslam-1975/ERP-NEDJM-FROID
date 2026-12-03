export type ProposedMsDay = {
  employeeId: string;
  workDate: string;
  correspondenceNumber: string | null;
};

export type SavedAttendanceDay = {
  employeeId: string;
  workDate: string;
  legendCode: string;
};

export type MissionChange = { date: string; next: string | null };

export type MissionDeviation = {
  employeeId: string;
  correspondenceNumber: string | null;
  changes: MissionChange[];
};

/** Days that were faint MS (ordre de mission) and were cleared or replaced. Keeping MS is not a deviation. */
export function missionDeviations(previous: ProposedMsDay[], saved: SavedAttendanceDay[]): MissionDeviation[] {
  const nextByDay = new Map(saved.map((day) => [`${day.employeeId}|${day.workDate}`, day.legendCode.trim().toUpperCase()]));
  const byEmployee = new Map<string, MissionDeviation>();
  for (const day of previous) {
    const next = nextByDay.get(`${day.employeeId}|${day.workDate}`);
    if (next === "MS") continue;
    const row = byEmployee.get(day.employeeId) ?? {
      employeeId: day.employeeId,
      correspondenceNumber: day.correspondenceNumber,
      changes: [],
    };
    row.changes.push({ date: day.workDate, next: next && next.length > 0 ? next : null });
    if (!row.correspondenceNumber && day.correspondenceNumber) row.correspondenceNumber = day.correspondenceNumber;
    byEmployee.set(day.employeeId, row);
  }
  return [...byEmployee.values()].map((row) => ({
    ...row,
    changes: row.changes.slice().sort((a, b) => a.date.localeCompare(b.date)),
  }));
}

export function missionAlertText(input: {
  name: string;
  matricule: string;
  site: string;
  correspondenceNumber: string | null;
  changes: MissionChange[];
}): { subject: string; text: string } {
  const lines = input.changes.map((change) => `${change.date} → ${change.next ?? "effacé"}`);
  const subject = `Mission : jour MS modifié — ${input.name}`;
  const text = [
    "Un jour proposé en MS a été effacé ou remplacé.",
    "",
    `Employé : ${input.name}`,
    `Matricule : ${input.matricule || "—"}`,
    `Ordre de mission : ${input.correspondenceNumber ?? "—"}`,
    `Chantier : ${input.site || "—"}`,
    "",
    ...lines,
  ].join("\n");
  return { subject, text };
}

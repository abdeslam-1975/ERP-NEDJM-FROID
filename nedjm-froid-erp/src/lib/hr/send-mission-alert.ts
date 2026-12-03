import type { SupabaseClient } from "@supabase/supabase-js";
import { sendHrMail } from "@/lib/mail/send";
import { missionAlertText, missionDeviations, type ProposedMsDay, type SavedAttendanceDay } from "@/lib/hr/mission-alert";

type PrevRow = {
  employee_id: string;
  work_date: string;
  correspondence_id: string | null;
  correspondence: { number: string | null } | { number: string | null }[] | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** After a successful pointage save: one e-mail per employee whose faint MS days were cleared or replaced. */
export async function notifyMissionDeviations(
  supabase: SupabaseClient,
  input: { siteId: string; previous: PrevRow[]; saved: SavedAttendanceDay[] },
): Promise<string | null> {
  const previous: ProposedMsDay[] = input.previous.map((row) => ({
    employeeId: row.employee_id,
    workDate: String(row.work_date).slice(0, 10),
    correspondenceNumber: one(row.correspondence)?.number ?? null,
  }));
  const groups = missionDeviations(previous, input.saved);
  if (!groups.length) return null;

  const ids = groups.map((group) => group.employeeId);
  const [{ data: people }, { data: site }] = await Promise.all([
    supabase.from("hr_employees").select("id, matricule, last_name, first_name").in("id", ids),
    supabase.from("ref_sites").select("name_fr").eq("id", input.siteId).maybeSingle(),
  ]);
  const byId = new Map((people ?? []).map((person) => [person.id as string, person]));
  const siteName = (site?.name_fr as string | undefined) ?? "";
  const failures: string[] = [];
  for (const group of groups) {
    const person = byId.get(group.employeeId);
    const name = person ? `${person.last_name} ${person.first_name}`.trim() : group.employeeId;
    const mail = missionAlertText({
      name,
      matricule: (person?.matricule as string | undefined) ?? "",
      site: siteName,
      correspondenceNumber: group.correspondenceNumber,
      changes: group.changes,
    });
    const sent = await sendHrMail(mail);
    if (!sent.ok) failures.push(sent.error);
  }
  if (failures.length) return `Présences enregistrées, e-mail non envoyé : ${failures[0]}`;
  return groups.length === 1 ? "Alerte mission envoyée par e-mail." : `${groups.length} alertes mission envoyées par e-mail.`;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { sendHrMail } from "@/lib/mail/send";
import { algiersToday, contractDigestText, selectEndingContracts } from "@/lib/hr/contract-digest";

type ContractRow = {
  status: string;
  end_date: string | null;
  employee: { matricule: string | null; last_name: string | null; first_name: string | null } | { matricule: string | null; last_name: string | null; first_name: string | null }[] | null;
  site: { name_fr: string | null } | { name_fr: string | null }[] | null;
};

function one<T>(value: T | T[] | null): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

/** One morning message listing active contracts that end within 30 days. Empty list sends nothing. */
export async function sendContractDigest(supabase: SupabaseClient, now = new Date()): Promise<{ sent: boolean; count: number; error?: string }> {
  const today = algiersToday(now);
  const { error: claimError } = await supabase.from("hr_alert_sends").insert({ dedupe_key: `contracts:${today}`, kind: "CONTRACTS" });
  if (claimError) {
    if (claimError.code === "23505") return { sent: false, count: 0 };
    return { sent: false, count: 0, error: claimError.message };
  }

  const { data, error } = await supabase
    .from("hr_contracts")
    .select("status, end_date, employee:hr_employees ( matricule, last_name, first_name ), site:ref_sites ( name_fr )")
    .eq("status", "ACTIVE")
    .not("end_date", "is", null);
  if (error) {
    await supabase.from("hr_alert_sends").delete().eq("dedupe_key", `contracts:${today}`);
    return { sent: false, count: 0, error: error.message };
  }

  const selected = selectEndingContracts(
    ((data ?? []) as ContractRow[]).map((row) => {
      const employee = one(row.employee);
      const site = one(row.site);
      const name = `${employee?.last_name ?? ""} ${employee?.first_name ?? ""}`.trim();
      return {
        name: employee?.matricule ? `${name} (${employee.matricule})` : name || "—",
        site: site?.name_fr ?? "",
        status: row.status,
        endDate: row.end_date,
      };
    }),
    today,
  );
  const mail = contractDigestText(selected, today);
  if (!mail) {
    await supabase.from("hr_alert_sends").delete().eq("dedupe_key", `contracts:${today}`);
    return { sent: false, count: 0 };
  }
  const sent = await sendHrMail(mail);
  if (!sent.ok) {
    await supabase.from("hr_alert_sends").delete().eq("dedupe_key", `contracts:${today}`);
    return { sent: false, count: selected.length, error: sent.error };
  }
  return { sent: true, count: selected.length };
}

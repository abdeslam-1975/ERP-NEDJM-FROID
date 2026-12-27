import type { createClient } from "@/lib/supabase/server";

type Db = Awaited<ReturnType<typeof createClient>>;

export type HrSensitive = {
  employee_id: string;
  nss: string | null;
  nin: string | null;
  account_no: string | null;
  account_key: string | null;
};

/** NSS, NIN and bank account. Empty when the caller is not ADMIN_RH or payroll. */
export async function loadHrSensitive(supabase: Db, ids: string[]): Promise<Map<string, HrSensitive>> {
  const out = new Map<string, HrSensitive>();
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return out;
  for (let from = 0; from < unique.length; from += 200) {
    const slice = unique.slice(from, from + 200);
    const { data, error } = await supabase.rpc("hr_sensitive_employees", { p_ids: slice });
    if (error || !data) continue;
    for (const row of data as HrSensitive[]) out.set(row.employee_id, row);
  }
  return out;
}

export function applySensitiveBank(
  rows: Array<Record<string, unknown>>,
  sensitive: Map<string, HrSensitive>,
) {
  for (const row of rows) {
    const hit = sensitive.get(String(row.employee_id ?? ""));
    row.account_no = hit?.account_no ?? null;
    row.account_key = hit?.account_key ?? null;
  }
}

export async function findEmployeeByIdentity(
  supabase: Db,
  column: "nss" | "nin",
  value: string,
): Promise<Array<{ id: string; matricule: string; last_name: string; first_name: string }>> {
  if (!value) return [];
  const { data, error } = await supabase.rpc("hr_find_employee_identity", {
    p_column: column,
    p_value: value,
  });
  if (error || !data) return [];
  return data as Array<{ id: string; matricule: string; last_name: string; first_name: string }>;
}

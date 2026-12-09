import type { SupabaseClient } from "@supabase/supabase-js";
import { sendHrMail } from "@/lib/mail/send";
import { LABOR_LAW_EMAIL, laborLawMessage, type LaborNotice } from "@/lib/rules/statute-texts";

/** After a watch run: queue each new labour text for the HR administrator and mail the named account. */
export async function notifyNewLaborTexts(client: SupabaseClient, runId: string): Promise<string | null> {
  const { data, error } = await client.rpc("hr_statute_enqueue", { p_run: runId });
  if (error) return error.message;
  const items = (Array.isArray(data) ? data : []).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const title = "title" in row && typeof row.title === "string" ? row.title : "";
    const url = "url" in row && typeof row.url === "string" ? row.url : "";
    const keywords =
      "keywords" in row && Array.isArray(row.keywords)
        ? row.keywords.flatMap((word: unknown) => (typeof word === "string" ? [word] : []))
        : [];
    return title && url ? [{ title, url, keywords } satisfies LaborNotice] : [];
  });
  if (!items.length) return null;
  const sent = await sendHrMail({ ...laborLawMessage(items), to: LABOR_LAW_EMAIL });
  return sent.ok ? null : sent.error;
}

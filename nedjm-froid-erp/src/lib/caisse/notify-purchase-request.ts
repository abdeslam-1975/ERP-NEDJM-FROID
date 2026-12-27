import { pickBuyerMailbox } from "@/lib/caisse/buyer-mailbox";
import { PURCHASE_REQUEST_EMAIL } from "@/lib/caisse/purchase-request";
import { sendDelegatedGmail } from "@/lib/mail/gmail-delegated";
import { createServiceClient } from "@/lib/supabase/service";

export type PurchaseRequestNotice = {
  requestNumber: number;
  buyer: string;
  affectation: string;
  matricule: string;
  reason: string;
  estimatedTotal: number;
  lines: { designation: string; qty: number; unit: string; unitPrice: number }[];
};

function noticeText(notice: PurchaseRequestNotice): string {
  const lines = notice.lines
    .map(
      (line) =>
        `- ${line.designation} · ${line.qty} ${line.unit} · ${line.unitPrice.toFixed(2)} DA`,
    )
    .join("\n");
  return [
    `Demande d'achat N° ${notice.requestNumber}`,
    `Acheteur : ${notice.buyer}`,
    `Affectation : ${notice.affectation}${notice.matricule ? ` · ${notice.matricule}` : ""}`,
    `Montant estimé : ${notice.estimatedTotal.toFixed(2)} DA`,
    `Motif : ${notice.reason}`,
    "Articles :",
    lines || "- aucun",
    "",
    "Ouvrez GESTION CAISSE → DEMANDES pour accepter ou refuser.",
  ].join("\n");
}

async function purchaseRequestRecipient(): Promise<string | null> {
  try {
    const service = createServiceClient();
    const user = await service
      .from("sys_users")
      .select("id, email, status")
      .eq("email", PURCHASE_REQUEST_EMAIL)
      .maybeSingle();
    if (user.error || !user.data || user.data.status !== "ACTIVE") return null;
    const roles = await service.from("sys_roles").select("id").eq("code", "SUPER_ADMIN").maybeSingle();
    if (!roles.data?.id) return null;
    const link = await service
      .from("sys_user_site_roles")
      .select("user_id")
      .eq("role_id", roles.data.id)
      .eq("user_id", user.data.id)
      .limit(1);
    if (!link.data?.length) return null;
    return PURCHASE_REQUEST_EMAIL;
  } catch {
    return null;
  }
}

async function buyerMailbox(buyer: string): Promise<string | null> {
  try {
    const service = createServiceClient();
    const [users, journal] = await Promise.all([
      service.from("sys_users").select("full_name, email, status").eq("status", "ACTIVE"),
      service.from("caisse_journal_buyers").select("name, email, user_id, active").eq("active", true),
    ]);
    if (users.error || journal.error) return null;
    const userIds = (journal.data ?? [])
      .map((row) => row.user_id)
      .filter((id): id is string => typeof id === "string" && id.length > 0);
    const linked = userIds.length
      ? await service.from("sys_users").select("id, email").in("id", userIds)
      : { data: [], error: null };
    if (linked.error) return null;
    const emailById = new Map((linked.data ?? []).map((row) => [row.id as string, String(row.email || "")]));
    return pickBuyerMailbox(
      buyer,
      (users.data ?? []).map((row) => ({
        fullName: String(row.full_name || ""),
        email: String(row.email || ""),
        status: String(row.status || ""),
      })),
      (journal.data ?? []).map((row) => ({
        name: String(row.name || ""),
        email: String(row.email || ""),
        userEmail: row.user_id ? emailById.get(String(row.user_id)) || null : null,
        active: !!row.active,
      })),
    );
  } catch {
    return null;
  }
}

async function sendTelegram(text: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = process.env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) {
    return { ok: false, error: "Telegram non configuré (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID)." };
  }
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text }),
    });
    if (!response.ok) {
      return { ok: false, error: `Telegram a refusé l'envoi (${response.status}).` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Envoi Telegram interrompu." };
  }
}

export async function notifyPurchaseRequest(notice: PurchaseRequestNotice): Promise<{
  emailOk: boolean;
  telegramOk: boolean;
  error: string | null;
}> {
  const text = noticeText(notice);
  const recipient = await purchaseRequestRecipient();
  const errors: string[] = [];
  let emailOk = false;
  if (!recipient) {
    errors.push("Compte destinataire de la demande d'achat introuvable.");
  } else {
    const from = await buyerMailbox(notice.buyer);
    if (!from) {
      errors.push("E-mail de l'acheteur introuvable.");
    } else {
      const sent = await sendDelegatedGmail({
        from,
        to: recipient,
        subject: `Demande d'achat N° ${notice.requestNumber} — ${notice.estimatedTotal.toFixed(2)} DA`,
        text,
      });
      emailOk = sent.ok;
      if (!sent.ok) errors.push(sent.error);
    }
  }
  const telegram = await sendTelegram(text);
  if (!telegram.ok) errors.push(telegram.error);
  return {
    emailOk,
    telegramOk: telegram.ok,
    error: errors.length ? errors[0] : null,
  };
}

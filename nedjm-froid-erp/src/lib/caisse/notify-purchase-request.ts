import { sendMail } from "@/lib/mail/send";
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

async function superAdminEmails(): Promise<string[]> {
  const extra = process.env.CAISSE_ALERT_EMAIL?.trim();
  const emails = new Set<string>();
  if (extra) emails.add(extra);
  try {
    const service = createServiceClient();
    const roles = await service.from("sys_roles").select("id").eq("code", "SUPER_ADMIN").maybeSingle();
    if (roles.data?.id) {
      const links = await service.from("sys_user_site_roles").select("user_id").eq("role_id", roles.data.id);
      const ids = [...new Set((links.data ?? []).map((row) => row.user_id as string).filter(Boolean))];
      if (ids.length) {
        const users = await service.from("sys_users").select("email, status").in("id", ids);
        for (const user of users.data ?? []) {
          if (user.status === "ACTIVE" && typeof user.email === "string" && user.email.includes("@")) {
            emails.add(user.email);
          }
        }
      }
    }
  } catch {
    // Le destinataire de secours reste CAISSE_ALERT_EMAIL.
  }
  return [...emails];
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
  const recipients = await superAdminEmails();
  let emailOk = recipients.length > 0;
  const errors: string[] = [];
  if (!recipients.length) {
    errors.push("Aucun e-mail de super-admin.");
  }
  for (const to of recipients) {
    const sent = await sendMail({
      to,
      subject: `Demande d'achat N° ${notice.requestNumber} — ${notice.estimatedTotal.toFixed(2)} DA`,
      text,
    });
    if (!sent.ok) {
      emailOk = false;
      errors.push(sent.error);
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

import nodemailer from "nodemailer";

export type MailInput = { subject: string; text: string; to?: string };

/** Gmail SMTP. Missing configuration is an error the caller can ignore without failing the save. */
export async function sendHrMail(input: MailInput): Promise<{ ok: true } | { ok: false; error: string }> {
  return sendMail({ ...input, to: input.to?.trim() || process.env.HR_ALERT_EMAIL?.trim() });
}

export async function sendMail(input: MailInput): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS?.trim();
  const to = input.to?.trim();
  const from = process.env.MAIL_FROM?.trim() || user;
  if (!user || !pass || !to || !from) {
    return { ok: false, error: "Envoi d'e-mail non configuré (SMTP_USER, SMTP_PASS, destinataire)." };
  }
  const port = Number(process.env.SMTP_PORT || 587);
  try {
    const transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user, pass },
    });
    await transport.sendMail({ from, to, subject: input.subject, text: input.text });
    return { ok: true };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Envoi d'e-mail interrompu.";
    return { ok: false, error: message };
  }
}

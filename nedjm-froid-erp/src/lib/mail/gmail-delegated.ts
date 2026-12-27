import { createSign } from "node:crypto";

const GMAIL_SEND_SCOPE = "https://www.googleapis.com/auth/gmail.send";
const TOKEN_URL = "https://oauth2.googleapis.com/token";

export type DelegatedMail = {
  from: string;
  to: string;
  subject: string;
  text: string;
};

type ServiceAccount = {
  client_email: string;
  private_key: string;
};

function base64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

function encodeHeader(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) return value;
  return `=?UTF-8?B?${Buffer.from(value, "utf8").toString("base64")}?=`;
}

export function readDelegatedServiceAccount(
  raw = process.env.GMAIL_DELEGATED_SERVICE_ACCOUNT_JSON,
): ServiceAccount | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ServiceAccount>;
    const clientEmail = parsed.client_email?.trim();
    const privateKey = parsed.private_key?.replace(/\\n/g, "\n").trim();
    if (!clientEmail || !privateKey) return null;
    return { client_email: clientEmail, private_key: privateKey };
  } catch {
    return null;
  }
}

export function delegatedRawMessage(mail: DelegatedMail): string {
  const body = Buffer.from(mail.text, "utf8").toString("base64");
  const rfc822 = [
    `From: ${mail.from}`,
    `To: ${mail.to}`,
    `Subject: ${encodeHeader(mail.subject)}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    body,
  ].join("\r\n");
  return base64url(rfc822);
}

function assertion(account: ServiceAccount, from: string, now = Math.floor(Date.now() / 1000)): string {
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64url(
    JSON.stringify({
      iss: account.client_email,
      sub: from,
      scope: GMAIL_SEND_SCOPE,
      aud: TOKEN_URL,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  signer.end();
  return `${header}.${claim}.${signer.sign(account.private_key, "base64url")}`;
}

async function accessToken(account: ServiceAccount, from: string): Promise<string> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: assertion(account, from),
    }),
  });
  const payload = (await response.json().catch(() => null)) as { access_token?: string; error?: string } | null;
  if (!response.ok || !payload?.access_token) {
    throw new Error(payload?.error || `Jeton Gmail refusé (${response.status}).`);
  }
  return payload.access_token;
}

/** Send as a Workspace mailbox. The service account must be allowed to impersonate `from`. */
export async function sendDelegatedGmail(
  mail: DelegatedMail,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const account = readDelegatedServiceAccount();
  if (!account) {
    return { ok: false, error: "Envoi Gmail Workspace non configuré (GMAIL_DELEGATED_SERVICE_ACCOUNT_JSON)." };
  }
  try {
    const token = await accessToken(account, mail.from);
    const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ raw: delegatedRawMessage(mail) }),
    });
    if (!response.ok) {
      return { ok: false, error: `Gmail a refusé l'envoi (${response.status}).` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Envoi Gmail interrompu." };
  }
}

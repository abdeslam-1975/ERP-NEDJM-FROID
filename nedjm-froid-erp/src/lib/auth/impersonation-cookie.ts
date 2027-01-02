import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/** Holds the original Super Admin session while « Se connecter en tant que » is active. */
export const IMPERSONATION_COOKIE = "nf_impersonator";
export const IMPERSONATION_MAX_AGE = 60 * 60 * 12;
const CHUNK_SIZE = 3000;
const MAX_CHUNKS = 8;

export type ImpersonationPayload = {
  v: 1;
  adminId: string;
  adminName: string;
  adminEmail: string;
  targetId: string;
  targetName: string;
  targetEmail: string;
  accessToken: string;
  refreshToken: string;
  activeSiteId: string | null;
  startedAt: number;
};

export type ImpersonationView = {
  adminId: string;
  adminName: string;
  targetId: string;
  targetName: string;
  targetEmail: string;
};

export type CookieReader = {
  get(name: string): { value: string } | undefined;
};

function secretKey(): Buffer | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!secret) return null;
  return createHash("sha256").update(`nf-impersonation-v1:${secret}`).digest();
}

export function sealImpersonation(payload: ImpersonationPayload): string | null {
  const key = secretKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${Buffer.concat([iv, tag, encrypted]).toString("base64url")}`;
}

export function unsealImpersonation(token: string | null | undefined): ImpersonationPayload | null {
  if (!token || !token.startsWith("v1.")) return null;
  const key = secretKey();
  if (!key) return null;
  try {
    const raw = Buffer.from(token.slice(3), "base64url");
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const json = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const data = JSON.parse(json) as ImpersonationPayload;
    if (data?.v !== 1 || !data.adminId || !data.targetId || !data.accessToken || !data.refreshToken) return null;
    return data;
  } catch {
    return null;
  }
}

export function splitImpersonationCookie(sealed: string): { name: string; value: string }[] {
  if (sealed.length <= CHUNK_SIZE) return [{ name: IMPERSONATION_COOKIE, value: sealed }];
  const parts: { name: string; value: string }[] = [];
  for (let i = 0; i < sealed.length; i += CHUNK_SIZE) {
    parts.push({ name: `${IMPERSONATION_COOKIE}.${parts.length}`, value: sealed.slice(i, i + CHUNK_SIZE) });
  }
  return parts;
}

export function readSealedImpersonation(cookies: CookieReader): string | null {
  const single = cookies.get(IMPERSONATION_COOKIE)?.value;
  if (single) return single;
  const parts: string[] = [];
  for (let i = 0; i < MAX_CHUNKS; i++) {
    const part = cookies.get(`${IMPERSONATION_COOKIE}.${i}`)?.value;
    if (!part) break;
    parts.push(part);
  }
  return parts.length ? parts.join("") : null;
}

export function readImpersonation(cookies: CookieReader): ImpersonationPayload | null {
  return unsealImpersonation(readSealedImpersonation(cookies));
}

export function impersonationView(payload: ImpersonationPayload): ImpersonationView {
  return {
    adminId: payload.adminId,
    adminName: payload.adminName,
    targetId: payload.targetId,
    targetName: payload.targetName,
    targetEmail: payload.targetEmail,
  };
}

export function impersonationCookieNames(): string[] {
  return [IMPERSONATION_COOKIE, ...Array.from({ length: MAX_CHUNKS }, (_, i) => `${IMPERSONATION_COOKIE}.${i}`)];
}

export function impersonationCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: IMPERSONATION_MAX_AGE,
  };
}

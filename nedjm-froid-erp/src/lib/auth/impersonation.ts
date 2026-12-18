import { cookies } from "next/headers";
import {
  impersonationCookieNames,
  impersonationCookieOptions,
  impersonationView,
  readImpersonation,
  sealImpersonation,
  splitImpersonationCookie,
  type ImpersonationPayload,
  type ImpersonationView,
} from "@/lib/auth/impersonation-cookie";

export async function currentImpersonation(): Promise<ImpersonationPayload | null> {
  return readImpersonation(await cookies());
}

export async function currentImpersonationView(): Promise<ImpersonationView | null> {
  const payload = await currentImpersonation();
  return payload ? impersonationView(payload) : null;
}

export async function writeImpersonationCookie(payload: ImpersonationPayload): Promise<boolean> {
  const sealed = sealImpersonation(payload);
  if (!sealed) return false;
  const parts = splitImpersonationCookie(sealed);
  if (parts.length > 8) return false;
  const store = await cookies();
  for (const name of impersonationCookieNames()) store.delete(name);
  const options = impersonationCookieOptions();
  for (const part of parts) store.set(part.name, part.value, options);
  return true;
}

export async function clearImpersonationCookie(): Promise<void> {
  const store = await cookies();
  for (const name of impersonationCookieNames()) store.delete(name);
}

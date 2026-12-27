"use server";

import { createClient } from "@/lib/supabase/server";

export type MfaStart =
  | { ok: true; mode: "enroll" | "challenge"; factorId: string; qr: string; secret: string }
  | { ok: false; error: string };

export async function startMfaAction(): Promise<MfaStart> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "Session expirée." };

  const factors = await supabase.auth.mfa.listFactors();
  if (factors.error) return { ok: false, error: factors.error.message };
  const verified = factors.data.totp.find((factor) => factor.status === "verified");
  if (verified) {
    return { ok: true, mode: "challenge", factorId: verified.id, qr: "", secret: "" };
  }
  for (const factor of factors.data.totp) {
    if (factor.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: factor.id });
  }

  const enrolled = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "NEDJM FROID" });
  if (enrolled.error || !enrolled.data) {
    return {
      ok: false,
      error: enrolled.error?.message ?? "Activation TOTP impossible. Activez TOTP sur le projet Supabase.",
    };
  }
  return {
    ok: true,
    mode: "enroll",
    factorId: enrolled.data.id,
    qr: enrolled.data.totp.qr_code,
    secret: enrolled.data.totp.secret,
  };
}

export async function verifyMfaAction(factorId: string, code: string): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!/^[0-9]{6}$/.test(code.trim())) return { ok: false, error: "Saisissez le code à 6 chiffres." };
  const supabase = await createClient();
  const challenge = await supabase.auth.mfa.challenge({ factorId });
  if (challenge.error || !challenge.data) {
    return { ok: false, error: challenge.error?.message ?? "Défi MFA impossible." };
  }
  const verified = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challenge.data.id,
    code: code.trim(),
  });
  if (verified.error) return { ok: false, error: "Code incorrect. Réessayez." };
  return { ok: true };
}

"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { ACTIVE_SITE_COOKIE, VIEW_AS_COOKIE, getWorkspaceProfile } from "@/lib/auth/get-workspace";
import {
  clearImpersonationCookie,
  currentImpersonation,
  writeImpersonationCookie,
} from "@/lib/auth/impersonation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: string };

export type ImpersonationAccount = {
  id: string;
  fullName: string;
  email: string;
  status: string;
  roles: string[];
  isSelf: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function one<T>(value: T | T[] | null | undefined): T | null {
  if (value == null) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

async function audit(actorId: string, targetId: string, event: string, detail: Record<string, unknown>) {
  try {
    const service = createServiceClient();
    await service.rpc("sys_audit_write", {
      p_user_id: actorId,
      p_action: "UPDATE",
      p_table_name: "sys_users",
      p_target_id: targetId,
      p_old: null,
      p_new: { event, ...detail },
      p_ip: null,
      p_user_agent: null,
      p_request_id: null,
    });
  } catch {
    // The preview itself must not fail because the audit trail is unavailable.
  }
}

export async function listImpersonationAccounts(): Promise<ActionResult<ImpersonationAccount[]>> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return { ok: false, error: "Session expirée." };
  if (!workspace.isSuperAdmin) return { ok: false, error: "Réservé au SUPER_ADMIN." };
  if (await currentImpersonation()) return { ok: false, error: "Quittez d'abord le mode aperçu." };

  const supabase = await createClient();
  const [users, links] = await Promise.all([
    supabase.from("sys_users").select("id, full_name, email, status").order("full_name"),
    supabase.from("sys_user_site_roles").select("user_id, role:sys_roles ( label_fr, code )"),
  ]);
  const failed = users.error ?? links.error;
  if (failed) return { ok: false, error: failed.message };

  const roles = new Map<string, Set<string>>();
  for (const row of links.data ?? []) {
    const role = one(row.role as { label_fr: string; code: string } | { label_fr: string; code: string }[] | null);
    if (!role) continue;
    const set = roles.get(row.user_id as string) ?? new Set<string>();
    set.add(role.label_fr || role.code);
    roles.set(row.user_id as string, set);
  }

  return {
    ok: true,
    data: (users.data ?? []).map((user) => ({
      id: user.id as string,
      fullName: String(user.full_name ?? ""),
      email: String(user.email ?? ""),
      status: String(user.status ?? ""),
      roles: [...(roles.get(user.id as string) ?? [])].sort(),
      isSelf: user.id === workspace.id,
    })),
  };
}

export async function startImpersonation(userId: string): Promise<ActionResult> {
  const workspace = await getWorkspaceProfile();
  if (!workspace) return { ok: false, error: "Session expirée." };
  if (!workspace.isSuperAdmin) return { ok: false, error: "Réservé au SUPER_ADMIN." };
  if (await currentImpersonation()) return { ok: false, error: "Un aperçu est déjà en cours." };
  if (!UUID_RE.test(userId)) return { ok: false, error: "Compte invalide." };
  if (userId === workspace.id) return { ok: false, error: "Choisissez un autre compte que le vôtre." };

  const supabase = await createClient();
  const { data: sessionData } = await supabase.auth.getSession();
  const session = sessionData.session;
  if (!session?.access_token || !session.refresh_token) {
    return { ok: false, error: "Session d'origine introuvable." };
  }

  const { data: target, error: targetError } = await supabase
    .from("sys_users")
    .select("id, email, full_name, status")
    .eq("id", userId)
    .maybeSingle();
  if (targetError) return { ok: false, error: targetError.message };
  if (!target) return { ok: false, error: "Compte introuvable." };
  if (target.status !== "ACTIVE") {
    return { ok: false, error: "Ce compte n'est pas actif : l'aperçu n'est possible que pour un compte actif." };
  }
  if (!target.email) return { ok: false, error: "Ce compte n'a pas d'adresse e-mail." };

  let service: ReturnType<typeof createServiceClient>;
  try {
    service = createServiceClient();
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "Service role indisponible." };
  }

  const { data: link, error: linkError } = await service.auth.admin.generateLink({
    type: "magiclink",
    email: String(target.email),
  });
  const hashed = link?.properties?.hashed_token;
  if (linkError || !hashed) {
    return { ok: false, error: linkError?.message || "Impossible d'ouvrir une session pour ce compte." };
  }

  const store = await cookies();
  const activeSiteId = store.get(ACTIVE_SITE_COOKIE)?.value ?? null;
  const saved = await writeImpersonationCookie({
    v: 1,
    adminId: workspace.id,
    adminName: workspace.fullName,
    adminEmail: workspace.email,
    targetId: target.id,
    targetName: target.full_name,
    targetEmail: String(target.email),
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    activeSiteId,
    startedAt: Date.now(),
  });
  if (!saved) return { ok: false, error: "Impossible de conserver la session d'origine." };

  let verified = await supabase.auth.verifyOtp({ type: "magiclink", token_hash: hashed });
  if (verified.error || verified.data.user?.id !== target.id) {
    verified = await supabase.auth.verifyOtp({ type: "email", token_hash: hashed });
  }
  const verifyError = verified.error;
  const verifiedUser = verified.data.user;
  if (verifyError || verifiedUser?.id !== target.id) {
    await clearImpersonationCookie();
    await supabase.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
    return { ok: false, error: verifyError?.message || "La session de ce compte n'a pas pu être ouverte." };
  }

  store.delete(ACTIVE_SITE_COOKIE);
  store.delete(VIEW_AS_COOKIE);
  await audit(workspace.id, target.id, "IMPERSONATION_START", {
    admin_email: workspace.email,
    target_email: target.email,
  });
  revalidatePath("/", "layout");
  return { ok: true, data: undefined };
}

export async function stopImpersonation(): Promise<ActionResult<{ redirectTo: string }>> {
  const payload = await currentImpersonation();
  if (!payload) return { ok: false, error: "Aucun aperçu en cours." };

  const supabase = await createClient();
  const { data: current } = await supabase.auth.getUser();
  const { error } = await supabase.auth.setSession({
    access_token: payload.accessToken,
    refresh_token: payload.refreshToken,
  });
  if (error) {
    return { ok: false, error: "Impossible de revenir au compte Super Admin. Réessayez." };
  }

  const { data: restored } = await supabase.auth.getUser();
  if (restored.user?.id !== payload.adminId) {
    return { ok: false, error: "Le compte Super Admin n'a pas pu être restauré." };
  }

  await clearImpersonationCookie();
  const store = await cookies();
  store.delete(VIEW_AS_COOKIE);
  if (payload.activeSiteId) {
    store.set(ACTIVE_SITE_COOKIE, payload.activeSiteId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  } else {
    store.delete(ACTIVE_SITE_COOKIE);
  }

  await audit(payload.adminId, payload.targetId, "IMPERSONATION_STOP", {
    admin_email: payload.adminEmail,
    target_email: payload.targetEmail,
    previous_user: current.user?.id ?? null,
  });
  revalidatePath("/", "layout");
  return { ok: true, data: { redirectTo: "/parametres/connexion-en-tant-que" } };
}

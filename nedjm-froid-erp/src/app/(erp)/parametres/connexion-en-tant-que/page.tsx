import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { RhAlert, RhPageHeader } from "@/components/rh/rh-ui";
import { ImpersonationManager } from "@/components/settings/impersonation-manager";
import { listImpersonationAccounts } from "@/lib/actions/impersonation";
import { currentImpersonation } from "@/lib/auth/impersonation";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";

export const dynamic = "force-dynamic";

export default async function ImpersonationSettingsPage() {
  const workspace = await getWorkspaceProfile();
  if (!workspace) redirect("/login");
  if (await currentImpersonation()) redirect("/");
  if (!workspace.isSuperAdmin) redirect("/?error=forbidden");
  const data = await listImpersonationAccounts();

  return (
    <AppShell title="Se connecter en tant que">
      <div className="space-y-6">
        <RhPageHeader
          eyebrow="Paramètres · الإعدادات"
          title="Se connecter en tant que · الدخول كحساب آخر"
          description="Choisissez un compte existant pour ouvrir l'application avec ses droits et son interface, comme son titulaire la voit. Ce mode sert aux tests et à l'administration. Il ne modifie ni l'e-mail ni le mot de passe du compte. Un bandeau reste visible pour revenir à votre compte Super Admin."
        />
        {data.ok ? (
          <ImpersonationManager accounts={data.data} />
        ) : (
          <RhAlert tone="danger">{data.error}</RhAlert>
        )}
      </div>
    </AppShell>
  );
}

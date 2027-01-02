"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AppProviders, PageTransition } from "@/components/layout/app-providers";
import { ArrangeBar } from "@/components/layout/arrange";
import { ShellTitleProvider, useShellTitle } from "@/components/layout/shell-title";
import { Sidebar, type SidebarUser } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { UiLayoutProvider, useUiLayout } from "@/components/layout/ui-layout-context";
import { ImpersonationBanner } from "@/components/layout/impersonation-banner";
import { ViewAsBanner } from "@/components/layout/view-as-banner";
import { HrAssistant } from "@/components/rh/hr-assistant";
import { RhSectionTabs, RhSubTabs } from "@/components/rh/rh-module-nav";
import { SettingsFrame } from "@/components/settings/settings-frame";
import type { ImpersonationView } from "@/lib/auth/impersonation-cookie";
import type { WorkspaceSite, WorkspaceViewAs } from "@/lib/auth/types";
import type { NotificationRow } from "@/lib/actions/decisions";
import type { UiLayoutData } from "@/lib/ui/resolve";
import { isPathBlocked } from "@/lib/ui/resolve";
import { isSettingsPath, resolveSettingsGroups } from "@/lib/ui/settings-center";

const TITLES: Record<string, string> = {
  "/": "Tableau de Bord",
  "/simulateur": "Simulateur",
  "/decisions": "Centre de décisions",
  "/caisse": "GESTION CAISSE 2026",
  "/ventes": "GESTION VENTES",
  "/ventes/bons-de-commande": "BON DE COMMANDE",
  "/achats": "Achats & fournisseurs",
  "/finance": "GESTION BANQUES 2026",
  "/finance/activite": "Activité finance — تقرير النشاط",
  "/parametres": "Paramètres",
  "/parametres/finance": "Paramètres financiers",
  "/parametres/rh": "Paramètres RH",
  "/parametres/rh/presence": "Feuille de présence",
  "/parametres/rh/cotisations": "Cotisations & impôts",
  "/parametres/rh/rubriques": "Rubriques de salaire",
  "/parametres/rh/documents": "Modèles de documents",
  "/parametres/rh/fiche": "Modèle de fiche employé",
  "/parametres/rh/listes": "Listes et codes",
  "/parametres/rh/bulletin": "Modèle de bulletin",
  "/parametres/utilisateurs": "Utilisateurs",
  "/parametres/accueil": "Accueil",
  "/parametres/interface": "Interface",
  "/parametres/acces": "Accès par compte",
  "/parametres/connexion-en-tant-que": "Se connecter en tant que",
  "/parametres/achats": "Paramètres achats & facturation",
  "/referentiels/clients": "Clients",
  "/referentiels/clients/nouveau": "Nouveau client",
  "/referentiels/chantiers": "Chantiers",
  "/referentiels/activites": "Codes d'activité",
  "/referentiels/contrats": "Contrats clients",
  "/commercial/ajustements": "Ajustements AN (brouillon)",
  "/administration/audit": "Journal d'audit",
  "/administration/chronometre": "Chronomètre de travail — الكرونومتر",
  "/administration/periodes": "Clôture des périodes",
  "/administration/roles": "Rôles",
  "/administration/permissions": "Droits par rôle",
  "/rh/legal/cadre": "Statuts & cadre",
  "/rh/courrier": "Courrier",
  "/rh/messagerie": "Messagerie interne",
  "/finance/courrier": "Correspondance",
};

function titleFor(pathname: string): string | null {
  if (TITLES[pathname]) return TITLES[pathname];
  if (pathname.startsWith("/decisions/")) return "Centre de décisions";
  if (pathname.startsWith("/referentiels/contrats/")) return "Workspace contrat";
  return null;
}

export function WorkspaceFrame({
  user,
  sites,
  activeSiteId,
  viewAs,
  impersonation,
  isSuperAdmin,
  roleCodes,
  css,
  layout,
  notifications,
  children,
}: {
  user: SidebarUser;
  sites: WorkspaceSite[];
  activeSiteId: string | null;
  viewAs: WorkspaceViewAs | null;
  impersonation: ImpersonationView | null;
  isSuperAdmin: boolean;
  roleCodes: string[];
  css: string;
  layout: UiLayoutData;
  notifications: NotificationRow[];
  children: ReactNode;
}) {
  return (
    <UiLayoutProvider value={layout}>
      <style>{css}</style>
      <AppProviders
        animations={layout.design?.animations ?? true}
        userMode={layout.prefs.mode}
        defaultMode={layout.design?.default_mode ?? null}
      >
        {impersonation ? <ImpersonationBanner preview={impersonation} /> : null}
        <ShellTitleProvider>
          <FrameBody
            user={user}
            sites={sites}
            activeSiteId={activeSiteId}
            isSuperAdmin={isSuperAdmin}
            roleCodes={roleCodes}
            notifications={notifications}
          >
            {children}
          </FrameBody>
        </ShellTitleProvider>
        <ArrangeBar />
        {viewAs ? <ViewAsBanner viewAs={viewAs} /> : null}
      </AppProviders>
    </UiLayoutProvider>
  );
}

function FrameBody({
  user,
  sites,
  activeSiteId,
  isSuperAdmin,
  roleCodes,
  notifications,
  children,
}: {
  user: SidebarUser;
  sites: WorkspaceSite[];
  activeSiteId: string | null;
  isSuperAdmin: boolean;
  roleCodes: string[];
  notifications: NotificationRow[];
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const layout = useUiLayout();
  const slot = useShellTitle();
  const hr = pathname === "/rh" || pathname.startsWith("/rh/");
  const fit =
    pathname === "/" ||
    pathname === "/rh/documents" ||
    /^\/rh\/documents\/(fiches|contrats|missions|conges|bulletins|autres)$/.test(pathname);
  const title = titleFor(pathname) ?? slot ?? "";
  const settingsGroups =
    layout && isSettingsPath(pathname) ? resolveSettingsGroups(layout, { isSuperAdmin, roleCodes }) : null;

  useEffect(() => {
    if (layout && isPathBlocked(layout, pathname)) router.replace("/?error=hidden");
  }, [layout, pathname, router]);

  return (
    <div className={`relative isolate flex bg-background text-foreground ${fit ? "h-dvh overflow-hidden" : "min-h-screen"}`}>
      <div aria-hidden className="ui-app-glow pointer-events-none fixed inset-0 -z-10 print:hidden" />
      <Sidebar user={user} sites={sites} activeSiteId={activeSiteId} />
      <div className={`flex min-w-0 flex-1 flex-col ${fit ? "min-h-0" : ""}`}>
        <Topbar
          title={title}
          nav={hr ? <RhSectionTabs /> : undefined}
          subnav={hr ? <RhSubTabs /> : undefined}
          tools={hr ? <HrAssistant /> : undefined}
          notifications={notifications}
        />
        <main className={fit ? "flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 pb-3 sm:px-6 [&>div]:flex [&>div]:h-full [&>div]:min-h-0 [&>div]:flex-1 [&>div]:flex-col" : "flex-1 px-4 pt-7 pb-8 sm:px-6"}>
          {settingsGroups ? (
            <SettingsFrame groups={settingsGroups}>
              <PageTransition>{children}</PageTransition>
            </SettingsFrame>
          ) : (
            <PageTransition>{children}</PageTransition>
          )}
        </main>
      </div>
    </div>
  );
}

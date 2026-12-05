import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AppProviders, PageTransition } from "@/components/layout/app-providers";
import { ArrangeBar } from "@/components/layout/arrange";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { UiLayoutProvider } from "@/components/layout/ui-layout-context";
import { ViewAsBanner } from "@/components/layout/view-as-banner";
import { SettingsFrame } from "@/components/settings/settings-frame";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { listMyNotifications } from "@/lib/actions/decisions";
import { PATHNAME_HEADER } from "@/lib/supabase/middleware";
import { designCss } from "@/lib/ui/design";
import { getUiLayout } from "@/lib/ui/layout";
import { isPathBlocked, themeCss } from "@/lib/ui/resolve";
import { isSettingsPath, resolveSettingsGroups } from "@/lib/ui/settings-center";

export async function AppShell({
  title,
  nav,
  subnav,
  tools,
  fit = false,
  children,
}: {
  title: string;
  /** Module tabs shown in the top bar in place of the title. */
  nav?: ReactNode;
  /** Second row of the top bar, under the module tabs. */
  subnav?: ReactNode;
  /** Module-specific buttons of the top bar. */
  tools?: ReactNode;
  /** Keep this screen inside the window, with no page scrollbar. */
  fit?: boolean;
  children: ReactNode;
}) {
  const workspacePromise = getWorkspaceProfile();
  const layoutPromise = getUiLayout();
  const headerPromise = headers();
  const workspace = await workspacePromise;

  if (!workspace) {
    redirect("/login");
  }
  const [layout, requestHeaders, notifications] = await Promise.all([
    layoutPromise,
    headerPromise,
    listMyNotifications().catch(() => null),
  ]);
  const pathname = requestHeaders.get(PATHNAME_HEADER);
  if (pathname && isPathBlocked(layout, pathname)) {
    redirect("/?error=hidden");
  }
  const settingsGroups =
    pathname && isSettingsPath(pathname)
      ? resolveSettingsGroups(layout, { isSuperAdmin: workspace.isSuperAdmin, roleCodes: workspace.roles.map((r) => r.roleCode) })
      : null;
  const css = designCss(layout.design, layout.prefs) + themeCss(layout.theme);
  const primaryRole = workspace.roles.find((r) => r.siteId === null) ?? workspace.roles[0] ?? null;
  const initials = workspace.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <UiLayoutProvider value={layout}>
      <style>{css}</style>
      <AppProviders
        animations={layout.design?.animations ?? true}
        userMode={layout.prefs.mode}
        defaultMode={layout.design?.default_mode ?? null}
      >
        <div className={`relative isolate flex bg-background text-foreground ${fit ? "h-dvh overflow-hidden" : "min-h-screen"}`}>
          <div aria-hidden className="ui-app-glow pointer-events-none fixed inset-0 -z-10 print:hidden" />
          <Sidebar
            user={{
              name: workspace.fullName,
              role: primaryRole?.roleLabelFr ?? "Utilisateur",
              initials: initials || "NF",
            }}
            sites={workspace.accessibleSites}
            activeSiteId={workspace.activeSite?.id ?? null}
          />
          <div className={`flex min-w-0 flex-1 flex-col ${fit ? "min-h-0" : ""}`}>
            <Topbar
              title={title}
              nav={nav}
              subnav={subnav}
              tools={tools}
              notifications={notifications?.ok ? notifications.data.rows : []}
            />
            <main className={fit ? "flex min-h-0 flex-1 flex-col overflow-hidden px-4 pt-3 pb-3 sm:px-6" : "flex-1 px-4 pt-7 pb-8 sm:px-6"}>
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
        <ArrangeBar />
        {workspace.viewAs ? <ViewAsBanner viewAs={workspace.viewAs} /> : null}
      </AppProviders>
    </UiLayoutProvider>
  );
}

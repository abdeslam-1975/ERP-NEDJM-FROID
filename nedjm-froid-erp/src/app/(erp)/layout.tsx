import type { ReactNode } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { WorkspaceFrame } from "@/components/layout/workspace-frame";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { currentImpersonationView } from "@/lib/auth/impersonation";
import { listMyNotifications } from "@/lib/actions/decisions";
import { PATHNAME_HEADER } from "@/lib/supabase/middleware";
import { designCss } from "@/lib/ui/design";
import { getUiLayout } from "@/lib/ui/layout";
import { isPathBlocked, themeCss } from "@/lib/ui/resolve";

/** One shell for the whole session. A click swaps the screen, it does not rebuild the application. */
export default async function ErpLayout({ children }: { children: ReactNode }) {
  const workspacePromise = getWorkspaceProfile();
  const layoutPromise = getUiLayout();
  const headerPromise = headers();
  const workspace = await workspacePromise;
  if (!workspace) redirect("/login");
  const impersonation = await currentImpersonationView();

  const [layout, requestHeaders, notifications] = await Promise.all([
    layoutPromise,
    headerPromise,
    listMyNotifications().catch(() => null),
  ]);
  const pathname = requestHeaders.get(PATHNAME_HEADER);
  if (pathname && isPathBlocked(layout, pathname)) redirect("/?error=hidden");

  const primaryRole = workspace.roles.find((role) => role.siteId === null) ?? workspace.roles[0] ?? null;
  const initials = workspace.fullName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");

  return (
    <WorkspaceFrame
      user={{
        name: workspace.fullName,
        role: primaryRole?.roleLabelFr ?? "Utilisateur",
        initials: initials || "NF",
      }}
      sites={workspace.accessibleSites}
      activeSiteId={workspace.activeSite?.id ?? null}
      viewAs={workspace.viewAs ?? null}
      impersonation={impersonation && impersonation.targetId === workspace.id ? impersonation : null}
      isSuperAdmin={workspace.isSuperAdmin}
      roleCodes={workspace.roles.map((role) => role.roleCode)}
      css={designCss(layout.design, layout.prefs) + themeCss(layout.theme)}
      layout={layout}
      notifications={notifications?.ok ? notifications.data.rows : []}
    >
      {children}
    </WorkspaceFrame>
  );
}

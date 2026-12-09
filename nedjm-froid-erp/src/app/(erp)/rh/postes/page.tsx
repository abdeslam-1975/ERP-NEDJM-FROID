import { PostesManager } from "@/components/rh/postes-manager";
import { listCatalogItems } from "@/lib/actions/hr-catalogs";
import { listPostes } from "@/lib/actions/hr-postes";
import { getWorkspaceProfile } from "@/lib/auth/get-workspace";
import { HR_SALARY_VALUE_ROLES, workspaceHasRole } from "@/lib/auth/require-roles";
import { attendancePostes } from "@/lib/hr/attendance-order";

export const dynamic = "force-dynamic";

export default async function PostesPage() {
  const [rows, workspace, titles] = await Promise.all([
    listPostes(),
    getWorkspaceProfile(),
    listCatalogItems("job_title"),
  ]);
  const canEdit = workspace ? workspaceHasRole(workspace, HR_SALARY_VALUE_ROLES) : false;
  return (
    <PostesManager
        initialRows={rows.ok ? rows.data : []}
        canEdit={canEdit}
        canOrderPostes={Boolean(workspace?.isSuperAdmin)}
        jobTitles={attendancePostes(titles.ok ? titles.data : [])}
        loadError={(!rows.ok && rows.error) || (!titles.ok && titles.error) || undefined}
      />
  );
}

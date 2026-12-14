import type { HrEmployeeRow } from "@/lib/actions/hr-employees";

export type HrFicheIssueListRow = {
  id: string;
  employee_id: string;
  reference: string;
  hired_at: string | null;
  file_url: string | null;
  file_name: string | null;
  is_current: boolean;
  created_at: string | null;
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar: string | null;
  first_name_ar: string | null;
  nss: string | null;
  nin: string | null;
  birth_date: string | null;
  status: string;
  fiche_done_at: string | null;
  photo_url: string | null;
  irg_category: HrEmployeeRow["irg_category"];
  employee_created_at: string;
  updated_at: string;
};

function rowFromIssue(issue: HrFicheIssueListRow, employee?: HrEmployeeRow): HrEmployeeRow {
  return {
    id: employee?.id ?? issue.employee_id,
    matricule: employee?.matricule ?? issue.matricule,
    last_name: employee?.last_name ?? issue.last_name,
    first_name: employee?.first_name ?? issue.first_name,
    last_name_ar: employee?.last_name_ar ?? issue.last_name_ar,
    first_name_ar: employee?.first_name_ar ?? issue.first_name_ar,
    nss: employee?.nss ?? issue.nss,
    nin: employee?.nin ?? issue.nin,
    birth_date: employee?.birth_date ?? issue.birth_date,
    hired_at: issue.hired_at ?? employee?.hired_at ?? null,
    photo_url: employee?.photo_url ?? issue.photo_url,
    irg_category: employee?.irg_category ?? issue.irg_category ?? "STANDARD",
    status: employee?.status ?? issue.status,
    created_at: employee?.created_at ?? issue.employee_created_at,
    updated_at: employee?.updated_at ?? issue.updated_at,
    fiche_done_at: employee?.fiche_done_at ?? issue.fiche_done_at,
    fiche_reference: issue.reference,
    card_completion: employee?.card_completion,
    card_employee_id: issue.employee_id,
    previous_card: !issue.is_current,
    previous_file_url: issue.file_url,
    previous_file_name: issue.file_name,
    issue_id: issue.id,
  };
}

/** Current cards, plus each kept previous card as its own row. */
export function ficheCardRows(employees: HrEmployeeRow[], issues: HrFicheIssueListRow[]): HrEmployeeRow[] {
  const current: HrEmployeeRow[] = employees
    .filter((row) => row.fiche_done_at || row.fiche_reference)
    .map((row) => ({ ...row, card_employee_id: row.id, previous_card: false }));
  const present = new Set(current.map((row) => row.id));
  const byId = new Map(employees.map((row) => [row.id, row]));

  for (const issue of issues) {
    if (!issue.is_current || present.has(issue.employee_id)) continue;
    current.push({ ...rowFromIssue(issue, byId.get(issue.employee_id)), id: issue.employee_id, previous_card: false });
    present.add(issue.employee_id);
  }

  const previous = issues
    .filter((issue) => !issue.is_current)
    .map((issue) => ({
      ...rowFromIssue(issue, byId.get(issue.employee_id)),
      id: `${issue.employee_id}:${issue.id}`,
    }));

  return [...current, ...previous];
}

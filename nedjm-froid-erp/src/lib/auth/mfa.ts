export const MFA_ROLE_CODES = ["SUPER_ADMIN", "ADMIN_RH", "ADMIN_FINANCE", "GERANT"] as const;

export const MFA_PATH = "/compte/mfa";

export function roleRequiresMfa(roleCode: string | null | undefined): boolean {
  return MFA_ROLE_CODES.includes(roleCode as (typeof MFA_ROLE_CODES)[number]);
}

export function assignmentsRequireMfa(
  rows: Array<{ role?: { code?: string | null } | { code?: string | null }[] | null }>,
): boolean {
  return rows.some((row) => {
    const role = Array.isArray(row.role) ? row.role[0] : row.role;
    return roleRequiresMfa(role?.code);
  });
}

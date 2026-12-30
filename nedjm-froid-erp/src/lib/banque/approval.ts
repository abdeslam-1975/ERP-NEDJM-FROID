export const BANQUE_APPROVAL_ADMIN_EMAIL = "abdeslam@nedjm-froid.com";
export const BANQUE_APPROVAL_START = "2027-07-01";

export type BanqueApprovalStatus = "pending" | "approved" | "rejected";

export function isBanqueApprovalAdmin(email: string | null | undefined): boolean {
  return (email ?? "").trim().toLowerCase() === BANQUE_APPROVAL_ADMIN_EMAIL;
}

export function banqueApprovalRequired(todayIso: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(todayIso) && todayIso >= BANQUE_APPROVAL_START;
}

export function normalizeBanqueApprovalStatus(value: unknown): BanqueApprovalStatus {
  return value === "pending" || value === "rejected" ? value : "approved";
}

export function banqueLinePosted(status: unknown): boolean {
  return normalizeBanqueApprovalStatus(status) === "approved";
}

import type { BanqueActionPolicy, BanqueActionWindowUnit } from "@/lib/banque/types";

const MS: Record<BanqueActionWindowUnit, number> = {
  hour: 3_600_000,
  day: 86_400_000,
  week: 7 * 86_400_000,
  month: 30 * 86_400_000,
  year: 365 * 86_400_000,
};

export function isBanqueActionWindowUnit(value: string): value is BanqueActionWindowUnit {
  return value === "hour" || value === "day" || value === "week" || value === "month" || value === "year";
}

export function banqueActionWindowMs(value: number, unit: BanqueActionWindowUnit): number {
  return Math.max(0, value) * MS[unit];
}

export function banqueActionStillOpen(
  createdAt: string | null | undefined,
  policy: BanqueActionPolicy | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!policy || !policy.active) return true;
  if (!createdAt) return false;
  const created = new Date(createdAt).getTime();
  if (!Number.isFinite(created)) return false;
  return nowMs <= created + banqueActionWindowMs(policy.window_value, policy.window_unit);
}

export function resolveBanqueLineActions(params: {
  isActionAdmin: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  policy: BanqueActionPolicy | null;
  createdAt: string | null | undefined;
  reconciled: boolean;
}): { can_edit_action: boolean; can_delete_action: boolean } {
  if (params.reconciled) {
    return { can_edit_action: false, can_delete_action: false };
  }
  if (params.isActionAdmin) {
    return {
      can_edit_action: params.canUpdate,
      can_delete_action: params.canDelete,
    };
  }
  const open = banqueActionStillOpen(params.createdAt, params.policy);
  const editOk = params.canUpdate && (!params.policy || (params.policy.can_edit && open));
  const delOk = params.canDelete && (!params.policy || (params.policy.can_delete && open));
  return { can_edit_action: editOk, can_delete_action: delOk };
}

export const BANQUE_ACTION_UNIT_OPTIONS: { value: BanqueActionWindowUnit; label: string }[] = [
  { value: "hour", label: "Heure(s)" },
  { value: "day", label: "Jour(s)" },
  { value: "week", label: "Semaine(s)" },
  { value: "month", label: "Mois" },
  { value: "year", label: "Année(s)" },
];

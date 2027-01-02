import { algiersToday } from "@/lib/caisse/soldes";

export type PurchaseRequestStatus = "draft" | "sent" | "approved" | "rejected" | "used";

/** Seul compte qui reçoit l'e-mail des demandes d'achat. */
export const PURCHASE_REQUEST_EMAIL = "abdeslam@nedjm-froid.com";

export type PurchaseRule = {
  ready: boolean;
  threshold: number;
  activeFrom: string | null;
};

/** True once the purchase-request feature has reached its start date. */
export function purchaseRuleStarted(activeFrom: string | null | undefined, at: string | number = Date.now()): boolean {
  if (!activeFrom) return false;
  const start = Date.parse(activeFrom);
  const moment = typeof at === "number" ? at : Date.parse(at);
  return Number.isFinite(start) && Number.isFinite(moment) && moment >= start;
}

/** Start date of the purchase-request feature, shown in Algiers time (jj/mm/aaaa). */
export function purchaseRuleStartLabel(activeFrom: string): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Africa/Algiers",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(activeFrom));
}

export function purchaseRequestRequired(input: {
  ready: boolean;
  kind?: string;
  /** Date de l'opération (aaaa-mm-jj). C'est elle qui décide, pas la date de saisie. */
  opDate: string;
  activeFrom?: string | null;
  total: number;
  threshold: number;
}): boolean {
  if (!input.ready) return false;
  if (input.kind && input.kind !== "ACHAT") return false;
  if (!purchaseRuleStarted(input.activeFrom)) return false;
  const startDay = algiersToday(new Date(input.activeFrom!));
  const opDay = (input.opDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opDay) || opDay < startDay) return false;
  return input.total >= input.threshold;
}

export function purchaseRequestStatusLabel(status: PurchaseRequestStatus, notifyOk: boolean): string {
  if (status === "draft") return "Brouillon";
  if (status === "sent") return notifyOk ? "Envoyée — attente super-admin" : "Envoyée — avis incomplet";
  if (status === "approved") return "Acceptée";
  if (status === "rejected") return "Refusée";
  return "Utilisée";
}

export function purchaseRequestUsable(input: {
  status: PurchaseRequestStatus;
  notifyEmailOk: boolean;
  notifyTelegramOk: boolean;
  buyer: string;
  estimatedTotal: number;
  purchaseTotal: number;
  usedOperationId?: string | null;
  operationId?: string | null;
}): boolean {
  if (!input.notifyEmailOk || !input.notifyTelegramOk) return false;
  if (input.buyer.trim() === "") return false;
  if (input.purchaseTotal > input.estimatedTotal) return false;
  if (input.status === "approved" && !input.usedOperationId) return true;
  if (
    (input.status === "approved" || input.status === "used") &&
    input.operationId &&
    input.usedOperationId === input.operationId
  ) {
    return true;
  }
  return false;
}

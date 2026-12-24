export type PurchaseRequestStatus = "draft" | "sent" | "approved" | "rejected" | "used";

/** Seul compte qui reçoit l'e-mail des demandes d'achat. */
export const PURCHASE_REQUEST_EMAIL = "abdeslam@nedjm-froid.com";

export type PurchaseRule = {
  ready: boolean;
  threshold: number;
  activeFrom: string | null;
};

export function purchaseRequestRequired(input: {
  ready: boolean;
  kind?: string;
  createdAt?: string | null;
  activeFrom?: string | null;
  total: number;
  threshold: number;
}): boolean {
  if (!input.ready) return false;
  if (input.kind && input.kind !== "ACHAT") return false;
  if (!input.activeFrom) return false;
  if (input.createdAt && input.createdAt < input.activeFrom) return false;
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

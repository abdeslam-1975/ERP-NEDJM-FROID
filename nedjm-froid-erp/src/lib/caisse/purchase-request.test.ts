import { describe, expect, it } from "vitest";
import {
  purchaseRequestRequired,
  purchaseRequestStatusLabel,
  purchaseRequestUsable,
} from "./purchase-request";
import { PURCHASE_REQUEST_EMAIL } from "./purchase-request";

describe("demande d'achat caisse", () => {
  const activeFrom = "2026-12-24T09:00:00.000Z";

  it("exige la demande à partir du seuil, achats seulement", () => {
    expect(
      purchaseRequestRequired({
        ready: true,
        kind: "ACHAT",
        createdAt: "2026-12-24T10:00:00.000Z",
        activeFrom,
        total: 5000,
        threshold: 5000,
      }),
    ).toBe(true);
    expect(
      purchaseRequestRequired({
        ready: true,
        kind: "ACHAT",
        createdAt: "2026-12-24T10:00:00.000Z",
        activeFrom,
        total: 4999.99,
        threshold: 5000,
      }),
    ).toBe(false);
    expect(
      purchaseRequestRequired({
        ready: true,
        kind: "AVANCE",
        createdAt: "2026-12-24T10:00:00.000Z",
        activeFrom,
        total: 20000,
        threshold: 5000,
      }),
    ).toBe(false);
  });

  it("laisse les opérations créées avant l'activation", () => {
    expect(
      purchaseRequestRequired({
        ready: true,
        kind: "ACHAT",
        createdAt: "2026-12-20T10:00:00.000Z",
        activeFrom,
        total: 18000,
        threshold: 5000,
      }),
    ).toBe(false);
  });

  it("n'accepte une demande que notifiée, du même achat, et suffisante", () => {
    expect(
      purchaseRequestUsable({
        status: "approved",
        notifyEmailOk: true,
        notifyTelegramOk: true,
        buyer: "S.TOUZARI",
        estimatedTotal: 12000,
        purchaseTotal: 11000,
      }),
    ).toBe(true);
    expect(
      purchaseRequestUsable({
        status: "approved",
        notifyEmailOk: true,
        notifyTelegramOk: false,
        buyer: "S.TOUZARI",
        estimatedTotal: 12000,
        purchaseTotal: 11000,
      }),
    ).toBe(false);
    expect(
      purchaseRequestUsable({
        status: "approved",
        notifyEmailOk: true,
        notifyTelegramOk: true,
        buyer: "S.TOUZARI",
        estimatedTotal: 10000,
        purchaseTotal: 11000,
      }),
    ).toBe(false);
    expect(purchaseRequestStatusLabel("sent", false)).toBe("Envoyée — avis incomplet");
  });

  it("envoie la demande uniquement au compte A.YAHIA CHERIF", () => {
    expect(PURCHASE_REQUEST_EMAIL).toBe("abdeslam@nedjm-froid.com");
  });
});

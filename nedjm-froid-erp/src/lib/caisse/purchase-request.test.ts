import { describe, expect, it } from "vitest";
import {
  purchaseRequestRequired,
  purchaseRequestStatusLabel,
  purchaseRequestUsable,
  purchaseRuleStarted,
  purchaseRuleStartLabel,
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

  it("ne démarre qu'à la date d'activation, quel que soit le format de l'heure", () => {
    const start = "2026-12-31T23:00:00+00:00";
    const rule = { ready: true, kind: "ACHAT", activeFrom: start, total: 18000, threshold: 5000 };
    expect(purchaseRuleStarted(start, "2026-12-31T22:59:59.000Z")).toBe(false);
    expect(purchaseRuleStarted(start, "2026-12-31T23:00:00.000Z")).toBe(true);
    expect(purchaseRuleStarted(start, "2027-01-01T00:30:00+02:00")).toBe(false);
    expect(purchaseRuleStarted(null, "2027-01-02T00:00:00.000Z")).toBe(false);
    expect(purchaseRequestRequired({ ...rule, createdAt: "2026-12-28T10:00:00.000Z" })).toBe(false);
    expect(purchaseRequestRequired({ ...rule, createdAt: "2027-01-01T07:00:00.123456+00:00" })).toBe(true);
    expect(purchaseRequestRequired({ ...rule, activeFrom: "2999-01-01T00:00:00Z" })).toBe(false);
    expect(purchaseRuleStartLabel(start)).toBe("01/01/2027");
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

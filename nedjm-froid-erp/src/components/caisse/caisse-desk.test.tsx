// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CaisseDashboard } from "@/lib/caisse/types";

const getCaissePurchaseBoard = vi.fn(async () => ({
  ok: true as const,
  data: {
    ready: true,
    threshold: 5000,
    activeFrom: "2026-12-31T23:00:00+00:00",
    isSuperAdmin: false,
    canChooseBuyer: false,
    userName: "S.MEDJILI",
    buyers: ["S.MEDJILI"],
    affectations: ["ATELIER"],
    units: ["U"],
    matricules: [],
    requests: [],
  },
}));

vi.mock("@/lib/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("@/lib/actions/caisse", () => {
  const names = [
    "addCaisseBuyer", "addCaisseListItem", "closeCaisseDay", "confirmCaisseBonMatch", "deleteCaisseBuyer",
    "deleteCaisseOperation", "getCaisseAdmin", "getCaisseAudit", "getCaisseClose", "getCaisseDashboard",
    "getCaisseOpeningForm", "getCaissePhoto", "removeCaisseListItem", "renameCaisseListItem",
    "listVoidedCaisseOperations", "reopenCaisseValidation", "restoreCaisseOperation", "saveCaisseFinance",
    "saveCaisseOpenings", "saveCaissePurchase", "saveCaisseRights", "setCaisseBuyerActive", "unlockCaisseDay",
    "updateCaisseBuyerProfile", "validateCaisseAdmin", "validateCaisseGerant", "readCaisseBonWithAi",
  ];
  return Object.fromEntries(names.map((name) => [name, vi.fn()]));
});
vi.mock("@/lib/actions/caisse-purchase-requests", () => ({
  getCaissePurchaseBoard: () => getCaissePurchaseBoard(),
  decideCaissePurchaseRequest: vi.fn(),
  retryCaissePurchaseRequestNotify: vi.fn(),
  saveCaissePurchaseRequest: vi.fn(),
  setCaissePurchaseThreshold: vi.fn(),
  submitCaissePurchaseRequest: vi.fn(),
}));
vi.mock("@/components/caisse/caisse-bulk-bons", () => ({ CaisseBulkBonsPanel: () => null }));

import { CaisseDesk } from "./caisse-desk";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const dashboard: CaisseDashboard = {
  flags: {
    isAdmin: false,
    isSuperAdmin: false,
    isGerant: false,
    validationReady: true,
    isMaster: false,
    isUnlimited: false,
    canSeeAllJournal: false,
    canSeeCaisse: false,
    canManage: false,
    canManageOpenings: false,
    canManageLists: false,
    canRestore: false,
    canValidateBons: false,
    userName: "S.MEDJILI",
  },
  today: "2026-12-28",
  solde: 0,
  totalDepenses: 0,
  totalAvances: 0,
  totalAlim: 0,
  months: [],
  buyers: ["S.MEDJILI"],
  userList: ["S.MEDJILI"],
  affectations: ["ATELIER"],
  units: ["U"],
  matricules: [],
  periodSummary: { label: "", month: "", ouverture: 0, achats: 0, avances: 0, alim: 0, mouvement: 0, soldeFin: 0 },
  monthlySoldes: [],
  buyerBalances: [],
  moneyRows: [],
  openings: {},
  openingDate: "2025-12-31",
  rows: [],
  closeStatus: null,
  month: "TOUS",
  buyer: "TOUS",
  type: "TOUS",
  purchaseRuleReady: true,
  purchaseThreshold: 5000,
  purchaseRuleActiveFrom: "2026-12-31T23:00:00+00:00",
};

describe("CaisseDesk — démarrage des demandes d'achat", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    getCaissePurchaseBoard.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  function button(label: string) {
    return [...container.querySelectorAll("button")].find((node) => node.textContent?.trim() === label);
  }

  async function click(label: string) {
    const node = button(label);
    expect(node).toBeDefined();
    await act(async () => node!.click());
  }

  async function fill(node: HTMLInputElement | HTMLSelectElement, value: string) {
    const proto = node instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(node, value);
    const type = node instanceof HTMLSelectElement ? "change" : "input";
    await act(async () => {
      node.dispatchEvent(new Event(type, { bubbles: true }));
    });
  }

  async function renderAt(now: string) {
    vi.setSystemTime(new Date(now));
    await act(async () => root.render(<CaisseDesk initial={dashboard} />));
  }

  async function fillLargePurchase() {
    await click("OPÉRATION");
    const modal = container.querySelector(".modal")!;
    await fill(modal.querySelector("select")!, "ATELIER");
    const inputs = modal.querySelectorAll<HTMLInputElement>("tbody tr input");
    await fill(inputs[0], "Compresseur");
    const numbers = modal.querySelectorAll<HTMLInputElement>('tbody input[type="number"]');
    await fill(numbers[0], "1");
    await fill(numbers[1], "18000");
  }

  it("laisse les achats libres et masque DEMANDES avant le 1er janvier 2027", async () => {
    await renderAt("2026-12-31T22:59:00Z");
    expect(button("DEMANDES")).toBeUndefined();
    expect(container.textContent).toContain("Demandes d'achat : démarrage le 01/01/2027");

    await fillLargePurchase();
    expect(getCaissePurchaseBoard).not.toHaveBeenCalled();
    expect(container.querySelector(".purchase-request-box")).toBeNull();
    await click("ENREGISTRER");
    expect(container.textContent).not.toContain("Ce montant exige une demande d'achat acceptée");
    expect(container.textContent).toContain("Ajoutez au moins un bon");
  });

  it("active les demandes d'achat à partir du 1er janvier 2027", async () => {
    await renderAt("2026-12-31T23:00:00Z");
    expect(container.textContent).toContain("demande d'achat acceptée obligatoire");
    await click("DEMANDES");
    expect(container.textContent).toContain("Envoyer la demande");
    await click("×");

    await fillLargePurchase();
    expect(container.querySelector(".purchase-request-box")).not.toBeNull();
    await click("ENREGISTRER");
    expect(container.textContent).toContain("Ce montant exige une demande d'achat acceptée");
  });
});

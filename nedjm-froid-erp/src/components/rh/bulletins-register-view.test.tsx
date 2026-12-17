// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/lib/actions/hr-bulletin-register", () => ({
  getPayslipBulletinHtml: vi.fn(),
  getPayslipsBulletinPdf: vi.fn(),
  requestEmployeeBulletin: vi.fn(),
  decideEmployeeBulletin: vi.fn(),
  deleteDraftPayslip: vi.fn(),
}));

import { BulletinsRegisterView } from "@/components/rh/bulletins-register-view";
import type { PayslipRegisterRow } from "@/lib/actions/hr-bulletin-register";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row: PayslipRegisterRow = {
  id: "11111111-1111-4111-8111-111111111111",
  employee_id: "22222222-2222-4222-8222-222222222222",
  period_year: 2026,
  period_month: 11,
  site_name: "El Gassi",
  matricule: "050/24",
  employee_name: "BENSAYAH LOTFI",
  poste: "TS en Froid HVAC",
  days_paid: 30,
  net_payable: 94999.99,
  status_code: "DRAFT",
  review_only: false,
  created_at: "2026-12-15T17:17:00.000Z",
};

describe("BulletinsRegisterView PDF actions", () => {
  it("offers a PDF download and a share action on each bulletin", () => {
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() =>
      root.render(<BulletinsRegisterView rows={[row]} employees={[]} archives={{}} />),
    );
    const labels = [...container.querySelectorAll("button")].map((button) => button.textContent?.trim());
    expect(labels).toContain("PDF");
    expect(labels).toContain("Partager");
    act(() => root.unmount());
  });
});

// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/actions/hr-salary", () => ({
  deleteSalaryRubrique: vi.fn(),
  setSalaryRubriqueActive: vi.fn(),
  upsertSalaryRubrique: vi.fn(),
}));

import { DeleteConfirmProvider } from "@/components/rh/delete-confirm";
import { SalaryRubricsManager } from "@/components/rh/salary-rubrics-manager";
import type { SalaryRubrique } from "@/lib/actions/hr-salary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function rubrique(index: number): SalaryRubrique {
  const code = String(100 + index);
  return {
    id: `r-${index}`,
    code,
    label_fr: `Rubrique ${code}`,
    label_ar: `بند ${code}`,
    definition_fr: "",
    definition_ar: "",
    nature: "indemnite",
    unit: "day",
    category: "1",
    cotisable: true,
    taxable: true,
    apply_scope: "site",
    default_amount: 0,
    sort_order: 100 + index,
    is_active: true,
  };
}

describe("SalaryRubricsManager", () => {
  it("shows every rubric on one vertically scrollable list", () => {
    const rows = Array.from({ length: 35 }, (_, index) => rubrique(index));
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() =>
      root.render(
        <DeleteConfirmProvider>
          <SalaryRubricsManager isSuperAdmin={false} rubriques={rows} />
        </DeleteConfirmProvider>,
      ),
    );

    expect(container.querySelectorAll("tbody tr")).toHaveLength(35);
    expect(container.textContent).toContain("35 lignes");
    expect(container.textContent).not.toContain("page ");
    expect(container.querySelector("button[aria-label='Page suivante']")).toBeNull();
    const scroll = container.querySelector<HTMLElement>(".overflow-auto");
    expect(scroll?.style.maxHeight).toBe("70vh");

    act(() => root.unmount());
  });
});

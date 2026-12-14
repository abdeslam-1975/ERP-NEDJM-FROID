// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmployeeFicheDialog } from "@/components/rh/employee-fiche";
import { DEFAULT_FICHE_SETTINGS } from "@/lib/hr/fiche-settings";
import type { HrEmployeeField } from "@/lib/actions/hr-employees";

vi.mock("@/lib/actions/hr-employees", () => ({
  listFicheSearchDirectory: vi.fn(async () => ({ ok: true, data: { employees: [], register: [] } })),
  uploadHrEmployeePhoto: vi.fn(),
}));

vi.mock("@/components/rh/employee-documents-upload", () => ({
  EmployeeDocumentsUpload: () => null,
}));

vi.mock("@/components/doc/use-print-kit", () => ({
  fetchPrintKit: vi.fn(),
}));

const fields: HrEmployeeField[] = [
  {
    id: "1",
    code: "matricule",
    label_ar: "",
    label_fr: "Matricule",
    value_type: "text",
    catalog_kind: null,
    storage_group: "core",
    section_ar: "",
    section_fr: "Identité",
    sort_order: 1,
    is_system: true,
    is_active: true,
    is_required: true,
  },
  {
    id: "2",
    code: "last_name",
    label_ar: "",
    label_fr: "Nom",
    value_type: "text",
    catalog_kind: null,
    storage_group: "core",
    section_ar: "",
    section_fr: "Identité",
    sort_order: 2,
    is_system: true,
    is_active: true,
    is_required: true,
  },
];

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let host: HTMLDivElement | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function renderDialog(props: { pending: boolean; saved: boolean; saveNotice: string | null }) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <EmployeeFicheDialog
        values={{ id: "emp-1", matricule: "096/08", last_name: "DERRAHI" }}
        setValues={() => undefined}
        fields={fields}
        catalogs={[]}
        fiche={DEFAULT_FICHE_SETTINGS}
        pending={props.pending}
        formError={null}
        saveNotice={props.saveNotice}
        saved={props.saved}
        onClose={() => undefined}
        onSubmit={() => undefined}
        onNew={() => undefined}
        onSearch={() => undefined}
      />,
    );
  });
  return document.body;
}

describe("état d'enregistrement de la fiche", () => {
  it("affiche جاري الحفظ pendant l'enregistrement", () => {
    const view = renderDialog({ pending: true, saved: false, saveNotice: "جاري الحفظ…" });
    const statuses = [...view.querySelectorAll('[role="status"]')].map((node) => node.textContent);
    expect(statuses.some((text) => text?.includes("جاري الحفظ"))).toBe(true);
    expect(view.textContent).toContain("جاري الحفظ");
  });

  it("affiche تم الحفظ après l'enregistrement", () => {
    const view = renderDialog({ pending: false, saved: true, saveNotice: "تم الحفظ" });
    const statuses = [...view.querySelectorAll('[role="status"]')].map((node) => node.textContent);
    expect(statuses.some((text) => text?.includes("تم الحفظ"))).toBe(true);
    expect(view.textContent).toContain("تم الحفظ");
  });
});

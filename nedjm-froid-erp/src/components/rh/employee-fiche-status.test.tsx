// @vitest-environment jsdom
import { act } from "react";
import { listHrFicheIssues } from "@/lib/actions/hr-documents";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EmployeeFicheDialog } from "@/components/rh/employee-fiche";
import { DEFAULT_FICHE_SETTINGS } from "@/lib/hr/fiche-settings";
import type { HrEmployeeField } from "@/lib/actions/hr-employees";

vi.mock("@/lib/actions/hr-employees", () => ({
  listFicheSearchDirectory: vi.fn(async () => ({ ok: true, data: { employees: [], register: [] } })),
  uploadHrEmployeePhoto: vi.fn(),
}));

vi.mock("@/lib/actions/hr-documents", () => ({
  listHrFicheIssues: vi.fn(async () => ({ ok: true, data: [] })),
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

  it("affiche la nouvelle carte et la carte précédente", async () => {
    vi.mocked(listHrFicheIssues).mockResolvedValueOnce({
      ok: true,
      data: [
        {
          id: "cur",
          reference: "2025/003",
          hired_at: "2025-06-03",
          file_url: "https://example.test/new.pdf",
          file_name: "nouvelle.pdf",
          is_current: true,
          created_at: "2026-12-14T18:00:00.000Z",
        },
        {
          id: "old",
          reference: "2008/001",
          hired_at: "2008-12-19",
          file_url: "https://example.test/old.pdf",
          file_name: "ancienne.pdf",
          is_current: false,
          created_at: "2026-12-14T17:00:00.000Z",
        },
      ],
    });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => {
      root?.render(
        <EmployeeFicheDialog
          values={{ id: "emp-1", matricule: "096/08", last_name: "DERRAHI", fiche_reference: "2025/003" }}
          setValues={() => undefined}
          fields={fields}
          catalogs={[]}
          fiche={DEFAULT_FICHE_SETTINGS}
          pending={false}
          formError={null}
          saveNotice="تم الحفظ"
          saved
          onClose={() => undefined}
          onSubmit={() => undefined}
          onNew={() => undefined}
          onSearch={() => undefined}
        />,
      );
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.body.textContent).toContain("2025/003");
    expect(document.body.textContent).toContain("03/06/2025");
    expect(document.body.textContent).toContain("2008/001");
    expect(document.body.textContent).toContain("19/12/2008");
    expect(document.body.textContent).toContain("précédente");
  });
});

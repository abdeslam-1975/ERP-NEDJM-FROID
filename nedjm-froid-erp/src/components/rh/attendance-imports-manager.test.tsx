// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/lib/actions/hr-attendance-archive", () => ({
  analyzeArchiveBatch: vi.fn(),
  cancelArchiveBatch: vi.fn(),
  commitArchiveBatch: vi.fn(),
  confirmCodeMapping: vi.fn(),
  getArchiveFileUrl: vi.fn(),
  listArchiveEmployees: vi.fn(),
  listArchiveLines: vi.fn(),
  listArchiveNameReview: vi.fn(),
  listUnknownCodes: vi.fn(),
  prepareArchivePieceUpload: vi.fn(),
  prepareArchiveUpload: vi.fn(),
  registerArchiveBatch: vi.fn(),
  registerArchivePiece: vi.fn(),
  requestArchiveMapping: vi.fn(),
  requestImportPolicy: vi.fn(),
  resolveArchiveConflicts: vi.fn(),
  revokeCodeMapping: vi.fn(),
  setArchiveNameAlias: vi.fn(),
  validateArchiveBatch: vi.fn(),
}));

import { DeleteConfirmProvider } from "@/components/rh/delete-confirm";
import { AttendanceImportsManager } from "@/components/rh/attendance-imports-manager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("AttendanceImportsManager", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) act(() => root?.unmount());
    container?.remove();
    root = null;
    container = null;
  });

  it("shows the imports page without the header explanation or the permanent notice", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    act(() =>
      root?.render(
        <DeleteConfirmProvider>
          <AttendanceImportsManager
            access={{
              read: true,
              create: true,
              cancel: true,
              validate: true,
              isSuperAdmin: true,
              userId: "user-1",
              mappingDecider: true,
              importerMayValidate: null,
              policyDecidedAt: null,
            }}
            batches={[]}
            detail={null}
            detailError={null}
            mappings={[]}
            sites={[]}
            legends={[]}
            view="lots"
            focusDecision={null}
          />
        </DeleteConfirmProvider>,
      ),
    );

    const text = container.textContent ?? "";
    expect(text).toContain("Imports d'archives de présence");
    expect(text).toContain("Modèle « une ligne par jour »");
    expect(text).toContain("Déposer un fichier");
    expect(text).toContain("Lots (0)");
    expect(text).toContain("Aucun lot d'import pour le moment.");
    expect(text).not.toContain("Reprise des présences tenues hors de l'application");
    expect(text).not.toContain("Un import d'archives ne crée aucune paie");
  });
});

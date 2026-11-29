import { describe, expect, it } from "vitest";
import { banqueDocsRequirementError } from "./docs-required";

const complete = {
  mode_label: "CHEQUE N° 12",
  mode_url: "data:image/png;base64,xxx",
  bc_label: "BC N° 99 du 01/03/2026",
  bc_url: "data:image/png;base64,yyy",
  fac_label: "",
  fac_url: null as string | null,
  line_kind: "MANUAL",
};

describe("banque docs required", () => {
  it("allows admin even when empty", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
        },
        true,
      ),
    ).toBeNull();
  });

  it("lists exact missing mode parts", () => {
    const msg = banqueDocsRequirementError(
      { ...complete, mode_label: "CHEQUE", mode_url: null },
      false,
    );
    expect(msg).toMatch(/Mode de paiement manquant/);
    expect(msg).toMatch(/N°/);
    expect(msg).toMatch(/pièce jointe/);
  });

  it("lists missing BC and FAC details when neither is complete", () => {
    const msg = banqueDocsRequirementError(
      {
        ...complete,
        bc_label: "BC N° 1",
        bc_url: null,
        fac_label: "",
        fac_url: null,
      },
      false,
    );
    expect(msg).toMatch(/BC manquant : date, pièce jointe/);
    expect(msg).toMatch(/FAC manquant : N°, date, pièce jointe/);
  });

  it("accepts facture alone without BC", () => {
    expect(
      banqueDocsRequirementError(
        {
          ...complete,
          bc_label: "",
          bc_url: null,
          fac_label: "FAC N° 7 du 02/03/2026",
          fac_url: "https://example/fac.pdf",
        },
        false,
      ),
    ).toBeNull();
  });

  it("skips virement and import", () => {
    expect(
      banqueDocsRequirementError(
        { ...complete, mode_url: null, line_kind: "VIREMENT" },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        { ...complete, mode_url: null, line_kind: "IMPORT" },
        false,
      ),
    ).toBeNull();
  });
});

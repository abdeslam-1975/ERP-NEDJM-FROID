import { describe, expect, it } from "vitest";
import { banqueDocsRequirementError } from "./docs-required";

const complete = {
  mode_label: "",
  mode_url: "data:image/png;base64,xxx",
  bc_label: "",
  bc_url: "data:image/png;base64,yyy",
  fac_label: "",
  fac_url: null as string | null,
  line_kind: "MANUAL",
};

describe("banque docs required (image minimum)", () => {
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

  it("accepts image-only mode and bc without labels", () => {
    expect(banqueDocsRequirementError(complete, false)).toBeNull();
  });

  it("rejects missing mode image", () => {
    const msg = banqueDocsRequirementError({ ...complete, mode_url: null }, false);
    expect(msg).toMatch(/Mode de paiement manquant : pièce jointe/);
  });

  it("rejects when neither bc nor fac has an image", () => {
    const msg = banqueDocsRequirementError(
      { ...complete, bc_url: null, fac_url: null },
      false,
    );
    expect(msg).toMatch(/Facture ou Bon de Commande/);
    expect(msg).toMatch(/pièce/);
  });

  it("accepts facture image alone without BC", () => {
    expect(
      banqueDocsRequirementError(
        {
          ...complete,
          bc_url: null,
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
  });
});

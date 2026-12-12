import { describe, expect, it } from "vitest";
import { banqueDocsRequirementError } from "./docs-required";

describe("banque docs required (any one image)", () => {
  it("allows admin with nothing", () => {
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

  it("accepts mode image alone", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: "data:image/png;base64,x",
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
        },
        false,
      ),
    ).toBeNull();
  });

  it("accepts bc image alone", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: "https://example/bc.pdf",
          fac_label: "",
          fac_url: null,
        },
        false,
      ),
    ).toBeNull();
  });

  it("accepts fac image alone", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: "https://example/fac.pdf",
        },
        false,
      ),
    ).toBeNull();
  });

  it("rejects when no image at all", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "CHEQUE N° 1",
          mode_url: null,
          bc_label: "BC N° 1",
          bc_url: null,
          fac_label: "",
          fac_url: null,
        },
        false,
      ),
    ).toMatch(/Pièce jointe manquante/);
  });

  it("skips frais bancaires without an image", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "FRAIS BANCAIRES",
          libelle: "Divers",
        },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "FOURNISSEUR",
          libelle: "FRAIS BANCAIRE - VIREMENT -",
        },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "FOURNISSEUR",
          libelle: "SARL GACO",
        },
        false,
      ),
    ).toMatch(/Pièce jointe manquante/);
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "-",
          libelle: "COMMISSION PAYÉE",
          debit: 0,
          credit: 0,
          frais: 400,
        },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "-",
          libelle: "TVA SUR COMMISSION",
          debit: 0,
          credit: 0,
          frais: "76",
        },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "-",
          libelle: "Divers",
          debit: "",
          credit: "",
          frais: "208.25",
        },
        false,
      ),
    ).toBeNull();
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "FOURNISSEUR",
          libelle: "SARL GACO",
          debit: 0,
          credit: 1500,
          frais: 208.25,
        },
        false,
      ),
    ).toMatch(/Pièce jointe manquante/);
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          affectation: "CAUTION",
          libelle: "S-CAUTION [EXP: 21/02/2027]",
          line_kind: "CAUTION",
          debit: 0,
          credit: 0,
          frais: 2380,
        },
        false,
      ),
    ).toMatch(/Pièce jointe manquante/);
  });

  it("skips virement", () => {
    expect(
      banqueDocsRequirementError(
        {
          mode_label: "",
          mode_url: null,
          bc_label: "",
          bc_url: null,
          fac_label: "",
          fac_url: null,
          line_kind: "VIREMENT",
        },
        false,
      ),
    ).toBeNull();
  });
});

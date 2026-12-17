import { describe, expect, it } from "vitest";
import { bulletinFonction, posteWithActivity, suggestActivityRegime } from "./activity-regime";

describe("suggestActivityRegime", () => {
  it("reads El Gassi labor as maintenance", () => {
    const suggestion = suggestActivityRegime({
      laborDesignations: [
        "Chef de maintenance HVAC",
        "Technicien Supérieur HVAC",
        "Technicien HVAC",
        "Agent frigoriste",
        "Factotum",
      ],
      contractNumber: "I/111/HMD-DEG/2024",
      clientName: "SONATRACH - Direction El Gassi",
    });
    expect(suggestion.regime).toBe("MAINTENANCE");
    expect(suggestion.maintenanceHits).toEqual(["Chef de maintenance HVAC"]);
  });

  it("reads travaux wording as BTPH", () => {
    const suggestion = suggestActivityRegime({
      laborDesignations: ["Chef de chantier gros oeuvre", "Maçon"],
      contractNumber: "BTPH-12",
    });
    expect(suggestion.regime).toBe("BTPH");
  });

  it("stays undecided when both sides weigh the same", () => {
    const suggestion = suggestActivityRegime({
      laborDesignations: ["Maintenance travaux"],
    });
    expect(suggestion.regime).toBeNull();
  });
});

describe("activity label beside the profession", () => {
  it("keeps the profession and adds the abbreviation", () => {
    expect(posteWithActivity("Technicien Supérieur HVAC", "MAINTENANCE")).toBe(
      "Technicien Supérieur HVAC · MAINT.",
    );
    expect(posteWithActivity("Soudeur", "BTPH")).toBe("Soudeur · BTP");
    expect(posteWithActivity("Soudeur", null)).toBe("Soudeur");
  });

  it("keeps the abbreviation inside the 30-character payslip cell", () => {
    const printed = bulletinFonction("Technicien Supérieur HVAC", "MAINTENANCE");
    expect(printed.endsWith(" MAINT.")).toBe(true);
    expect(printed.length).toBeLessThanOrEqual(30);
    expect(bulletinFonction("Soudeur", "BTPH")).toBe("SOUDEUR BTP");
  });
});

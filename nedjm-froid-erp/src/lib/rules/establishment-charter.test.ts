import { describe, expect, it } from "vitest";
import {
  CHARTER_IDS,
  ESTABLISHMENT_CHARTER,
  charterInstrument,
  instructionError,
  parseCharterDesk,
} from "@/lib/rules/establishment-charter";

describe("establishment charter", () => {
  it("names the instruments that govern the members", () => {
    expect(ESTABLISHMENT_CHARTER.map((item) => item.id)).toEqual([...CHARTER_IDS]);
    expect(CHARTER_IDS).not.toContain("statuts");
    expect(charterInstrument("interne").badgeFr).toContain("90-11");
    expect(charterInstrument("hygiene").badgeFr).toContain("88-07");
    expect(charterInstrument("absent").id).toBe("interne");
  });

  it("checks an instruction before it is stored", () => {
    expect(instructionError("ab", "texte assez long")).toMatch(/Intitulé/);
    expect(instructionError("Horaires de chantier", "ok")).toMatch(/Instruction/);
    expect(instructionError("Horaires de chantier", "Le pointage se fait à l'entrée du chantier.")).toBeNull();
    const desk = parseCharterDesk(
      {
        reglement: { id: "1", file_name: "ri.pdf", mime_type: "application/pdf", size_bytes: 1200, created_at: "2026-12-09" },
        convention: { id: "3", file_name: "cc.pdf", mime_type: "application/pdf", size_bytes: 800, created_at: "2026-12-09" },
        instructions: [{ id: "2", title: "Casque", body: "Port du casque sur le chantier.", created_at: "2026-12-09" }, { title: "" }],
      },
      true,
    );
    expect(desk.reglement?.file_name).toBe("ri.pdf");
    expect(desk.convention?.file_name).toBe("cc.pdf");
    expect(desk.instructions).toHaveLength(1);
    expect(parseCharterDesk(null, false)).toEqual({ canWrite: false, reglement: null, convention: null, instructions: [] });
  });
});

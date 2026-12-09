import { describe, expect, it } from "vitest";
import { compareAttendancePeople } from "@/lib/hr/attendance-order";

const order = ["Directeur", "Technicien Supérieur HVAC", "Agent frigoriste", "Factotum"];

function names(rows: { poste: string; matricule: string }[]) {
  return [...rows]
    .sort((a, b) => compareAttendancePeople(a, b, order))
    .map((row) => `${row.poste}|${row.matricule}`);
}

describe("attendance sheet order", () => {
  it("puts the higher poste first, then the older serial inside that poste", () => {
    expect(
      names([
        { poste: "Factotum", matricule: "12/26" },
        { poste: "Agent frigoriste", matricule: "03/25" },
        { poste: "Factotum", matricule: "01/24" },
        { poste: "Technicien Supérieur HVAC", matricule: "08/26" },
        { poste: "Technicien Supérieur HVAC", matricule: "02/24" },
        { poste: "Agent frigoriste", matricule: "01/24" },
      ]),
    ).toEqual([
      "Technicien Supérieur HVAC|02/24",
      "Technicien Supérieur HVAC|08/26",
      "Agent frigoriste|01/24",
      "Agent frigoriste|03/25",
      "Factotum|01/24",
      "Factotum|12/26",
    ]);
  });

  it("matches a poste title without accents or case, and leaves unknown titles last", () => {
    expect(
      names([
        { poste: "Cuisinier", matricule: "01/20" },
        { poste: "factotum", matricule: "04/24" },
        { poste: "Cuisinier", matricule: "02/22" },
      ]),
    ).toEqual(["factotum|04/24", "Cuisinier|01/20", "Cuisinier|02/22"]);
  });

  it("ranks a contract title by the closest catalog poste", () => {
    const catalog = [
      "Technicien supérieur",
      "Technicien en Froid HVAC",
      "Agent frigoriste",
      "Aide frigoriste",
    ];
    const sorted = [
      { poste: "Agent frigoriste", matricule: "012/25" },
      { poste: "Technicien HVAC", matricule: "018/25" },
      { poste: "Technicien HVAC", matricule: "013/26" },
      { poste: "Technicien Supérieur HVAC", matricule: "018/26" },
    ].sort((a, b) => compareAttendancePeople(a, b, catalog));
    expect(sorted.map((row) => row.matricule)).toEqual(["018/26", "018/25", "013/26", "012/25"]);
  });
});

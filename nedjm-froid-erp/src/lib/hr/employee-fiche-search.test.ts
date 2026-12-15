import { describe, expect, it } from "vitest";
import {
  expandFicheDirectorySuggestions,
  ficheDirectoryKeywords,
  ficheDirectorySuggestions,
  findEmployeeForFicheSearch,
  registerFicheValues,
  resolveFicheCreationSearch,
  type RegisterPeriod,
} from "@/lib/hr/employee-fiche-search";

const rows = [
  {
    id: "1",
    matricule: "05/26",
    last_name: "Benali",
    first_name: "Karim",
    last_name_ar: "بن علي",
    first_name_ar: "كريم",
    nss: "90041200123",
    nin: "109900123456789012",
  },
  {
    id: "2",
    matricule: "12/24",
    last_name: "Saidi",
    first_name: "Amine",
    nss: null,
    nin: null,
  },
  {
    id: "3",
    matricule: "01/25",
    last_name: "Benali",
    first_name: "Sara",
    nss: null,
    nin: null,
  },
];

describe("findEmployeeForFicheSearch", () => {
  it("matches matricule, NSS and NIN exactly", () => {
    expect(findEmployeeForFicheSearch(rows, "05/26")).toMatchObject({ ok: true, employee: { id: "1" } });
    expect(findEmployeeForFicheSearch(rows, "90041200123")).toMatchObject({ ok: true, employee: { id: "1" } });
    expect(findEmployeeForFicheSearch(rows, "109900123456789012")).toMatchObject({
      ok: true,
      employee: { id: "1" },
    });
  });

  it("matches first name, last name and Arabic names", () => {
    expect(findEmployeeForFicheSearch(rows, "amine")).toMatchObject({ ok: true, employee: { id: "2" } });
    expect(findEmployeeForFicheSearch(rows, "saidi amine")).toMatchObject({ ok: true, employee: { id: "2" } });
    expect(findEmployeeForFicheSearch(rows, "كريم")).toMatchObject({ ok: true, employee: { id: "1" } });
  });

  it("returns every name match so the user can choose", () => {
    const result = findEmployeeForFicheSearch(rows, "benali");
    expect(result.ok).toBe(false);
    if (!result.ok && "candidates" in result) {
      expect(result.candidates.map((row) => row.id)).toEqual(["1", "3"]);
    }
  });

  it("keeps every match, past the old five-name sample", () => {
    const many = Array.from({ length: 7 }, (_, index) => ({
      id: String(index),
      matricule: `0${index}/26`,
      last_name: "Yacine",
      first_name: `N${index}`,
    }));
    const result = findEmployeeForFicheSearch(many, "yacine");
    expect(result.ok).toBe(false);
    if (!result.ok && "candidates" in result) expect(result.candidates).toHaveLength(7);
  });

  it("returns a clear miss", () => {
    expect(findEmployeeForFicheSearch(rows, "zzz")).toMatchObject({ ok: false });
    expect(findEmployeeForFicheSearch(rows, "  ")).toMatchObject({ ok: false });
  });
});

const derrahi: RegisterPeriod[] = [
  {
    matricule: "096/08",
    last_name: "DERRAHI",
    first_name: "ABDELKADER",
    nss: "686191000146",
    hired_at: "2008-12-19",
    poste: "MANOEUVRE",
    status: "INACTIVE",
    birth_place: "CONSTANTINE",
    sex: "Masculin",
  },
  {
    matricule: "096/08",
    last_name: "DERRAHI",
    first_name: "ABDELKADER",
    nss: "686191000146",
    hired_at: "2025-06-03",
    poste: "FACTOTUM",
    status: "ACTIVE",
  },
];

describe("resolveFicheCreationSearch", () => {
  it("opens an employee even when the fiche was never saved", () => {
    const found = resolveFicheCreationSearch(
      [
        {
          id: "emp-1",
          matricule: "096/08",
          last_name: "DERRAHI",
          first_name: "ABDELKADER",
          nss: "686191000146",
        },
      ],
      derrahi,
      "DERRAHI ABDE",
    );
    expect(found).toMatchObject({ ok: true, source: "employee", employee: { id: "emp-1" } });
  });

  it("keeps the register matricule and the active period when there is no employee card", () => {
    const found = resolveFicheCreationSearch([], derrahi, "derrahi");
    expect(found).toMatchObject({
      ok: true,
      source: "register",
      person: { matricule: "096/08", poste: "FACTOTUM", hired_at: "2025-06-03" },
    });
    if (found.ok && found.source === "register") {
      expect(registerFicheValues(found.person)).toMatchObject({
        matricule: "096/08",
        last_name: "DERRAHI",
        first_name: "ABDELKADER",
        nss: "686191000146",
        hired_at: "2025-06-03",
        poste: "FACTOTUM",
        sex_code: "M",
        birth_place_fr: "CONSTANTINE",
      });
    }
  });

  it("asks for a new matricule when the name is in neither list", () => {
    expect(resolveFicheCreationSearch(rows, derrahi, "inconnu")).toEqual({ ok: true, source: "new" });
  });

  it("lists every different person when several names match", () => {
    const found = resolveFicheCreationSearch([], [
      { matricule: "01/10", last_name: "BENALI", first_name: "KARIM", status: "ACTIVE", hired_at: "2010-01-01" },
      { matricule: "02/11", last_name: "BENALI", first_name: "SARA", status: "ACTIVE", hired_at: "2011-01-01" },
    ], "benali");
    expect(found).toMatchObject({ ok: true, source: "choices" });
    if (found.ok && found.source === "choices") {
      expect(found.choices.map((choice) => (choice.source === "register" ? choice.person.matricule : ""))).toEqual([
        "01/10",
        "02/11",
      ]);
    }
  });
});

describe("ficheDirectorySuggestions", () => {
  const employees = [
    { keywords: ficheDirectoryKeywords({ matricule: "096/08", last_name: "DERRAHI", first_name: "ABDELKADER", nss: "686191000146" }) },
    { keywords: ficheDirectoryKeywords({ matricule: "022/13", last_name: "BARKAT", first_name: "YACINE" }) },
  ];
  const register = [
    { keywords: ficheDirectoryKeywords({ matricule: "014/90", last_name: "DERRAHI", first_name: "MOHAMED" }) },
  ];

  it("stays closed until the first character", () => {
    expect(ficheDirectorySuggestions(employees, register, "  ")).toEqual([]);
  });

  it("lists every card that contains what was typed, and skips the register when a card matches", () => {
    expect(ficheDirectorySuggestions(employees, register, "derrahi")).toEqual([employees[0]]);
    expect(ficheDirectorySuggestions(employees, register, "yac")).toEqual([employees[1]]);
  });

  it("uses the register only when no card matches", () => {
    expect(ficheDirectorySuggestions([employees[1]], register, "derrahi")).toEqual(register);
  });
});

describe("expandFicheDirectorySuggestions", () => {
  const employees = [
    {
      key: "employee:1",
      label: "096/08 · DERRAHI ABDELKADER",
      keywords: ficheDirectoryKeywords({
        matricule: "096/08",
        last_name: "DERRAHI",
        first_name: "ABDELKADER",
      }),
      source: "employee" as const,
      id: "emp-1",
    },
  ];
  const register = [
    {
      key: "register:014/90",
      label: "014/90 · DERRAHI MOHAMED",
      keywords: ficheDirectoryKeywords({
        matricule: "014/90",
        last_name: "DERRAHI",
        first_name: "MOHAMED",
      }),
      source: "register" as const,
      values: { matricule: "014/90" },
      known: {
        matricule: "014/90",
        last_name: "DERRAHI",
        first_name: "MOHAMED",
        nss: null,
        birth_date: null,
        hired_at: null,
      },
    },
  ];

  it("propose d'ouvrir la carte ou d'en créer une nouvelle avec le même matricule", () => {
    const rows = expandFicheDirectorySuggestions(employees, register, "derrahi");
    expect(rows.map((row) => row.source)).toEqual(["employee", "new_entry"]);
    expect(rows[0]).toMatchObject({ source: "employee", id: "emp-1" });
    expect(rows[1]).toMatchObject({ source: "new_entry", id: "emp-1" });
  });

  it("propose une nouvelle carte avec un nouveau matricule si personne n'est trouvé", () => {
    const rows = expandFicheDirectorySuggestions(employees, register, "inconnu");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "new_person", query: "inconnu" });
  });

  it("garde le registre quand aucune carte employé ne correspond", () => {
    const rows = expandFicheDirectorySuggestions([], register, "derrahi");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "register", key: "register:014/90" });
  });
});

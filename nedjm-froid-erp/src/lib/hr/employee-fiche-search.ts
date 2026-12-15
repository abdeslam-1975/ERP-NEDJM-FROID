/** Employee fields used to open a fiche from the search bar. */
export type FicheSearchable = {
  id: string;
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar?: string | null;
  first_name_ar?: string | null;
  nss?: string | null;
  nin?: string | null;
};

export type FicheSearchResult =
  | { ok: true; employee: FicheSearchable }
  | { ok: false; candidates: FicheSearchable[] }
  | { ok: false; error: string };

function norm(value: string | null | undefined) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

function nameMatches(row: FicheSearchable, needle: string) {
  const last = norm(row.last_name);
  const first = norm(row.first_name);
  const lastAr = norm(row.last_name_ar);
  const firstAr = norm(row.first_name_ar);
  return (
    last.includes(needle) ||
    first.includes(needle) ||
    (lastAr !== "" && lastAr.includes(needle)) ||
    (firstAr !== "" && firstAr.includes(needle)) ||
    `${last} ${first}`.includes(needle) ||
    `${first} ${last}`.includes(needle) ||
    (lastAr !== "" && firstAr !== "" && `${lastAr} ${firstAr}`.includes(needle)) ||
    (lastAr !== "" && firstAr !== "" && `${firstAr} ${lastAr}`.includes(needle))
  );
}

/** Looks up employees by matricule, NSS, NIN (exact) or by name (contains). Several name matches come back as a full list. */
export function findEmployeeForFicheSearch(
  rows: readonly FicheSearchable[],
  query: string,
): FicheSearchResult {
  const needle = norm(query);
  if (!needle) {
    return { ok: false, error: "Saisissez un critère de recherche. · أدخل معيار البحث." };
  }

  const byId = rows.find(
    (row) =>
      norm(row.matricule) === needle ||
      (row.nss != null && row.nss !== "" && norm(row.nss) === needle) ||
      (row.nin != null && row.nin !== "" && norm(row.nin) === needle),
  );
  if (byId) return { ok: true, employee: byId };

  const byName = rows.filter((row) => nameMatches(row, needle)).sort(compareFicheNames);
  if (byName.length === 1) return { ok: true, employee: byName[0] };
  if (byName.length > 1) return { ok: false, candidates: byName };

  return { ok: false, error: "Aucun employé pour cette recherche. · لا يوجد عامل بهذا البحث." };
}

/** One hiring period from the worker register. Several periods can share a matricule. */
export type RegisterPeriod = {
  matricule: string;
  last_name: string;
  first_name: string;
  nss?: string | null;
  birth_date?: string | null;
  birth_place?: string | null;
  sex?: string | null;
  poste?: string | null;
  hired_at?: string | null;
  status?: string | null;
};

export type FicheCreationChoice =
  | { source: "employee"; employee: FicheSearchable }
  | { source: "register"; person: RegisterPeriod };

export type FicheCreationSearch =
  | { ok: true; source: "employee"; employee: FicheSearchable }
  | { ok: true; source: "register"; person: RegisterPeriod }
  | { ok: true; source: "choices"; choices: FicheCreationChoice[] }
  | { ok: true; source: "new" }
  | { ok: false; error: string };

function compareFicheNames(
  a: { matricule: string; last_name: string; first_name: string },
  b: { matricule: string; last_name: string; first_name: string },
) {
  return (
    norm(a.last_name).localeCompare(norm(b.last_name), "fr") ||
    norm(a.first_name).localeCompare(norm(b.first_name), "fr") ||
    norm(a.matricule).localeCompare(norm(b.matricule), "fr")
  );
}

/** Text the live search matches: matricule, both name orders, Arabic names, NSS and NIN. */
export function ficheDirectoryKeywords(person: {
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar?: string | null;
  first_name_ar?: string | null;
  nss?: string | null;
  nin?: string | null;
}): string {
  const last = person.last_name.trim();
  const first = person.first_name.trim();
  const lastAr = (person.last_name_ar ?? "").trim();
  const firstAr = (person.first_name_ar ?? "").trim();
  return [
    person.matricule,
    last,
    first,
    `${last} ${first}`,
    `${first} ${last}`,
    lastAr,
    firstAr,
    lastAr && firstAr ? `${lastAr} ${firstAr}` : "",
    lastAr && firstAr ? `${firstAr} ${lastAr}` : "",
    person.nss ?? "",
    person.nin ?? "",
  ]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
}

/**
 * Matches while the user types. Employee cards win; the register is used only when no card matches.
 * An empty query returns nothing, so the list stays closed until the first character.
 */
export function ficheDirectorySuggestions<T extends { keywords: string }>(
  employees: readonly T[],
  register: readonly T[],
  query: string,
): T[] {
  const needle = norm(query);
  if (!needle) return [];
  const hit = (row: T) => norm(row.keywords).includes(needle);
  const people = employees.filter(hit);
  return people.length ? people : register.filter(hit);
}

/** One live-search row: open a card, start a new card for that worker, use the register, or create a new worker. */
export type FicheSearchSuggestion =
  | { key: string; label: string; keywords: string; source: "employee"; id: string }
  | { key: string; label: string; keywords: string; source: "new_entry"; id: string }
  | {
      key: string;
      label: string;
      keywords: string;
      source: "register";
      values: Record<string, string>;
      known: unknown;
    }
  | { key: string; label: string; keywords: string; source: "new_person"; query: string };

/** While typing: open the existing card, start a new card with the same serial, or create a new worker. */
export function expandFicheDirectorySuggestions(
  employees: readonly FicheSearchSuggestion[],
  register: readonly FicheSearchSuggestion[],
  query: string,
): FicheSearchSuggestion[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const matches = ficheDirectorySuggestions(employees, register, trimmed);
  if (!matches.length) {
    return [
      {
        key: `new_person:${norm(trimmed)}`,
        label: `${trimmed} · nouveau N° de série · رقم تسلسلي جديد`,
        keywords: trimmed,
        source: "new_person",
        query: trimmed,
      },
    ];
  }
  const expanded: FicheSearchSuggestion[] = [];
  for (const match of matches) {
    if (match.source === "employee") {
      expanded.push({ ...match, key: `open:${match.id}` });
      expanded.push({
        key: `new_entry:${match.id}`,
        label: match.label,
        keywords: match.keywords,
        source: "new_entry",
        id: match.id,
      });
      continue;
    }
    expanded.push(match);
  }
  return expanded;
}

/** Label of one row in the search dropdown: matricule, Latin name, Arabic name. */
export function ficheChoiceLabel(person: {
  matricule: string;
  last_name: string;
  first_name: string;
  last_name_ar?: string | null;
  first_name_ar?: string | null;
}) {
  const latin = `${person.last_name} ${person.first_name}`.trim();
  const arabic = `${person.last_name_ar ?? ""} ${person.first_name_ar ?? ""}`.trim();
  return [person.matricule.trim(), latin, arabic].filter(Boolean).join(" · ");
}

function sexCode(value: string | null | undefined): string {
  const text = norm(value).replace(/\s+/g, "");
  if (text === "m" || text === "h" || text.startsWith("masc")) return "M";
  if (text === "f" || text.startsWith("fem")) return "F";
  return "";
}

function withBlanksFilled(preferred: RegisterPeriod, other: RegisterPeriod): RegisterPeriod {
  return {
    ...preferred,
    last_name: preferred.last_name || other.last_name,
    first_name: preferred.first_name || other.first_name,
    nss: preferred.nss || other.nss,
    birth_date: preferred.birth_date || other.birth_date,
    birth_place: preferred.birth_place || other.birth_place,
    sex: preferred.sex || other.sex,
    poste: preferred.poste || other.poste,
    hired_at: preferred.hired_at || other.hired_at,
  };
}

/** One person per matricule. The active period wins, otherwise the latest hire. */
export function collapseRegisterPeriods(rows: readonly RegisterPeriod[]): RegisterPeriod[] {
  const byMatricule = new Map<string, RegisterPeriod>();
  for (const row of rows) {
    const key = norm(row.matricule);
    if (!key) continue;
    const previous = byMatricule.get(key);
    if (!previous) {
      byMatricule.set(key, row);
      continue;
    }
    const previousActive = previous.status === "ACTIVE";
    const rowActive = row.status === "ACTIVE";
    const rowWins = rowActive !== previousActive ? rowActive : (row.hired_at ?? "") >= (previous.hired_at ?? "");
    byMatricule.set(key, rowWins ? withBlanksFilled(row, previous) : withBlanksFilled(previous, row));
  }
  return [...byMatricule.values()];
}

/** Fields copied from the register onto a new fiche. The matricule stays the one already stored. */
export function registerFicheValues(person: RegisterPeriod): Record<string, string> {
  const values: Record<string, string> = {
    matricule: person.matricule.trim(),
    last_name: person.last_name.trim(),
    first_name: person.first_name.trim(),
  };
  const nss = (person.nss ?? "").trim();
  const birth = (person.birth_date ?? "").slice(0, 10);
  const hired = (person.hired_at ?? "").slice(0, 10);
  const place = (person.birth_place ?? "").trim();
  const poste = (person.poste ?? "").trim();
  const sex = sexCode(person.sex);
  if (nss) values.nss = nss;
  if (/^\d{4}-\d{2}-\d{2}$/.test(birth)) values.birth_date = birth;
  if (/^\d{4}-\d{2}-\d{2}$/.test(hired)) values.hired_at = hired;
  if (place) values.birth_place_fr = place;
  if (poste) values.poste = poste;
  if (sex) values.sex_code = sex;
  return values;
}

export function ficheSearchNotice(source: "register" | "new" | "new_entry", matricule: string): string {
  if (source === "new") {
    return `Introuvable dans la base. Nouveau matricule : ${matricule}. · غير موجود في القاعدة. الرقم الجديد: ${matricule}`;
  }
  if (source === "new_entry") {
    return `Nouvelle carte. Matricule conservé : ${matricule}. · بطاقة جديدة. الرقم التسلسلي محفوظ: ${matricule}`;
  }
  return `Présent dans la base. Matricule conservé : ${matricule}. · موجود في القاعدة. الرقم محفوظ: ${matricule}`;
}

/**
 * Search for a new fiche: every employee, then the worker register.
 * No match means a new matricule, not an error.
 */
export function resolveFicheCreationSearch(
  employees: readonly FicheSearchable[],
  registerRows: readonly RegisterPeriod[],
  query: string,
): FicheCreationSearch {
  const people = findEmployeeForFicheSearch(employees, query);
  if (people.ok) return { ok: true, source: "employee", employee: people.employee };
  if ("candidates" in people) {
    return {
      ok: true,
      source: "choices",
      choices: people.candidates.map((employee) => ({ source: "employee" as const, employee })),
    };
  }
  if (!people.error.startsWith("Aucun employé")) return people;

  const periods = collapseRegisterPeriods(registerRows);
  const fromRegister = findEmployeeForFicheSearch(
    periods.map((person) => ({
      id: person.matricule,
      matricule: person.matricule,
      last_name: person.last_name,
      first_name: person.first_name,
      nss: person.nss,
    })),
    query,
  );
  if (fromRegister.ok) {
    const person = periods.find((row) => row.matricule === fromRegister.employee.matricule);
    if (person) return { ok: true, source: "register", person };
  }
  if (!fromRegister.ok && "candidates" in fromRegister) {
    const choices = fromRegister.candidates.flatMap((candidate) => {
      const person = periods.find((row) => row.matricule === candidate.matricule);
      return person ? [{ source: "register" as const, person }] : [];
    });
    if (choices.length > 1) return { ok: true, source: "choices", choices };
    if (choices.length === 1) return { ok: true, source: "register", person: choices[0].person };
  }
  if (!fromRegister.ok && "error" in fromRegister && !fromRegister.error.startsWith("Aucun employé")) {
    return fromRegister;
  }
  return { ok: true, source: "new" };
}

import { compareMatriculeOldestFirst } from "@/lib/hr/employee-order";

export type AttendancePoste = { id: string; label: string };

/** Active job titles, first occurrence of each label, in the saved rank order. */
export function attendancePostes(
  items: readonly { id: string; kind: string; is_active: boolean; label_fr: string }[],
): AttendancePoste[] {
  const seen = new Set<string>();
  const titles: AttendancePoste[] = [];
  for (const item of items) {
    const label = item.label_fr.trim();
    if (item.kind !== "job_title" || !item.is_active || !label) continue;
    const key = posteKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    titles.push({ id: item.id, label });
  }
  return titles;
}

export type AttendancePersonOrder = {
  poste: string;
  matricule: string;
};

const POSTE_STOP_WORDS = new Set(["en", "de", "du", "des", "et", "la", "le", "les", "au", "aux"]);

function posteWords(value: string) {
  return posteKey(value)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 1 && !POSTE_STOP_WORDS.has(word));
}

/** Exact title first. Otherwise the catalog title that shares the most of its own words. */
export function posteRankIndex(poste: string, posteOrder: readonly string[]): number | undefined {
  const key = posteKey(poste);
  if (!key) return undefined;
  const exact = posteOrder.findIndex((label) => posteKey(label) === key);
  if (exact >= 0) return exact;
  const mine = new Set(posteWords(poste));
  if (!mine.size) return undefined;
  let best: { index: number; score: number; shared: number } | null = null;
  for (let index = 0; index < posteOrder.length; index += 1) {
    const label = posteOrder[index] ?? "";
    const theirs = posteWords(label);
    if (!theirs.length) continue;
    const shared = theirs.filter((word) => mine.has(word)).length;
    if (!shared) continue;
    const score = shared / theirs.length;
    if (score < 0.5) continue;
    if (
      !best ||
      score > best.score ||
      (score === best.score && shared > best.shared) ||
      (score === best.score && shared === best.shared && index < best.index)
    ) {
      best = { index, score, shared };
    }
  }
  return best?.index;
}

/** Fold a job title so "Technicien" and "technicien " share one rank. */
export function posteKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLocaleLowerCase("fr");
}

/**
 * Highest poste first, using the order the super admin saved (index 0 is the top).
 * Unknown postes follow, grouped by name. Inside one poste, the older matricule is first.
 */
export function compareAttendancePeople(
  a: AttendancePersonOrder,
  b: AttendancePersonOrder,
  posteOrder: readonly string[],
): number {
  const ra = posteRankIndex(a.poste, posteOrder);
  const rb = posteRankIndex(b.poste, posteOrder);
  const aKnown = ra !== undefined;
  const bKnown = rb !== undefined;
  if (aKnown && bKnown && ra !== rb) return ra - rb;
  if (aKnown !== bKnown) return aKnown ? -1 : 1;
  if (!aKnown) {
    const byPoste = a.poste.localeCompare(b.poste, "fr", { sensitivity: "base" });
    if (byPoste) return byPoste;
  }
  return compareMatriculeOldestFirst(a, b);
}

/** Workshop classification read from a client contract, then confirmed by the user. */

export type ActivityRegime = "BTPH" | "MAINTENANCE";
export type ActivityDecision = "PENDING" | "VALIDATED" | "REJECTED";

export const ACTIVITY_ABBREV: Record<ActivityRegime, string> = {
  MAINTENANCE: "MAINT.",
  BTPH: "BTP",
};

/** Printed fonction cell on the official payslip. */
export const BULLETIN_FONCTION_MAX = 30;

const MAINTENANCE_RE = /maintenance|maint\.|صيانة|613117|613128|613133|hors\s*btp/i;
const BTP_RE = /btph|\bbtp\b|travaux|bâtiment|batiment|أشغال|اشغال|cacobatph|gros[\s-]?oeuvre/i;

export type ActivitySuggestion = {
  regime: ActivityRegime | null;
  maintenanceHits: string[];
  btpHits: string[];
};

function hit(text: string, pattern: RegExp) {
  pattern.lastIndex = 0;
  return pattern.test(text);
}

/** Reads labor lines, the contract number and the client name. Spares are ignored. */
export function suggestActivityRegime(input: {
  laborDesignations: string[];
  contractNumber?: string | null;
  clientName?: string | null;
}): ActivitySuggestion {
  const texts = [...input.laborDesignations, input.contractNumber ?? "", input.clientName ?? ""];
  const maintenanceHits: string[] = [];
  const btpHits: string[] = [];
  for (const raw of texts) {
    const text = raw.trim();
    if (!text) continue;
    if (hit(text, MAINTENANCE_RE)) maintenanceHits.push(text);
    if (hit(text, BTP_RE)) btpHits.push(text);
  }
  if (maintenanceHits.length > btpHits.length) {
    return { regime: "MAINTENANCE", maintenanceHits, btpHits };
  }
  if (btpHits.length > maintenanceHits.length) {
    return { regime: "BTPH", maintenanceHits, btpHits };
  }
  return { regime: null, maintenanceHits, btpHits };
}

export function isActivityRegime(value: unknown): value is ActivityRegime {
  return value === "BTPH" || value === "MAINTENANCE";
}

export function activityDecisionOf(value: unknown): ActivityDecision {
  return value === "VALIDATED" || value === "REJECTED" ? value : "PENDING";
}

/** Profession stays as written. The abbreviation is only a label beside it. */
export function posteWithActivity(poste: string | null | undefined, regime: ActivityRegime | null | undefined) {
  const name = (poste ?? "").trim();
  const abbrev = regime ? ACTIVITY_ABBREV[regime] : "";
  if (!name) return abbrev;
  if (!abbrev) return name;
  return `${name} · ${abbrev}`;
}

/** Uppercase fonction for the payslip, abbreviation kept inside 30 characters. */
export function bulletinFonction(poste: string | null | undefined, regime: ActivityRegime | null | undefined) {
  const name = (poste ?? "").trim().toUpperCase();
  const abbrev = regime ? ACTIVITY_ABBREV[regime] : "";
  if (!abbrev) return name.slice(0, BULLETIN_FONCTION_MAX);
  const suffix = ` ${abbrev}`;
  if (name.length + suffix.length <= BULLETIN_FONCTION_MAX) return `${name}${suffix}`;
  const room = Math.max(0, BULLETIN_FONCTION_MAX - suffix.length);
  return `${name.slice(0, room).trimEnd()}${suffix}`;
}

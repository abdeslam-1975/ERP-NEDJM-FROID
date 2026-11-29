import { parseDocField } from "@/lib/banque/ledger";

export type BanqueDocsInput = {
  mode_label: string;
  mode_url: string | null | undefined;
  bc_label: string;
  bc_url: string | null | undefined;
  fac_label: string;
  fac_url: string | null | undefined;
  line_kind?: string;
};

function hasUrl(url: string | null | undefined): boolean {
  return Boolean(String(url ?? "").trim());
}

export function missingModeParts(
  modeLabel: string,
  modeUrl: string | null | undefined,
): string[] {
  const p = parseDocField(modeLabel, "MODE");
  const parts: string[] = [];
  if (!p.mode) parts.push("type");
  if (!p.num) parts.push("N°");
  if (!hasUrl(modeUrl)) parts.push("pièce jointe");
  return parts;
}

export function missingBcParts(bcLabel: string, bcUrl: string | null | undefined): string[] {
  const p = parseDocField(bcLabel, "BC");
  const parts: string[] = [];
  if (!p.num) parts.push("N°");
  if (!p.date) parts.push("date");
  if (!hasUrl(bcUrl)) parts.push("pièce jointe");
  return parts;
}

export function missingFacParts(facLabel: string, facUrl: string | null | undefined): string[] {
  const p = parseDocField(facLabel, "FAC");
  const parts: string[] = [];
  if (!p.num) parts.push("N°");
  if (!p.date) parts.push("date");
  if (!hasUrl(facUrl)) parts.push("pièce jointe");
  return parts;
}

export function isModeDocComplete(
  modeLabel: string,
  modeUrl: string | null | undefined,
): boolean {
  return missingModeParts(modeLabel, modeUrl).length === 0;
}

export function isBcDocComplete(bcLabel: string, bcUrl: string | null | undefined): boolean {
  return missingBcParts(bcLabel, bcUrl).length === 0;
}

export function isFacDocComplete(facLabel: string, facUrl: string | null | undefined): boolean {
  return missingFacParts(facLabel, facUrl).length === 0;
}

function joinParts(parts: string[]): string {
  return parts.join(", ");
}

/** Non-admin MANUAL/CAUTION ops require Mode complet + (BC complet OU FAC complet). */
export function banqueDocsRequirementError(
  input: BanqueDocsInput,
  isActionAdmin: boolean,
): string | null {
  if (isActionAdmin) return null;
  const kind = String(input.line_kind ?? "MANUAL").toUpperCase();
  if (kind === "VIREMENT" || kind === "IMPORT") return null;

  const messages: string[] = [];

  const modeMissing = missingModeParts(input.mode_label, input.mode_url);
  if (modeMissing.length) {
    messages.push(`Mode de paiement manquant : ${joinParts(modeMissing)}.`);
  }

  const bcOk = isBcDocComplete(input.bc_label, input.bc_url);
  const facOk = isFacDocComplete(input.fac_label, input.fac_url);
  if (!bcOk && !facOk) {
    const bcMissing = missingBcParts(input.bc_label, input.bc_url);
    const facMissing = missingFacParts(input.fac_label, input.fac_url);
    messages.push(
      `Facture ou Bon de Commande requis (l'un des deux). BC manquant : ${joinParts(bcMissing)}. FAC manquant : ${joinParts(facMissing)}.`,
    );
  }

  if (!messages.length) return null;
  return messages.join(" ");
}

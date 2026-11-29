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

export function isModeDocComplete(
  modeLabel: string,
  modeUrl: string | null | undefined,
): boolean {
  const p = parseDocField(modeLabel, "MODE");
  return Boolean(p.mode && p.num && String(modeUrl ?? "").trim());
}

export function isBcDocComplete(bcLabel: string, bcUrl: string | null | undefined): boolean {
  const p = parseDocField(bcLabel, "BC");
  return Boolean(p.num && p.date && String(bcUrl ?? "").trim());
}

export function isFacDocComplete(facLabel: string, facUrl: string | null | undefined): boolean {
  const p = parseDocField(facLabel, "FAC");
  return Boolean(p.num && p.date && String(facUrl ?? "").trim());
}

/** Non-admin MANUAL/CAUTION ops require Mode complet + (BC complet OU FAC complet). */
export function banqueDocsRequirementError(
  input: BanqueDocsInput,
  isActionAdmin: boolean,
): string | null {
  if (isActionAdmin) return null;
  const kind = String(input.line_kind ?? "MANUAL").toUpperCase();
  if (kind === "VIREMENT" || kind === "IMPORT") return null;

  if (!isModeDocComplete(input.mode_label, input.mode_url)) {
    return "Mode de paiement incomplet (type, N° et pièce jointe obligatoires).";
  }
  const bcOk = isBcDocComplete(input.bc_label, input.bc_url);
  const facOk = isFacDocComplete(input.fac_label, input.fac_url);
  if (!bcOk && !facOk) {
    return "Joignez une Facture complète OU un Bon de Commande complet (N°, date et pièce).";
  }
  return null;
}

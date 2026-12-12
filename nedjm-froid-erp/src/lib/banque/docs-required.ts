export type BanqueDocsInput = {
  mode_label: string;
  mode_url: string | null | undefined;
  bc_label: string;
  bc_url: string | null | undefined;
  fac_label: string;
  fac_url: string | null | undefined;
  line_kind?: string;
  affectation?: string | null;
  libelle?: string | null;
};

function foldBanqueText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** Opération de frais bancaires : l'affectation ou le libellé contient « frais bancaire(s) ». */
export function isBanqueFraisBancaireOperation(input: {
  affectation?: string | null;
  libelle?: string | null;
}): boolean {
  const text = `${foldBanqueText(input.affectation)} ${foldBanqueText(input.libelle)}`;
  return text.includes("frais bancaire");
}

function hasUrl(url: string | null | undefined): boolean {
  return Boolean(String(url ?? "").trim());
}

export function isModeDocComplete(
  _modeLabel: string,
  modeUrl: string | null | undefined,
): boolean {
  return hasUrl(modeUrl);
}

export function isBcDocComplete(_bcLabel: string, bcUrl: string | null | undefined): boolean {
  return hasUrl(bcUrl);
}

export function isFacDocComplete(_facLabel: string, facUrl: string | null | undefined): boolean {
  return hasUrl(facUrl);
}

/**
 * Non-admin MANUAL/CAUTION: at least one pièce jointe among Mode / BC / FAC.
 * Real ledger ops often have only one image (Mode alone, or BC alone, or FAC alone).
 */
export function banqueDocsRequirementError(
  input: BanqueDocsInput,
  isActionAdmin: boolean,
): string | null {
  if (isActionAdmin) return null;
  const kind = String(input.line_kind ?? "MANUAL").toUpperCase();
  if (kind === "VIREMENT" || kind === "IMPORT") return null;
  if (isBanqueFraisBancaireOperation(input)) return null;

  const hasAny =
    isModeDocComplete(input.mode_label, input.mode_url) ||
    isBcDocComplete(input.bc_label, input.bc_url) ||
    isFacDocComplete(input.fac_label, input.fac_url);

  if (hasAny) return null;

  return "Pièce jointe manquante : joignez au moins une image/PDF (Mode, Bon de Commande ou Facture).";
}

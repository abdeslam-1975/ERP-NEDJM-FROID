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
  debit?: number | string | null;
  credit?: number | string | null;
  frais?: number | string | null;
};

function foldBanqueText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function banqueAmount(value: number | string | null | undefined): number {
  if (value == null || value === "") return 0;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isBanqueFeeLabel(text: string): boolean {
  if (text.includes("frais bancaire")) return true;
  if (text.includes("commission")) return true;
  if (text.includes("abonnement ebanking") || text.includes("abonnement e banking")) return true;
  if (text.includes("demande rlv") || text.includes("releve") || text.includes("relvee")) return true;
  return false;
}

/**
 * Opération de frais bancaires : libellé de frais, ou montant saisi uniquement
 * dans Frais Bancaires (sans débit ni crédit). Les cautions restent soumises aux pièces.
 */
export function isBanqueFraisBancaireOperation(input: {
  affectation?: string | null;
  libelle?: string | null;
  debit?: number | string | null;
  credit?: number | string | null;
  frais?: number | string | null;
  line_kind?: string | null;
}): boolean {
  const kind = String(input.line_kind ?? "MANUAL").toUpperCase();
  if (kind === "CAUTION") return false;
  const text = `${foldBanqueText(input.affectation)} ${foldBanqueText(input.libelle)}`;
  if (isBanqueFeeLabel(text)) return true;
  return (
    banqueAmount(input.debit) === 0 &&
    banqueAmount(input.credit) === 0 &&
    banqueAmount(input.frais) > 0
  );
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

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

/** Completeness = at least a pièce jointe (image/PDF). Labels are optional. */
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
 * Non-admin MANUAL/CAUTION: Mode image + (BC image OU FAC image).
 * Some archive ops only have a file without N°/date — image alone is enough.
 */
export function banqueDocsRequirementError(
  input: BanqueDocsInput,
  isActionAdmin: boolean,
): string | null {
  if (isActionAdmin) return null;
  const kind = String(input.line_kind ?? "MANUAL").toUpperCase();
  if (kind === "VIREMENT" || kind === "IMPORT") return null;

  const messages: string[] = [];

  if (!isModeDocComplete(input.mode_label, input.mode_url)) {
    messages.push("Mode de paiement manquant : pièce jointe (image/PDF) obligatoire.");
  }

  const bcOk = isBcDocComplete(input.bc_label, input.bc_url);
  const facOk = isFacDocComplete(input.fac_label, input.fac_url);
  if (!bcOk && !facOk) {
    messages.push(
      "Facture ou Bon de Commande : joignez au moins une pièce (image/PDF) pour l'un des deux.",
    );
  }

  if (!messages.length) return null;
  return messages.join(" ");
}

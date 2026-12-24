export type CaisseValidationState = "pending_gerant" | "pending_admin" | "validated" | "off";

export function caisseValidationState(input: {
  validationReady?: boolean;
  gerantValidatedAt?: string | null;
  adminValidatedAt?: string | null;
}): CaisseValidationState {
  if (!input.validationReady) return "off";
  if (!input.gerantValidatedAt) return "pending_gerant";
  if (!input.adminValidatedAt) return "pending_admin";
  return "validated";
}

export function caisseValidationLabel(state: CaisseValidationState): string {
  if (state === "pending_gerant") return "Attente gérant";
  if (state === "pending_admin") return "Attente super-admin";
  if (state === "validated") return "Validée";
  return "—";
}

/** Après validation gérant : seuls le super-admin peut encore modifier / supprimer. */
export function caisseOperationLocked(input: {
  validationReady?: boolean;
  gerantValidatedAt?: string | null;
  isSuperAdmin?: boolean;
}): boolean {
  return !!input.validationReady && !!input.gerantValidatedAt && !input.isSuperAdmin;
}

export type CaisseValidationState = "pending_gerant" | "pending_admin" | "validated" | "off";

export function caisseValidationState(input: {
  validationReady?: boolean;
  gerantValidatedAt?: string | null;
  adminValidatedAt?: string | null;
  gerantValidatedBy?: string | null;
  adminValidatedBy?: string | null;
}): CaisseValidationState {
  if (!input.validationReady) return "off";
  // Un horodatage sans signataire vient du remplissage automatique, pas d’une validation.
  if (!input.gerantValidatedAt || !input.gerantValidatedBy) return "pending_gerant";
  if (!input.adminValidatedAt || !input.adminValidatedBy) return "pending_admin";
  return "validated";
}

export function caisseValidationLabel(
  state: CaisseValidationState,
  names?: { gerant?: string | null; admin?: string | null },
): string {
  if (state === "pending_gerant") return "Attente gérant";
  if (state === "pending_admin") {
    return names?.gerant ? `Gérant : ${names.gerant}` : "Attente super-admin";
  }
  if (state === "validated") {
    const gerant = names?.gerant ? `Gérant ${names.gerant}` : "Gérant";
    const admin = names?.admin ? `Admin ${names.admin}` : "Admin";
    return `${gerant} · ${admin}`;
  }
  return "—";
}

/** Après validation gérant réelle : seuls le super-admin peut encore modifier / supprimer. */
export function caisseOperationLocked(input: {
  validationReady?: boolean;
  gerantValidatedAt?: string | null;
  gerantValidatedBy?: string | null;
  isSuperAdmin?: boolean;
}): boolean {
  return !!input.validationReady && !!input.gerantValidatedAt && !!input.gerantValidatedBy && !input.isSuperAdmin;
}

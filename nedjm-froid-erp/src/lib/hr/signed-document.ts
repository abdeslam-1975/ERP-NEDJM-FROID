const PREFIX = "SIG_";

export const SIGNED_PDF_MAX_BYTES = 14 * 1024 * 1024;

/** One signed scan per document. The file row is keyed by this type (36 characters). */
export function signedDocumentType(correspondenceId: string) {
  return `${PREFIX}${correspondenceId.replace(/-/g, "").toLowerCase()}`;
}

export function correspondenceIdOfSignedType(docType: string) {
  const hex = docType.slice(PREFIX.length);
  if (!/^[0-9a-f]{32}$/.test(hex)) return null;
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

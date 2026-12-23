export type FinanceCourrierSource = "BANQUE" | "VENTES";
export type FinanceCourrierDirection = "OUT" | "IN";

export type FinanceCourrierFilter = {
  direction?: FinanceCourrierDirection | "";
  source?: FinanceCourrierSource | "";
  dateFrom?: string;
  dateTo?: string;
  affectation?: string;
  clientId?: string;
  refNo?: string;
  subject?: string;
  tag?: string;
};

export type FinanceCourrierSearchRow = {
  direction: string;
  source: string;
  doc_date: string;
  affectation: string;
  client_id: string | null;
  ref_no: string | null;
  subject: string;
  tag: string;
};

export function parseFinanceCourrierSource(value: unknown): FinanceCourrierSource {
  return value === "VENTES" ? "VENTES" : "BANQUE";
}

export function financeCourrierStatusLabel(status: string, direction: string, hasScan: boolean): string {
  if (status === "DRAFT") return "Brouillon";
  if (status === "ARCHIVED") return "Archivé";
  if (status === "RECEIVED") return "Reçu";
  if (status === "SENT" && direction === "OUT" && !hasScan) return "À signer";
  if (status === "SENT") return "Envoyé";
  return status;
}

function fold(value: string): string {
  return value.trim().toLocaleLowerCase("fr");
}

export function matchesFinanceCourrier(
  row: FinanceCourrierSearchRow,
  filter: FinanceCourrierFilter,
): boolean {
  if (filter.direction && row.direction !== filter.direction) return false;
  if (filter.source && row.source !== filter.source) return false;
  if (filter.dateFrom && row.doc_date < filter.dateFrom) return false;
  if (filter.dateTo && row.doc_date > filter.dateTo) return false;
  if (filter.affectation && !fold(row.affectation).includes(fold(filter.affectation))) return false;
  if (filter.clientId && row.client_id !== filter.clientId) return false;
  if (filter.refNo && !fold(row.ref_no ?? "").includes(fold(filter.refNo))) return false;
  if (filter.subject && !fold(row.subject).includes(fold(filter.subject))) return false;
  if (filter.tag && row.tag !== filter.tag) return false;
  return true;
}

export function financeCourrierSaveError(input: {
  direction: FinanceCourrierDirection;
  source: FinanceCourrierSource;
  finalize: boolean;
  accountId: string | null;
  clientId: string | null;
  subject: string;
  body: string;
  place: string;
  recipientTitle: string;
  recipientOrg: string;
  recipientCity: string;
  accountRef: string;
  scanUrl: string | null;
}): string | null {
  if (!input.subject.trim()) return "Objet obligatoire.";
  if (!input.finalize) return null;
  if (input.source === "BANQUE" && !input.accountId) {
    return "Banque obligatoire.";
  }
  if (input.source === "VENTES" && !input.clientId) return "Client obligatoire.";
  if (input.direction === "IN" && !input.scanUrl) return "Scan obligatoire pour le courrier entrant.";
  if (input.direction === "OUT") {
    if (!input.place.trim()) return "Lieu obligatoire.";
    if (!input.recipientTitle.trim() || !input.recipientOrg.trim() || !input.recipientCity.trim()) {
      return "Destinataire obligatoire.";
    }
    if (input.source === "BANQUE" && !input.accountRef.trim()) return "Référence de compte obligatoire.";
    if (!input.body.trim()) return "Texte obligatoire.";
  }
  return null;
}

export function financeCourrierLocked(status: string): boolean {
  return status === "ARCHIVED";
}

export function financeCourrierCanArchive(row: {
  direction: string;
  status: string;
  ref_no: string | null;
  scan_url: string | null;
}): boolean {
  if (financeCourrierLocked(row.status) || !row.ref_no || !row.scan_url) return false;
  return row.direction === "OUT" || row.direction === "IN";
}

export function financeCourrierCanDelete(
  row: { source: string; status: string },
  rights: { canDeleteBanque: boolean; canDeleteVentes: boolean },
): boolean {
  if (financeCourrierLocked(row.status)) return false;
  return row.source === "VENTES" ? rights.canDeleteVentes : rights.canDeleteBanque;
}

export function isFinanceCourrierScanFile(name: string, mime: string): boolean {
  const type = mime.trim().toLowerCase();
  if (type === "application/pdf" || type.startsWith("image/")) return true;
  return /\.(pdf|png|jpe?g|webp|gif|bmp|tiff?)$/i.test(name.trim());
}

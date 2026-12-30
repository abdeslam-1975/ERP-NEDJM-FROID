/** Archive Ventes — équivalent DlgArchive / FArchive du classeur Excel. */

export type SalArchiveInvoice = {
  id: string;
  number: string;
  issue_date: string;
  doc_kind: string;
  status: string;
  client_id: string | null;
  client_name: string;
  contract_ref: string | null;
  total_ht: number;
  net_payable: number;
  fiscal_year: number;
};

export type SalArchiveClient = {
  client_id: string;
  client_name: string;
  client_address: string;
  client_nif: string;
  client_article: string;
  client_rc: string;
  client_phone: string;
  last_invoice_number: string;
  last_issue_date: string;
};

export type SalArchiveInvoiceRow = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  client_address: string | null;
  client_nif: string | null;
  client_article: string | null;
  client_rc: string | null;
  client_phone: string | null;
  number: string | null;
  issue_date: string | null;
  created_at: string | null;
};

const ARCHIVE_QUERY_MAX = 80;

export function sanitizeArchiveQuery(raw: string): string {
  return raw
    .trim()
    .slice(0, ARCHIVE_QUERY_MAX)
    .replace(/[%_,.()"'\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function archiveStatusLabel(status: string): string {
  if (status === "BROUILLON") return "Brouillon";
  if (status === "EMISE") return "Émise";
  if (status === "ANNULEE") return "Annulée";
  return status;
}

export function filterArchiveInvoices(
  rows: SalArchiveInvoice[],
  opts: { query: string; kind: string; year: string; status: string },
): SalArchiveInvoice[] {
  const q = opts.query.trim().toLowerCase();
  return rows.filter((row) => {
    if (opts.kind && opts.kind !== "TOUS" && row.doc_kind !== opts.kind) return false;
    if (opts.year && String(row.fiscal_year) !== opts.year) return false;
    if (opts.status && opts.status !== "TOUS" && row.status !== opts.status) return false;
    if (!q) return true;
    const hay = [row.number, row.client_name, row.contract_ref, row.doc_kind, row.status]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });
}

export function filterArchiveClients(rows: SalArchiveClient[], query: string): SalArchiveClient[] {
  const q = query.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter((row) =>
    [row.client_name, row.client_nif, row.client_rc, row.client_phone, row.last_invoice_number]
      .join(" ")
      .toLowerCase()
      .includes(q),
  );
}

/** Dernière facture archivée par client, comme la liste FArchive. */
export function latestArchiveClients(rows: SalArchiveInvoiceRow[]): SalArchiveClient[] {
  const sorted = [...rows].sort((a, b) => {
    const dateCmp = String(b.issue_date ?? "").localeCompare(String(a.issue_date ?? ""));
    if (dateCmp !== 0) return dateCmp;
    return String(b.created_at ?? "").localeCompare(String(a.created_at ?? ""));
  });
  const seen = new Set<string>();
  const out: SalArchiveClient[] = [];
  for (const row of sorted) {
    const clientId = (row.client_id ?? "").trim();
    const name = (row.client_name ?? "").trim();
    if (!clientId || !name) continue;
    if (seen.has(clientId)) continue;
    seen.add(clientId);
    out.push({
      client_id: clientId,
      client_name: name,
      client_address: (row.client_address ?? "").trim(),
      client_nif: (row.client_nif ?? "").trim(),
      client_article: (row.client_article ?? "").trim(),
      client_rc: (row.client_rc ?? "").trim(),
      client_phone: (row.client_phone ?? "").trim(),
      last_invoice_number: (row.number ?? "").trim(),
      last_issue_date: String(row.issue_date ?? "").slice(0, 10),
    });
  }
  return out.sort((a, b) => a.client_name.localeCompare(b.client_name, "fr"));
}

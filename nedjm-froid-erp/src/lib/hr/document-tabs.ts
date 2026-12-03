export const DOCUMENT_TABS = ["fiches", "contrats", "missions", "conges", "bulletins", "autres"] as const;

export type DocumentsTab = (typeof DOCUMENT_TABS)[number];

export function isDocumentsTab(value: string | undefined | null): value is DocumentsTab {
  return DOCUMENT_TABS.some((tab) => tab === value);
}

/** Path of one document register. Extra query keys keep a link to a person or a row. */
export function documentPath(tab: DocumentsTab, query?: Record<string, string | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value) params.set(key, value);
  }
  const suffix = params.toString();
  return `/rh/documents/${tab}${suffix ? `?${suffix}` : ""}`;
}

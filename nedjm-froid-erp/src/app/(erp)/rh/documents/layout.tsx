import type { ReactNode } from "react";
import { DocumentsShell } from "@/app/(erp)/rh/documents/documents-shell";
import { DocumentTabBar } from "@/components/rh/document-tab-bar";
import { loadDocumentCounts } from "@/lib/hr/document-screen";

/** Cards stay put. Only the register below them waits for the next document. */
export default async function DocumentsLayout({ children }: { children: ReactNode }) {
  const counts = await loadDocumentCounts();
  return <DocumentsShell bar={<DocumentTabBar counts={counts} />}>{children}</DocumentsShell>;
}

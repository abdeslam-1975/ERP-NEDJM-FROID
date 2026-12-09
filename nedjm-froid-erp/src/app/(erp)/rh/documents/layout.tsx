import type { ReactNode } from "react";
import { DocumentTabBar } from "@/components/rh/document-tab-bar";
import { RhPage } from "@/components/rh/rh-ui";
import { loadDocumentCounts } from "@/lib/hr/document-screen";

/** Cards stay put. Only the register below them waits for the next document. */
export default async function DocumentsLayout({ children }: { children: ReactNode }) {
  const counts = await loadDocumentCounts();
  return (
    <RhPage>
      <DocumentTabBar counts={counts} />
      {children}
    </RhPage>
  );
}

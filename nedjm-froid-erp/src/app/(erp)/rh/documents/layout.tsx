import type { ReactNode } from "react";
import { DocumentLotLink } from "@/components/rh/document-lot-link";
import { DocumentTabBar } from "@/components/rh/document-tab-bar";
import { RhPage, RhPageHeader } from "@/components/rh/rh-ui";
import { loadDocumentCounts } from "@/lib/hr/document-screen";

/** Cards stay put. Only the register below them waits for the next document. */
export default async function DocumentsLayout({ children }: { children: ReactNode }) {
  const counts = await loadDocumentCounts();
  return (
    <RhPage>
      <RhPageHeader
        title="Documents"
        description="Chaque document reçoit une référence unique, jamais réutilisée."
        actions={<DocumentLotLink />}
      />
      <DocumentTabBar counts={counts} />
      {children}
    </RhPage>
  );
}

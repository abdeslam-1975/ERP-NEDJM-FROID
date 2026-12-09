import { EstablishmentCharter } from "@/components/rules/establishment-charter";
import { getCharterDesk } from "@/lib/actions/hr-charter";
import { canReviewStatutes, listStatuteArticles, listStatuteUpdates } from "@/lib/actions/hr-statutes";

export const dynamic = "force-dynamic";

export default async function EstablishmentCharterPage() {
  const [desk, articles, updates, canReview] = await Promise.all([
    getCharterDesk(),
    listStatuteArticles(),
    listStatuteUpdates(),
    canReviewStatutes(),
  ]);
  return (
    <EstablishmentCharter
      desk={desk.ok ? desk.data : null}
      deskError={desk.ok ? null : desk.error}
      articles={articles.ok ? articles.data : []}
      updates={updates.ok ? updates.data : []}
      canReview={canReview}
    />
  );
}

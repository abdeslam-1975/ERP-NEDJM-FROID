/** Binding labour texts, and the notices the watch queues for the HR administrator. */

export const LABOR_LAW_EMAIL = "chahinaz@nedjm-froid.com";

export type StatuteWording = "OFFICIAL" | "PUBLISHED";

export type StatuteArticle = {
  id: string;
  code: string;
  instrument: string;
  reference: string;
  article: string;
  body: string;
  source_url: string | null;
  wording: StatuteWording;
};

export type StatuteUpdate = {
  id: string;
  title: string;
  url: string;
  keywords: string[];
  status: "PENDING" | "RATIFIED" | "SET_ASIDE";
  consulted_at: string | null;
  ratified_at: string | null;
  created_at: string;
};

export type LaborNotice = { title: string; url: string; keywords?: string[] };

const WORDING = new Set<StatuteWording>(["OFFICIAL", "PUBLISHED"]);
const STATUS = new Set<StatuteUpdate["status"]>(["PENDING", "RATIFIED", "SET_ASIDE"]);

function row(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}
const text = (v: unknown) => (typeof v === "string" ? v : "");

export function parseStatuteArticles(raw: unknown): StatuteArticle[] {
  return (Array.isArray(raw) ? raw : []).flatMap((item) => {
    const r = row(item);
    const wording = text(r?.wording);
    if (!r || !text(r.id) || !WORDING.has(wording as StatuteWording)) return [];
    return [
      {
        id: text(r.id),
        code: text(r.code),
        instrument: text(r.instrument),
        reference: text(r.reference),
        article: text(r.article),
        body: text(r.body),
        source_url: text(r.source_url) || null,
        wording: wording as StatuteWording,
      },
    ];
  });
}

export function parseStatuteUpdates(raw: unknown): StatuteUpdate[] {
  return (Array.isArray(raw) ? raw : []).flatMap((item) => {
    const r = row(item);
    const status = text(r?.status);
    if (!r || !text(r.id) || !STATUS.has(status as StatuteUpdate["status"])) return [];
    return [
      {
        id: text(r.id),
        title: text(r.title) || text(r.url),
        url: text(r.url),
        keywords: Array.isArray(r.keywords) ? r.keywords.map(String) : [],
        status: status as StatuteUpdate["status"],
        consulted_at: text(r.consulted_at) || null,
        ratified_at: text(r.ratified_at) || null,
        created_at: text(r.created_at),
      },
    ];
  });
}

function briefTitle(title: string): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (clean.length <= 180) return clean;
  return `${clean.slice(0, 179).trimEnd()}…`;
}

function briefTopics(keywords: string[] | undefined): string {
  const topics = [...new Set((keywords ?? []).map((word) => word.trim()).filter(Boolean))].slice(0, 4);
  return topics.length ? topics.join("، ") : "";
}

/** Notice that a labour text was updated, naming each text in a few lines. */
export function laborLawMessage(items: LaborNotice[]): { subject: string; text: string } {
  const lines = items.map((item, index) => {
    const topic = briefTopics(item.keywords);
    return [`${index + 1}. ${briefTitle(item.title)}`, topic ? `يتعلق بـ: ${topic}` : "", item.url]
      .filter(Boolean)
      .join("\n");
  });
  const subject =
    items.length === 1
      ? "إشعار بتحديث قانون — Mise à jour d'un texte de travail"
      : `إشعار بتحديث ${items.length} نصوص عمل — Mise à jour de textes de travail`;
  return {
    subject,
    text: [
      "إشعار: صدر تحديث لنص متعلق بالعمل.",
      "Avis : un texte relatif au travail a été mis à jour.",
      "",
      ...lines,
      "",
      "لا أثر على الأجور قبل الاطلاع ثم المصادقة في Juridique → Statuts & cadre.",
    ].join("\n"),
  };
}

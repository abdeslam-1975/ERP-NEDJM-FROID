/** The texts that govern the members of the establishment. */

export const CHARTER_IDS = ["interne", "convention", "notes", "hygiene", "textes"] as const;
export type CharterId = (typeof CHARTER_IDS)[number];

export type CharterInstrument = {
  id: CharterId;
  titleFr: string;
  titleAr: string;
  lineFr: string;
  lineAr: string;
  badgeFr: string;
  badgeAr: string;
};

export const ESTABLISHMENT_CHARTER: CharterInstrument[] = [
  {
    id: "interne",
    titleFr: "Règlement intérieur",
    titleAr: "القانون الداخلي",
    lineFr: "Article 75, loi 90-11",
    lineAr: "إلزامي من عشرين عاملا",
    badgeFr: "Obligatoire (Loi 90-11)",
    badgeAr: "إلزامي",
  },
  {
    id: "convention",
    titleFr: "Convention collective",
    titleAr: "الاتفاقية الجماعية",
    lineFr: "Accord d'entreprise",
    lineAr: "يُودع نصها هنا",
    badgeFr: "À déposer",
    badgeAr: "للإيداع",
  },
  {
    id: "notes",
    titleFr: "Notes de service et instructions",
    titleAr: "المذكرات والتعليمات",
    lineFr: "Directives internes",
    lineAr: "التعليمات الداخلية",
    badgeFr: "Actives",
    badgeAr: "سارية",
  },
  {
    id: "hygiene",
    titleFr: "Hygiène, sécurité et médecine",
    titleAr: "الصحة والأمن وطب العمل",
    lineFr: "Loi 88-07",
    lineAr: "الوقاية الصحية",
    badgeFr: "Sécurité (Loi 88-07)",
    badgeAr: "الأمن",
  },
  {
    id: "textes",
    titleFr: "Textes réglementaires et lois",
    titleAr: "النصوص التنظيمية والقوانين",
    lineFr: "Loi 90-11, CNAS, CACOBATPH, IRG",
    lineAr: "القوانين الوطنية",
    badgeFr: "Référentiel",
    badgeAr: "المرجع",
  },
];

export function charterInstrument(id: string): CharterInstrument {
  return ESTABLISHMENT_CHARTER.find((item) => item.id === id) ?? ESTABLISHMENT_CHARTER[0];
}

export type CharterReglement = {
  id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
};

export type CharterInstruction = {
  id: string;
  title: string;
  body: string;
  created_at: string;
};

export type CharterDesk = {
  canWrite: boolean;
  reglement: CharterReglement | null;
  convention: CharterReglement | null;
  instructions: CharterInstruction[];
};

const TITLE_MIN = 3;
const TITLE_MAX = 200;
const BODY_MIN = 3;
const BODY_MAX = 2000;

export function instructionError(title: string, body: string): string | null {
  const t = title.trim();
  const b = body.trim();
  if (t.length < TITLE_MIN || t.length > TITLE_MAX) return `Intitulé : ${TITLE_MIN} à ${TITLE_MAX} caractères.`;
  if (b.length < BODY_MIN || b.length > BODY_MAX) return `Instruction : ${BODY_MIN} à ${BODY_MAX} caractères.`;
  return null;
}

function row(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function text(v: unknown) {
  return typeof v === "string" ? v : "";
}

function fileRow(record: Record<string, unknown> | null): CharterReglement | null {
  if (!record || !text(record.id)) return null;
  return {
    id: text(record.id),
    file_name: text(record.file_name),
    mime_type: text(record.mime_type),
    size_bytes: Number(record.size_bytes) || 0,
    created_at: text(record.created_at),
  };
}

export function parseCharterDesk(raw: unknown, canWrite: boolean): CharterDesk {
  const src = row(raw);
  const reglement = fileRow(row(src?.reglement));
  const convention = fileRow(row(src?.convention));
  const instructions = Array.isArray(src?.instructions) ? src.instructions : [];
  return {
    canWrite,
    reglement,
    convention,
    instructions: instructions.flatMap((item) => {
      const r = row(item);
      if (!r || !text(r.id) || !text(r.title)) return [];
      return [{ id: text(r.id), title: text(r.title), body: text(r.body), created_at: text(r.created_at) }];
    }),
  };
}

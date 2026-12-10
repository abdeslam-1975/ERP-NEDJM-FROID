import { COMPANY_LETTERHEAD_PATH } from "@/lib/hr/company-letterhead";

export type BanqueCourrierDirection = "OUT" | "IN";
export type BanqueCourrierStatus = "DRAFT" | "SENT" | "RECEIVED" | "ARCHIVED";
export type BanqueCourrierLang = "ar" | "fr";
export type TextDir = "rtl" | "ltr";

export type BanqueCourrier = {
  id: string;
  direction: BanqueCourrierDirection;
  account_id: string | null;
  account_name: string | null;
  ref_no: string | null;
  doc_date: string;
  lang: BanqueCourrierLang;
  subject: string;
  body_text: string;
  scan_url: string | null;
  scan_name: string;
  status: BanqueCourrierStatus;
  created_at: string;
  updated_at: string;
};

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_RE = /[A-Za-z\u00C0-\u024F]/;

export function parseBanqueCourrierLang(value: unknown): BanqueCourrierLang {
  return value === "ar" ? "ar" : "fr";
}

export function langToDir(lang: BanqueCourrierLang): TextDir {
  return lang === "ar" ? "rtl" : "ltr";
}

export type CourrierUiLabels = {
  language: string;
  arabic: string;
  french: string;
  date: string;
  bankOptional: string;
  subjectRequired: string;
  bodyOut: string;
  noteOptional: string;
  scanRequired: string;
  helpOut: string;
  helpIn: string;
  formNewOut: string;
  formNewIn: string;
  formEdit: string;
  btnNew: string;
  btnDraft: string;
  btnSend: string;
  btnArchive: string;
  refPending: string;
  refLabel: string;
  listOut: string;
  listIn: string;
  colDate: string;
  colRef: string;
  colScan: string;
  colSubject: string;
  colBank: string;
  colStatus: string;
  emptyList: string;
  loading: string;
  subjectMissing: string;
  bodyMissing: string;
  scanMissing: string;
};

const UI_FR: CourrierUiLabels = {
  language: "Langue",
  arabic: "Arabe",
  french: "Français",
  date: "Date",
  bankOptional: "Banque (optionnel)",
  subjectRequired: "Objet *",
  bodyOut: "Texte (écriture seule)",
  noteOptional: "Note (optionnel)",
  scanRequired: "Scan PDF / image *",
  helpOut:
    "Écrivez le texte : chaque paragraphe commence en retrait. Entrée = nouveau paragraphe (même retrait). Tables : une ligne par rangée, cellules séparées par |. Le N° est attribué à l'envoi.",
  helpIn: "Archivez le courrier reçu : date, objet, banque, et scan (PDF/image).",
  formNewOut: "Nouveau sortant",
  formNewIn: "Nouveau reçu (scan)",
  formEdit: "Modifier",
  btnNew: "Nouveau",
  btnDraft: "Brouillon",
  btnSend: "Envoyer + N°",
  btnArchive: "Archiver",
  refPending: "N° sortant : attribué à l'envoi",
  refLabel: "N° sortant",
  listOut: "Courriers sortants",
  listIn: "Courriers reçus",
  colDate: "Date",
  colRef: "N°",
  colScan: "Scan",
  colSubject: "Objet",
  colBank: "Banque",
  colStatus: "Statut",
  emptyList: "Aucun courrier",
  loading: "Chargement...",
  subjectMissing: "Objet requis.",
  bodyMissing: "Rédigez le texte du courrier sortant.",
  scanMissing: "Joignez le scan du courrier reçu.",
};

const UI_AR: CourrierUiLabels = {
  language: "اللغة",
  arabic: "العربية",
  french: "الفرنسية",
  date: "التاريخ",
  bankOptional: "البنك (اختياري)",
  subjectRequired: "الموضوع *",
  bodyOut: "النص (كتابة فقط)",
  noteOptional: "ملاحظة (اختياري)",
  scanRequired: "مسح PDF / صورة *",
  helpOut:
    "اكتب النص: كل فقرة تبدأ بمسافة بادئة. Enter = فقرة جديدة بنفس المسافة. الجداول: سطر لكل صف، الخلايا مفصولة بـ |. يُمنح الرقم عند الإرسال.",
  helpIn: "أرشف المراسلة الواردة: التاريخ، الموضوع، البنك، والمسح (PDF/صورة).",
  formNewOut: "صادر جديد",
  formNewIn: "وارد جديد (مسح)",
  formEdit: "تعديل",
  btnNew: "جديد",
  btnDraft: "مسودة",
  btnSend: "إرسال + رقم",
  btnArchive: "أرشفة",
  refPending: "رقم الصادر : يُمنح عند الإرسال",
  refLabel: "رقم الصادر",
  listOut: "المراسلات الصادرة",
  listIn: "المراسلات الواردة",
  colDate: "التاريخ",
  colRef: "الرقم",
  colScan: "المسح",
  colSubject: "الموضوع",
  colBank: "البنك",
  colStatus: "الحالة",
  emptyList: "لا توجد مراسلات",
  loading: "جاري التحميل...",
  subjectMissing: "الموضوع مطلوب.",
  bodyMissing: "اكتب نص المراسلة الصادرة.",
  scanMissing: "أرفق مسح المراسلة الواردة.",
};

export function courrierUiLabels(lang: BanqueCourrierLang): CourrierUiLabels {
  return lang === "ar" ? UI_AR : UI_FR;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDateFrLong(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Detect writing direction: Arabic → rtl, French/Latin → ltr. */
export function detectTextDir(text: string): TextDir {
  const raw = String(text ?? "");
  let arabic = 0;
  let latin = 0;
  for (const ch of raw) {
    if (ARABIC_RE.test(ch)) arabic += 1;
    else if (LATIN_RE.test(ch)) latin += 1;
  }
  if (arabic === 0 && latin === 0) return "ltr";
  return arabic >= latin ? "rtl" : "ltr";
}

function formatDateForDir(iso: string, dir: TextDir): string {
  const fr = formatDateFrLong(iso);
  if (dir !== "rtl" || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return fr;
  const [y, m, d] = iso.split("-");
  return `${y}/${m}/${d}`;
}

/** Plain text → HTML. Each line = paragraph with first-line indent; « | » rows = table. */
export function courrierBodyToHtml(bodyText: string, fallbackDir?: TextDir): string {
  const raw = String(bodyText ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return `<p class="empty" dir="${fallbackDir ?? "auto"}">—</p>`;

  const lines = raw.split("\n").map((l) => l.trimEnd());
  const parts: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.trim().length === 0) {
      i += 1;
      continue;
    }

    const tableChunk: string[] = [];
    let j = i;
    while (j < lines.length) {
      const candidate = (lines[j] ?? "").trimEnd();
      if (candidate.trim().length === 0) break;
      if ((candidate.match(/\|/g) ?? []).length < 1) break;
      tableChunk.push(candidate);
      j += 1;
    }

    if (tableChunk.length >= 2) {
      const block = tableChunk.join("\n");
      const detected = detectTextDir(block);
      const dir =
        !LATIN_RE.test(block) && !ARABIC_RE.test(block)
          ? (fallbackDir ?? detected)
          : detected;
      const rows = tableChunk.map((tableLine) => {
        const cells = tableLine.split("|").map((c) => c.trim());
        const trimmed =
          cells[0] === "" && cells[cells.length - 1] === ""
            ? cells.slice(1, -1)
            : cells;
        return `<tr>${trimmed
          .map((c) => {
            const cellDetected = detectTextDir(c);
            const cellDir =
              !LATIN_RE.test(c) && !ARABIC_RE.test(c) ? dir : cellDetected;
            return `<td dir="${cellDir}">${escapeHtml(c)}</td>`;
          })
          .join("")}</tr>`;
      });
      parts.push(
        `<table class="courrier-table" dir="${dir}"><tbody>${rows.join("")}</tbody></table>`,
      );
      i = j;
      continue;
    }

    const text = line.trimStart();
    const detected = detectTextDir(text);
    const dir =
      !LATIN_RE.test(text) && !ARABIC_RE.test(text)
        ? (fallbackDir ?? detected)
        : detected;
    parts.push(`<p class="para" dir="${dir}">${escapeHtml(text)}</p>`);
    i += 1;
  }

  return parts.length > 0
    ? parts.join("\n")
    : `<p class="empty" dir="${fallbackDir ?? "auto"}">—</p>`;
}

export function renderBanqueCourrierSortantHtml(input: {
  letterheadUrl?: string;
  refNo: string;
  docDate: string;
  subject: string;
  bodyText: string;
  bankName?: string | null;
  origin?: string;
  lang?: BanqueCourrierLang;
}): string {
  const origin = input.origin ?? "";
  const letterhead =
    input.letterheadUrl?.trim() ||
    `${origin}${COMPANY_LETTERHEAD_PATH}`;
  const subjectRaw = input.subject.trim() || (input.lang === "ar" ? "بدون موضوع" : "Sans objet");
  const subject = escapeHtml(subjectRaw);
  const bank = (input.bankName ?? "").trim();
  const lang: BanqueCourrierLang =
    input.lang ?? (detectTextDir(`${subjectRaw}\n${input.bodyText}`) === "rtl" ? "ar" : "fr");
  const contentDir = langToDir(lang);
  const body = courrierBodyToHtml(input.bodyText, contentDir);
  const dateLabel = formatDateForDir(input.docDate, contentDir);
  const ref = escapeHtml(input.refNo);
  const isRtl = contentDir === "rtl";
  const objetLabel = isRtl ? "الموضوع" : "Objet";
  const dateLabelTxt = isRtl ? "التاريخ" : "Date";
  const numLabel = isRtl ? "الرقم" : "N°";
  const align = isRtl ? "right" : "left";

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${contentDir}">
<head>
  <meta charset="utf-8" />
  <title>Courrier ${ref}</title>
  <style>
    @page { size: A4; margin: 0; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #fff;
      color: #0f172a;
      font-family: "Times New Roman", Times, "Noto Naskh Arabic", "Traditional Arabic", serif;
      font-size: 14pt;
      line-height: 1.55;
      font-variant-numeric: tabular-nums lining-nums;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      position: relative;
      background: #fff url("${letterhead.replace(/"/g, "%22")}") center top / 100% 100% no-repeat;
    }
    .content {
      position: absolute;
      top: 48mm;
      left: 18mm;
      right: 18mm;
      bottom: 48mm;
      overflow: hidden;
      direction: ${contentDir};
      text-align: ${align};
    }
    .meta {
      display: flex;
      flex-direction: ${isRtl ? "row-reverse" : "row"};
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 14px;
      font-size: 14pt;
      direction: ltr;
      unicode-bidi: isolate;
    }
    .meta strong { font-weight: 700; }
    .bank {
      margin: 0 0 10px;
      font-size: 14pt;
      color: #1e3a5f;
      font-weight: 700;
    }
    .subject {
      margin: 0 0 16px;
      font-size: 14pt;
      font-weight: 800;
    }
    .subject span { font-weight: 600; }
    .body p {
      margin: 0 0 10px;
      text-align: justify;
    }
    .body p.para {
      text-indent: 1.25cm;
    }
    .body p.empty { color: #94a3b8; text-indent: 0; }
    .courrier-table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 14px;
      font-size: 14pt;
      font-variant-numeric: tabular-nums;
    }
    .courrier-table td {
      border: 1px solid #334155;
      padding: 5px 8px;
      vertical-align: top;
    }
    @media print {
      .page { box-shadow: none; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="content">
      <div class="meta">
        <div>${numLabel} <strong>${ref}</strong></div>
        <div>${dateLabelTxt} : <strong>${escapeHtml(dateLabel)}</strong></div>
      </div>
      ${bank ? `<div class="bank" dir="auto">${escapeHtml(bank)}</div>` : ""}
      <div class="subject" dir="${contentDir}">${objetLabel} : <span>${subject}</span></div>
      <div class="body">${body}</div>
    </div>
  </div>
</body>
</html>`;
}

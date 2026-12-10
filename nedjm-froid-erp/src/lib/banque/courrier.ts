import { COMPANY_LETTERHEAD_PATH } from "@/lib/hr/company-letterhead";

export type BanqueCourrierDirection = "OUT" | "IN";
export type BanqueCourrierStatus = "DRAFT" | "SENT" | "RECEIVED" | "ARCHIVED";
export type BanqueCourrierLang = "ar" | "fr";
export type TextDir = "rtl" | "ltr";

export const COURRIER_DEFAULT_PLACE = "Hassi Messaoud";

export const COURRIER_RECIPIENT_TITLES_FR = [
  "Monsieur le directeur de",
  "Madame La directrice de",
] as const;

export const COURRIER_RECIPIENT_TITLES_AR = [
  "السيد مدير",
  "السيدة مديرة",
] as const;

export type BanqueCourrier = {
  id: string;
  direction: BanqueCourrierDirection;
  account_id: string | null;
  account_name: string | null;
  ref_no: string | null;
  doc_date: string;
  lang: BanqueCourrierLang;
  place: string;
  recipient_title: string;
  recipient_org: string;
  recipient_city: string;
  account_ref: string;
  salutation: string;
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

export function defaultSalutation(
  lang: BanqueCourrierLang,
  recipientTitle: string,
): string {
  const t = recipientTitle.toLowerCase();
  if (lang === "ar") {
    if (t.includes("سيدة") || t.includes("مديرة")) return "السيدة،";
    return "السيد،";
  }
  if (t.includes("madame") || t.includes("directrice")) return "Madame,";
  return "Monsieur ;";
}

export type CourrierUiLabels = {
  language: string;
  arabic: string;
  french: string;
  date: string;
  placeRequired: string;
  bankRequired: string;
  recipientTitleRequired: string;
  recipientOrgRequired: string;
  recipientCityRequired: string;
  accountRefRequired: string;
  subjectRequired: string;
  salutation: string;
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
  envoiLabel: string;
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
  placeMissing: string;
  recipientMissing: string;
  accountRefMissing: string;
  bankMissing: string;
};

const UI_FR: CourrierUiLabels = {
  language: "Langue",
  arabic: "Arabe",
  french: "Français",
  date: "Date",
  placeRequired: "Lieu *",
  bankRequired: "Banque *",
  recipientTitleRequired: "Destinataire (titre) *",
  recipientOrgRequired: "Organisme / Banque *",
  recipientCityRequired: "Ville *",
  accountRefRequired: "Réf. Compte N° *",
  subjectRequired: "Objet *",
  salutation: "Salutation",
  bodyOut: "Texte (écriture seule)",
  noteOptional: "Note (optionnel)",
  scanRequired: "Scan PDF / image *",
  helpOut:
    "Remplissez l'en-tête (lieu, destinataire, objet, compte) puis le texte. Entrée = nouveau paragraphe en retrait. Envoi N° attribué à l'envoi.",
  helpIn: "Archivez le courrier reçu : date, objet, banque, et scan (PDF/image).",
  formNewOut: "Nouveau sortant",
  formNewIn: "Nouveau reçu (scan)",
  formEdit: "Modifier",
  btnNew: "Nouveau",
  btnDraft: "Brouillon",
  btnSend: "Envoyer + N°",
  btnArchive: "Archiver",
  refPending: "Envoi N° : attribué à l'envoi",
  refLabel: "Envoi N°",
  envoiLabel: "Envoi N°",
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
  placeMissing: "Lieu requis.",
  recipientMissing: "Destinataire incomplet (titre, organisme, ville).",
  accountRefMissing: "N° de compte requis.",
  bankMissing: "Banque requise.",
};

const UI_AR: CourrierUiLabels = {
  language: "اللغة",
  arabic: "العربية",
  french: "الفرنسية",
  date: "التاريخ",
  placeRequired: "المكان *",
  bankRequired: "البنك *",
  recipientTitleRequired: "المستلم (الصفة) *",
  recipientOrgRequired: "الجهة / البنك *",
  recipientCityRequired: "المدينة *",
  accountRefRequired: "مرجع رقم الحساب *",
  subjectRequired: "الموضوع *",
  salutation: "التحية",
  bodyOut: "النص (كتابة فقط)",
  noteOptional: "ملاحظة (اختياري)",
  scanRequired: "مسح PDF / صورة *",
  helpOut:
    "املأ الرأس (المكان، المستلم، الموضوع، الحساب) ثم النص. Enter = فقرة جديدة بمسافة بادئة. يُمنح رقم الإرسال عند الإرسال.",
  helpIn: "أرشف المراسلة الواردة: التاريخ، الموضوع، البنك، والمسح (PDF/صورة).",
  formNewOut: "صادر جديد",
  formNewIn: "وارد جديد (مسح)",
  formEdit: "تعديل",
  btnNew: "جديد",
  btnDraft: "مسودة",
  btnSend: "إرسال + رقم",
  btnArchive: "أرشفة",
  refPending: "رقم الإرسال : يُمنح عند الإرسال",
  refLabel: "رقم الإرسال",
  envoiLabel: "رقم الإرسال",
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
  placeMissing: "المكان مطلوب.",
  recipientMissing: "المستلم غير مكتمل (الصفة، الجهة، المدينة).",
  accountRefMissing: "رقم الحساب مطلوب.",
  bankMissing: "البنك مطلوب.",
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
  place?: string | null;
  recipientTitle?: string | null;
  recipientOrg?: string | null;
  recipientCity?: string | null;
  accountRef?: string | null;
  salutation?: string | null;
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
  const lang: BanqueCourrierLang =
    input.lang ?? (detectTextDir(`${subjectRaw}\n${input.bodyText}`) === "rtl" ? "ar" : "fr");
  const contentDir = langToDir(lang);
  const isRtl = contentDir === "rtl";
  const body = courrierBodyToHtml(input.bodyText, contentDir);
  const dateFr = formatDateFrLong(input.docDate);
  const place = (input.place ?? COURRIER_DEFAULT_PLACE).trim() || COURRIER_DEFAULT_PLACE;
  const recipientTitle = (input.recipientTitle ?? "").trim();
  const recipientOrg =
    (input.recipientOrg ?? "").trim() || (input.bankName ?? "").trim();
  const recipientCity = (input.recipientCity ?? "").trim();
  const accountRef = (input.accountRef ?? "").trim();
  const salutation =
    (input.salutation ?? "").trim() ||
    defaultSalutation(lang, recipientTitle);
  const ref = escapeHtml(input.refNo);

  const lieuLine = isRtl
    ? `${escapeHtml(place)} في : ${escapeHtml(dateFr)}`
    : `${escapeHtml(place)} le : ${escapeHtml(dateFr)}`;
  const envoiLabel = isRtl ? "رقم الإرسال" : "Envoi N°";
  const objetLabel = isRtl ? "الموضوع" : "Objet";
  const refCompteLabel = isRtl ? "المرجع : رقم الحساب" : "Réf : Compte N°";
  const toMark = isRtl ? "إلى" : "A";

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
      color: #000;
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
      bottom: 40mm;
      overflow: hidden;
    }
    .lieu {
      text-align: right;
      margin: 0 0 18px;
    }
    .destinataire {
      width: 48%;
      margin-${isRtl ? "right" : "left"}: auto;
      text-align: center;
      margin-bottom: 22px;
      line-height: 1.35;
    }
    .destinataire .a { font-weight: 700; }
    .destinataire .org,
    .destinataire .city { font-weight: 700; }
    .refs {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 18px;
    }
    .refs div { margin: 0 0 4px; }
    .refs .lbl { font-weight: 700; }
    .salutation {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 14px;
    }
    .body p {
      margin: 0 0 10px;
      text-align: justify;
    }
    .body p.para { text-indent: 1.25cm; }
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
      <div class="lieu">${lieuLine}</div>
      <div class="destinataire">
        <div class="a">${toMark}</div>
        ${recipientTitle ? `<div>${escapeHtml(recipientTitle)}</div>` : ""}
        ${recipientOrg ? `<div class="org">${escapeHtml(recipientOrg)}</div>` : ""}
        ${recipientCity ? `<div class="city">${escapeHtml(recipientCity)}</div>` : ""}
      </div>
      <div class="refs">
        <div><span class="lbl">${envoiLabel} :</span> ${ref}</div>
        <div><span class="lbl">${objetLabel} :</span> ${subject}</div>
        <div><span class="lbl">${refCompteLabel} :</span> ${escapeHtml(accountRef || "—")}</div>
      </div>
      <div class="salutation">${escapeHtml(salutation)}</div>
      <div class="body">${body}</div>
    </div>
  </div>
</body>
</html>`;
}

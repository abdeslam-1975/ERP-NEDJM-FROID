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
    "Remplissez l'en-tête puis le texte. Entrée = nouveau paragraphe (retrait). Maj+Entrée = retour à la ligne. Envoi N° à l'envoi.",
  helpIn: "Archivez la correspondance arrivée : date, objet, banque, et scan (PDF/image).",
  formNewOut: "Nouveau départ",
  formNewIn: "Nouvelle arrivée (scan)",
  formEdit: "Modifier",
  btnNew: "Nouveau",
  btnDraft: "Brouillon",
  btnSend: "Envoyer + N°",
  btnArchive: "Archiver",
  refPending: "Envoi N° : attribué à l'envoi",
  refLabel: "Envoi N°",
  envoiLabel: "Envoi N°",
  listOut: "Correspondances départ",
  listIn: "Correspondances arrivée",
  colDate: "Date",
  colRef: "N°",
  colScan: "Scan",
  colSubject: "Objet",
  colBank: "Banque",
  colStatus: "Statut",
  emptyList: "Aucune correspondance",
  loading: "Chargement...",
  subjectMissing: "Objet requis.",
  bodyMissing: "Rédigez le texte de la correspondance départ.",
  scanMissing: "Joignez le scan de la correspondance arrivée.",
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
    "املأ الرأس ثم النص. Enter = فقرة جديدة (مسافة بادئة). Shift+Enter = سطر جديد داخل الفقرة. يُمنح رقم الإرسال عند الإرسال.",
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

/** Undo common entities so a second escape does not show literal &#39; etc. */
function unescapeHtmlEntities(value: string): string {
  return String(value ?? "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'");
}

function escapeHtml(value: string): string {
  return unescapeHtmlEntities(value)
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

/**
 * Plain text → HTML.
 * Blank line = new paragraph (first-line indent). Single newline = line break in same paragraph.
 * Lines with « | » become tables.
 */
export function courrierBodyToHtml(bodyText: string, fallbackDir?: TextDir): string {
  const raw = String(bodyText ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return `<p class="empty" dir="${fallbackDir ?? "auto"}">—</p>`;

  const blocks = raw.split(/\n{2,}/);
  const parts: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    if (nonEmpty.length === 0) continue;

    const looksLikeTable =
      nonEmpty.length >= 2 && nonEmpty.every((l) => (l.match(/\|/g) ?? []).length >= 1);
    const detected = detectTextDir(block);
    const dir =
      !LATIN_RE.test(block) && !ARABIC_RE.test(block)
        ? (fallbackDir ?? detected)
        : detected;

    if (looksLikeTable) {
      const rows = nonEmpty.map((tableLine) => {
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
      continue;
    }

    const htmlLines = lines
      .map((l) => (l.trim() === "" ? "" : escapeHtml(l.trimStart())))
      .filter((l, idx, arr) => l !== "" || (idx > 0 && idx < arr.length - 1))
      .join("<br>");
    parts.push(`<p class="para" dir="${dir}">${htmlLines}</p>`);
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
  const signLabel = isRtl ? "الختم والتوقيع" : "Cachet et signature";

  return `<!DOCTYPE html>
<html lang="${lang}" dir="${contentDir}">
<head>
  <meta charset="utf-8" />
  <title>Correspondance ${ref}</title>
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
      line-height: 1.28;
      font-variant-numeric: tabular-nums lining-nums;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    #source {
      position: absolute;
      left: -10000px;
      top: 0;
      width: 174mm;
      visibility: hidden;
    }
    #pages { margin: 0 auto; }
    .sheet {
      width: 210mm;
      height: 297mm;
      margin: 0 auto;
      position: relative;
      overflow: hidden;
      background: #fff;
      page-break-after: always;
      break-after: page;
    }
    /* Tête de lettre uniquement page 1 ; pages suivantes blanches. */
    .sheet.first {
      background: #fff url("${letterhead.replace(/"/g, "%22")}") center top / 100% 100% no-repeat;
    }
    .sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .sheet-inner {
      position: absolute;
      top: 36mm;
      left: 18mm;
      right: 18mm;
      /* +1 cm vs avant : texte relevé du bas. */
      bottom: 38mm;
      overflow: hidden;
    }
    /* Multi-pages : au-dessus du n° + bandeau adresse (pas de chevauchement). */
    .sheet.first.multipage .sheet-inner { bottom: 36mm; }
    .sheet.cont .sheet-inner {
      top: 18mm;
      bottom: 30mm;
    }
    /*
     * N° de page : zone blanche AU-DESSUS du pied de lettre (adresse / QR),
     * jamais collé ni superposé au texte du footer.
     */
    .page-num {
      position: absolute;
      left: 50%;
      transform: translateX(-50%);
      text-align: center;
      font-size: 10pt;
      font-weight: 700;
      line-height: 1.2;
      color: #334155;
      background: #fff;
      padding: 1px 10px;
      z-index: 5;
      pointer-events: none;
    }
    .sheet.first.multipage .page-num { bottom: 30mm; }
    .sheet.cont .page-num { bottom: 16mm; }
    /* Même typo que .sheet-inner pour la mesure hors écran. */
    .measure .header-right {
      width: fit-content;
      max-width: 58%;
      margin-${isRtl ? "right" : "left"}: auto;
      margin-bottom: 14px;
      text-align: center;
    }
    .measure .lieu { text-align: center; margin: 4mm 0 8px; white-space: nowrap; font-weight: 700; }
    .measure .destinataire { text-align: center; line-height: 1.3; }
    .measure .refs {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 20px;
      line-height: 1.3;
    }
    .measure .salutation {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 10px;
    }
    .measure p.para {
      margin: 0 0 12px;
      text-align: justify;
      line-height: 1.28;
      text-indent: 1.25cm;
    }
    .measure p.empty {
      color: #94a3b8;
      text-indent: 0;
      margin-bottom: 0;
    }
    .measure .signature {
      margin-top: 6mm;
      text-align: ${isRtl ? "left" : "right"};
      padding-${isRtl ? "left" : "right"}: 8mm;
    }
    .measure .signature .sig-box {
      min-height: 34mm;
      height: 34mm;
    }
    /* Date + destinataire : colonne droite, destinataire centré sous la date. */
    .header-right {
      width: fit-content;
      max-width: 58%;
      margin-${isRtl ? "right" : "left"}: auto;
      margin-bottom: 14px;
      text-align: center;
    }
    .lieu {
      text-align: center;
      margin: 4mm 0 8px;
      white-space: nowrap;
      font-weight: 700;
    }
    .destinataire {
      text-align: center;
      line-height: 1.3;
    }
    .destinataire .a { font-weight: 700; }
    .destinataire .org,
    .destinataire .city { font-weight: 700; }
    .refs {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 20px;
      line-height: 1.3;
      clear: both;
    }
    .refs div { margin: 0 0 2px; }
    .refs .lbl { font-weight: 700; }
    .salutation {
      text-align: ${isRtl ? "right" : "left"};
      margin: 0 0 10px;
    }
    .body p,
    .sheet-inner p,
    .sheet-inner p.para {
      margin: 0 0 12px;
      text-align: justify;
      line-height: 1.28;
    }
    .body p.para,
    .sheet-inner p.para { text-indent: 1.25cm; }
    .body p.empty,
    .sheet-inner p.empty { color: #94a3b8; text-indent: 0; margin-bottom: 0; }
    .signature {
      margin-top: 6mm;
      min-height: 0;
      page-break-inside: avoid;
      break-inside: avoid;
      text-align: ${isRtl ? "left" : "right"};
      padding-${isRtl ? "left" : "right"}: 8mm;
    }
    .signature .sig-label {
      font-size: 11pt;
      font-weight: 700;
      margin-bottom: 2px;
    }
    /* ~4 cm cachet/signature (page unique) ; pages suivantes : pas de réserve vide page 1. */
    .signature .sig-box {
      min-height: 34mm;
      height: 34mm;
    }
    .courrier-table {
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0 8px;
      font-size: 12pt;
      font-variant-numeric: tabular-nums;
    }
    .courrier-table td {
      border: 1px solid #334155;
      padding: 3px 6px;
      vertical-align: top;
    }
    @media print {
      .sheet { box-shadow: none; margin: 0; }
      #source { display: none !important; }
    }
  </style>
</head>
<body>
  <div id="source">
    <div class="header-right">
      <div class="lieu">${lieuLine}</div>
      <div class="destinataire">
        <div class="a">${toMark}</div>
        ${recipientTitle ? `<div>${escapeHtml(recipientTitle)}</div>` : ""}
        ${recipientOrg ? `<div class="org">${escapeHtml(recipientOrg)}</div>` : ""}
        ${recipientCity ? `<div class="city">${escapeHtml(recipientCity)}</div>` : ""}
      </div>
    </div>
    <div class="refs">
      <div><span class="lbl">${envoiLabel} :</span> ${ref}</div>
      <div><span class="lbl">${objetLabel} :</span> ${subject}</div>
      <div><span class="lbl">${refCompteLabel} :</span> ${escapeHtml(accountRef || "—")}</div>
    </div>
    <div class="salutation">${escapeHtml(salutation)}</div>
    <div class="body">${body}</div>
    <div class="signature">
      <div class="sig-label">${signLabel}</div>
      <div class="sig-box"></div>
    </div>
  </div>
  <div id="pages"></div>
  <script>
  (function () {
    var source = document.getElementById("source");
    var pagesRoot = document.getElementById("pages");
    function showSourceFallback() {
      if (!source) return;
      source.style.cssText = "position:relative;left:auto;top:auto;width:174mm;margin:36mm auto 48mm;visibility:visible;";
    }
    if (!source || !pagesRoot) return;
    try {
      var MM = 96 / 25.4;
      /* Page unique : place pour ~4 cm signature. Multi : zone utile max page 1. */
      /* Marge de sécurité (~1 ligne) pour ne jamais couper une ligne (overflow:hidden). */
      var lineSafe = Math.ceil(8 * MM);
      var maxHFirstSingle = Math.floor(223 * MM) - lineSafe; /* 297 - 36 - 38 */
      var maxHFirstMulti = Math.floor(225 * MM) - lineSafe; /* 297 - 36 - 36 */
      var maxHCont = Math.floor(249 * MM) - lineSafe; /* 297 - 18 - 30 */
      var maxHFirst = maxHFirstMulti;
      /*
       * Logique métier :
       * - 1 page : corps + cachet → ~4 cm pour signature sur la même feuille.
       * - 2+ pages : remplir page 1 (petit blanc seulement), cachet en dernière
       *   page avec le texte restant — pas de réserve vide page 1.
       */
      var raw = Array.prototype.slice.call(source.children);
      var contentNodes = [];
      var sigNode = null;
      for (var r = 0; r < raw.length; r++) {
        var child = raw[r];
        if (child.classList && child.classList.contains("body")) {
          while (child.firstChild) contentNodes.push(child.removeChild(child.firstChild));
        } else if (child.classList && child.classList.contains("signature")) {
          sigNode = child;
        } else {
          contentNodes.push(child);
        }
      }
      var host = document.createElement("div");
      host.className = "measure";
      host.style.cssText = "position:absolute;left:-10000px;top:0;width:174mm;visibility:hidden;";
      document.body.appendChild(host);
      var pages = [];
      var cur = document.createElement("div");
      host.appendChild(cur);
      function isHeaderish(el) {
        if (!el || !el.classList) return false;
        return el.classList.contains("header-right")
          || el.classList.contains("refs")
          || el.classList.contains("salutation");
      }
      function isSignature(el) {
        return !!(el && el.classList && el.classList.contains("signature"));
      }
      function onlySignature(page) {
        var kids = page.children;
        if (!kids || kids.length === 0) return true;
        for (var k = 0; k < kids.length; k++) {
          if (!isSignature(kids[k])) return false;
        }
        return true;
      }
      function isPara(el) {
        return !!(el && el.classList && el.classList.contains("para"));
      }
      function pageLimit() {
        return pages.length === 0 ? maxHFirst : maxHCont;
      }
      function splitParaToFit(para, limit) {
        var html = para.innerHTML;
        var joiner = "<br>";
        var parts = html.split(/<br\\s*\\/?>/i);
        /* Toujours découper aussi les lignes longues en mots, pour ne rien perdre. */
        if (parts.length < 2) {
          joiner = "";
          var plain = para.textContent || "";
          var words = plain.split(/(\\s+)/);
          if (words.length < 3) return null;
          parts = words;
        } else {
          var expanded = [];
          for (var pi = 0; pi < parts.length; pi++) {
            expanded.push(parts[pi]);
            if (pi < parts.length - 1) expanded.push("<br>");
          }
          /* Keep line breaks as tokens so leftover lines are not dropped. */
          parts = expanded;
          joiner = "";
        }
        var keep = document.createElement("p");
        keep.className = para.className;
        var rest = document.createElement("p");
        rest.className = para.className;
        cur.appendChild(keep);
        var fitIdx = -1;
        for (var s = 0; s < parts.length; s++) {
          var trial = parts.slice(0, s + 1).join(joiner);
          if (joiner) keep.innerHTML = trial;
          else if (parts.indexOf("<br>") >= 0) keep.innerHTML = trial;
          else keep.textContent = trial;
          if (cur.scrollHeight <= limit) fitIdx = s;
          else break;
        }
        if (fitIdx < 0) {
          cur.removeChild(keep);
          return null;
        }
        var kept = parts.slice(0, fitIdx + 1).join(joiner);
        var leftover = parts.slice(fitIdx + 1).join(joiner);
        if (joiner) keep.innerHTML = kept;
        else if (parts.indexOf("<br>") >= 0) keep.innerHTML = kept;
        else keep.textContent = kept;
        if (!String(leftover).replace(/<br>/gi, "").replace(/\\s+/g, "").length) {
          return { keep: keep, rest: null };
        }
        if (joiner) rest.innerHTML = leftover;
        else if (parts.indexOf("<br>") >= 0) rest.innerHTML = leftover.replace(/^(<br>)+/, "");
        else rest.textContent = leftover;
        return { keep: keep, rest: rest };
      }
      function appendWithBreak(node, queue, qi) {
        var limit = pageLimit();
        cur.appendChild(node);
        if (cur.scrollHeight <= limit) return qi;
        cur.removeChild(node);
        if (isPara(node) && cur.childNodes.length > 0) {
          var split = splitParaToFit(node, limit);
          if (split && split.keep) {
            if (split.rest) queue.splice(qi + 1, 0, split.rest);
            pages.push(cur);
            cur = document.createElement("div");
            host.appendChild(cur);
            return qi;
          }
        }
        if (cur.childNodes.length > 0) {
          pages.push(cur);
          cur = document.createElement("div");
          host.appendChild(cur);
        }
        cur.appendChild(node);
        return qi;
      }
      /* Probe : une seule page (corps + signature) ? */
      var probe = document.createElement("div");
      host.appendChild(probe);
      for (var p0 = 0; p0 < contentNodes.length; p0++) probe.appendChild(contentNodes[p0].cloneNode(true));
      if (sigNode) probe.appendChild(sigNode.cloneNode(true));
      var fitsOnePage = probe.scrollHeight <= maxHFirstSingle;
      host.removeChild(probe);
      if (fitsOnePage) {
        maxHFirst = maxHFirstSingle;
        for (var o = 0; o < contentNodes.length; o++) cur.appendChild(contentNodes[o]);
        if (sigNode) cur.appendChild(sigNode);
        pages.push(cur);
      } else {
        maxHFirst = maxHFirstMulti;
        /* Multi-pages : remplir page 1 entièrement, signature en fin avec le reste. */
        for (var i = 0; i < contentNodes.length; i++) {
          i = appendWithBreak(contentNodes[i], contentNodes, i);
        }
        if (sigNode) {
          var lim = pageLimit();
          cur.appendChild(sigNode);
          if (cur.scrollHeight > lim) {
            cur.removeChild(sigNode);
            var carry = [sigNode];
            /*
             * Ne jamais retirer le dernier paragraphe de la page 1
             * (ça ouvrait un grand blanc). Emporter un paragraphe seulement
             * à partir de la page 2 pour éviter une orpheline trop sèche.
             */
            if (pages.length > 0 && cur.lastChild && !isHeaderish(cur.lastChild)) {
              carry.unshift(cur.removeChild(cur.lastChild));
            }
            if (cur.childNodes.length > 0) {
              pages.push(cur);
              cur = document.createElement("div");
              host.appendChild(cur);
            }
            for (var c = 0; c < carry.length; c++) cur.appendChild(carry[c]);
          }
        }
        if (cur.childNodes.length > 0) pages.push(cur);
        while (pages.length > 1 && onlySignature(pages[pages.length - 1])) {
          /* Garder le cachet en page 2 plutôt que regonfler/vider la page 1. */
          if (pages.length === 2) break;
          var orphan = pages.pop();
          var prev = pages[pages.length - 1];
          while (orphan.firstChild) prev.appendChild(orphan.firstChild);
        }
      }
      /* Si une page dépasse encore, reporter le dernier bloc au lieu de le couper. */
      for (var rp = 0; rp < pages.length; rp++) {
        var limR = rp === 0 ? maxHFirst : maxHCont;
        var guard = 0;
        while (pages[rp].scrollHeight > limR && pages[rp].childNodes.length > 1 && guard < 40) {
          guard++;
          var moved = pages[rp].removeChild(pages[rp].lastChild);
          if (!pages[rp + 1]) {
            pages[rp + 1] = document.createElement("div");
            host.appendChild(pages[rp + 1]);
          }
          pages[rp + 1].insertBefore(moved, pages[rp + 1].firstChild);
        }
      }
      if (pages.length === 0) pages.push(document.createElement("div"));
      var total = pages.length;
      for (var p = 0; p < total; p++) {
        var sheet = document.createElement("div");
        if (p === 0) {
          sheet.className = total > 1 ? "sheet first multipage" : "sheet first single";
        } else {
          sheet.className = "sheet cont";
        }
        var inner = document.createElement("div");
        inner.className = "sheet-inner";
        inner.appendChild(pages[p]);
        sheet.appendChild(inner);
        if (total > 1) {
          var num = document.createElement("div");
          num.className = "page-num";
          num.textContent = (p + 1) + "/" + total;
          sheet.appendChild(num);
        }
        pagesRoot.appendChild(sheet);
      }
      host.parentNode && host.parentNode.removeChild(host);
      source.parentNode && source.parentNode.removeChild(source);
    } catch (err) {
      showSourceFallback();
    }
  })();
  </script>
</body>
</html>`;
}

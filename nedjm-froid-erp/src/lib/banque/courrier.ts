import { COMPANY_LETTERHEAD_PATH } from "@/lib/hr/company-letterhead";

export type BanqueCourrierDirection = "OUT" | "IN";
export type BanqueCourrierStatus = "DRAFT" | "SENT" | "RECEIVED" | "ARCHIVED";

export type BanqueCourrier = {
  id: string;
  direction: BanqueCourrierDirection;
  account_id: string | null;
  account_name: string | null;
  ref_no: string | null;
  doc_date: string;
  subject: string;
  body_text: string;
  scan_url: string | null;
  scan_name: string;
  status: BanqueCourrierStatus;
  created_at: string;
  updated_at: string;
};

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

/** Plain text → HTML. Lines with « | » become tables; numbers use tabular figures. */
export function courrierBodyToHtml(bodyText: string): string {
  const raw = String(bodyText ?? "").replace(/\r\n/g, "\n").trim();
  if (!raw) return `<p class="empty">—</p>`;

  const blocks = raw.split(/\n{2,}/);
  const parts: string[] = [];

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const nonEmpty = lines.filter((l) => l.trim().length > 0);
    const looksLikeTable =
      nonEmpty.length >= 2 && nonEmpty.every((l) => (l.match(/\|/g) ?? []).length >= 1);

    if (looksLikeTable) {
      const rows = nonEmpty.map((line) => {
        const cells = line.split("|").map((c) => c.trim());
        const trimmed =
          cells[0] === "" && cells[cells.length - 1] === ""
            ? cells.slice(1, -1)
            : cells;
        return `<tr>${trimmed.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`;
      });
      parts.push(`<table class="courrier-table"><tbody>${rows.join("")}</tbody></table>`);
      continue;
    }

    const htmlLines = lines
      .map((l) => (l.trim() === "" ? "<br>" : escapeHtml(l)))
      .join("<br>");
    parts.push(`<p>${htmlLines}</p>`);
  }

  return parts.join("\n");
}

export function renderBanqueCourrierSortantHtml(input: {
  letterheadUrl?: string;
  refNo: string;
  docDate: string;
  subject: string;
  bodyText: string;
  bankName?: string | null;
  origin?: string;
}): string {
  const origin = input.origin ?? "";
  const letterhead =
    input.letterheadUrl?.trim() ||
    `${origin}${COMPANY_LETTERHEAD_PATH}`;
  const subject = escapeHtml(input.subject.trim() || "Sans objet");
  const bank = (input.bankName ?? "").trim();
  const body = courrierBodyToHtml(input.bodyText);
  const dateFr = formatDateFrLong(input.docDate);
  const ref = escapeHtml(input.refNo);

  return `<!DOCTYPE html>
<html lang="fr" dir="ltr">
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
      font-family: "Segoe UI", Tahoma, "Noto Naskh Arabic", "Traditional Arabic", Arial, sans-serif;
      font-size: 12.5pt;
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
    }
    .meta {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 14px;
      font-size: 11.5pt;
    }
    .meta strong { font-weight: 700; }
    .bank {
      margin: 0 0 10px;
      font-size: 11.5pt;
      color: #1e3a5f;
      font-weight: 700;
    }
    .subject {
      margin: 0 0 16px;
      font-size: 13pt;
      font-weight: 800;
    }
    .subject span { font-weight: 600; }
    .body p { margin: 0 0 10px; text-align: justify; }
    .body p.empty { color: #94a3b8; }
    .courrier-table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0 14px;
      font-size: 11pt;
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
        <div>N° <strong>${ref}</strong></div>
        <div>Date : <strong>${escapeHtml(dateFr)}</strong></div>
      </div>
      ${bank ? `<div class="bank">${escapeHtml(bank)}</div>` : ""}
      <div class="subject">Objet : <span>${subject}</span></div>
      <div class="body">${body}</div>
    </div>
  </div>
</body>
</html>`;
}

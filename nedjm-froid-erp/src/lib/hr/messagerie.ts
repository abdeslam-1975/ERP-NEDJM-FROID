export const DM_BUCKET = "hr-messages";
export const DM_MAX_BYTES = 10 * 1024 * 1024;
export const DM_MAX_BODY = 4000;
export const DM_PAGE = 80;

export const DM_MIME = ["application/pdf", "image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type DmMime = (typeof DM_MIME)[number];

export type DmStatus = "sent" | "delivered" | "read";

export type DmPerson = {
  id: string;
  full_name: string;
  role_label: string;
};

export type DmThread = {
  id: string;
  peer_id: string;
  peer_name: string;
  peer_role: string;
  peer_active: boolean;
  last_body: string | null;
  last_at: string | null;
  last_sender: string | null;
  last_delivered_at: string | null;
  last_read_at: string | null;
  last_has_file: boolean;
  unread: number;
};

export type DmMessage = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  delivered_at: string | null;
  read_at: string | null;
  attachment_name: string | null;
  attachment_mime: string | null;
  attachment_size: number | null;
};

export type DmPulse = {
  unread: number;
  latest: {
    id: string;
    thread_id: string;
    sender_name: string;
    preview: string;
    created_at: string;
  } | null;
};

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN_RE = /[A-Za-z\u00C0-\u024F]/;

/** Arabic-majority text reads right to left; otherwise left to right. */
export function textDirection(text: string): "rtl" | "ltr" {
  let arabic = 0;
  let latin = 0;
  for (const ch of text) {
    if (ARABIC_RE.test(ch)) arabic += 1;
    else if (LATIN_RE.test(ch)) latin += 1;
  }
  if (arabic === 0) return "ltr";
  return arabic >= latin ? "rtl" : "ltr";
}

export function messageStatus(deliveredAt: string | null, readAt: string | null): DmStatus {
  if (readAt) return "read";
  if (deliveredAt) return "delivered";
  return "sent";
}

export function statusLabel(status: DmStatus): string {
  if (status === "read") return "Lu";
  if (status === "delivered") return "Remis";
  return "Envoyé";
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "");
  return letters.join("") || "NF";
}

export function extensionFor(mime: DmMime): string {
  if (mime === "application/pdf") return "pdf";
  if (mime === "image/png") return "png";
  if (mime === "image/webp") return "webp";
  if (mime === "image/gif") return "gif";
  return "jpg";
}

/** Detects PDF and images from the file signature, independent of the declared type. */
export function sniffMime(bytes: Uint8Array): DmMime | null {
  if (bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return "application/pdf";
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return "image/gif";
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function safeFileName(name: string, mime: DmMime): string {
  const cleaned = name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").trim().slice(0, 160);
  return cleaned || `piece.${extensionFor(mime)}`;
}

export function attachmentHref(messageId: string): string {
  return `/api/rh/messagerie/fichier?id=${encodeURIComponent(messageId)}`;
}

export function previewOf(body: string | null, hasFile: boolean): string {
  const text = (body ?? "").trim();
  if (text) return text;
  if (hasFile) return "Pièce jointe";
  return "Conversation ouverte";
}

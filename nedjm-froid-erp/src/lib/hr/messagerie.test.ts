import { describe, expect, it } from "vitest";
import { initialsOf, messageStatus, previewOf, safeFileName, sniffMime, statusLabel, textDirection } from "@/lib/hr/messagerie";

describe("messagerie", () => {
  it("maps WhatsApp-style receipts", () => {
    expect(messageStatus(null, null)).toBe("sent");
    expect(messageStatus("2026-12-13T10:00:00Z", null)).toBe("delivered");
    expect(messageStatus("2026-12-13T10:00:00Z", "2026-12-13T10:01:00Z")).toBe("read");
    expect(statusLabel("sent")).toBe("Envoyé");
    expect(statusLabel("delivered")).toBe("Remis");
    expect(statusLabel("read")).toBe("Lu");
  });

  it("recognises PDF and image signatures", () => {
    expect(sniffMime(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d]))).toBe("application/pdf");
    expect(sniffMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffMime(Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe("image/gif");
    expect(sniffMime(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffMime(Uint8Array.from([0x00, 0x01, 0x02, 0x03]))).toBeNull();
  });

  it("reads Arabic messages right to left, including mixed Latin names", () => {
    expect(textDirection("إلى التطبيق، وترغب في تجربتها مبدئياً من (Messagerie interne)")).toBe("rtl");
    expect(textDirection("Bonjour, le dossier est prêt.")).toBe("ltr");
    expect(textDirection("PDF 2026")).toBe("ltr");
    expect(textDirection("")).toBe("ltr");
  });

  it("builds initials, previews and safe names", () => {
    expect(initialsOf("Amina Benali")).toBe("AB");
    expect(previewOf("  Bonjour  ", false)).toBe("Bonjour");
    expect(previewOf("", true)).toBe("Pièce jointe");
    expect(safeFileName("../secret.pdf", "application/pdf")).toBe(".. secret.pdf");
  });
});

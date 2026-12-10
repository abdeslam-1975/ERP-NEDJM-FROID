import { describe, expect, it } from "vitest";
import {
  courrierBodyToHtml,
  detectTextDir,
  renderBanqueCourrierSortantHtml,
} from "./courrier";

describe("banque courrier body / print", () => {
  it("detects Arabic as rtl and French as ltr", () => {
    expect(detectTextDir("السيد المدير، تحية طيبة")).toBe("rtl");
    expect(detectTextDir("Madame, Monsieur,")).toBe("ltr");
  });

  it("turns pipe rows into a table", () => {
    const html = courrierBodyToHtml("Colonne A | Colonne B\n10 000,00 | 20\n");
    expect(html).toContain('<table class="courrier-table"');
    expect(html).toContain("<td dir=\"ltr\">Colonne A</td>");
    expect(html).toContain("<td dir=\"ltr\">10 000,00</td>");
  });

  it("escapes HTML in paragraphs", () => {
    const html = courrierBodyToHtml("Attention <script>");
    expect(html).toContain("Attention &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("embeds letterhead and outgoing number (LTR)", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0007/26",
      docDate: "2026-12-09",
      subject: "Demande de relevé",
      bodyText: "Madame, Monsieur,\n\nVeuillez trouver ci-joint.",
      bankName: "BEA HMD 033",
    });
    expect(html).toContain('dir="ltr"');
    expect(html).toContain("/hr-letterhead.png");
    expect(html).toContain("0007/26");
    expect(html).toContain("09/12/2026");
    expect(html).toContain("BEA HMD 033");
    expect(html).toContain("Demande de relevé");
  });

  it("prints Arabic body as rtl", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0008/26",
      docDate: "2026-12-09",
      subject: "طلب كشف حساب",
      bodyText: "السيد المدير المحترم،\n\nتحية طيبة وبعد،",
      bankName: "BEA HMD 033",
    });
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("الموضوع");
    expect(html).toContain('dir="rtl"');
  });
});

import { describe, expect, it } from "vitest";
import {
  courrierBodyToHtml,
  courrierUiLabels,
  detectTextDir,
  langToDir,
  parseBanqueCourrierLang,
  renderBanqueCourrierSortantHtml,
} from "./courrier";

describe("banque courrier body / print", () => {
  it("detects Arabic as rtl and French as ltr", () => {
    expect(detectTextDir("السيد المدير، تحية طيبة")).toBe("rtl");
    expect(detectTextDir("Madame, Monsieur,")).toBe("ltr");
    expect(langToDir("ar")).toBe("rtl");
    expect(langToDir("fr")).toBe("ltr");
    expect(parseBanqueCourrierLang("ar")).toBe("ar");
    expect(parseBanqueCourrierLang("fr")).toBe("fr");
    expect(parseBanqueCourrierLang(null)).toBe("fr");
  });

  it("switches labels by language", () => {
    expect(courrierUiLabels("fr").subjectRequired).toBe("Objet *");
    expect(courrierUiLabels("ar").subjectRequired).toBe("الموضوع *");
    expect(courrierUiLabels("fr").subjectMissing).toBe("Objet requis.");
    expect(courrierUiLabels("ar").subjectMissing).toBe("الموضوع مطلوب.");
  });

  it("turns pipe rows into a table", () => {
    const html = courrierBodyToHtml("Colonne A | Colonne B\n10 000,00 | 20\n");
    expect(html).toContain('<table class="courrier-table"');
    expect(html).toContain('<td dir="ltr">Colonne A</td>');
    expect(html).toContain('<td dir="ltr">10 000,00</td>');
  });

  it("escapes HTML in paragraphs", () => {
    const html = courrierBodyToHtml("Attention <script>");
    expect(html).toContain("Attention &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("makes each line an indented paragraph", () => {
    const html = courrierBodyToHtml("Premier paragraphe.\nDeuxième paragraphe.");
    expect(html).toContain('class="para"');
    expect(html).toContain("Premier paragraphe.");
    expect(html).toContain("Deuxième paragraphe.");
    expect(html.match(/class="para"/g)?.length).toBe(2);
  });

  it("embeds letterhead and outgoing number (LTR)", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0007/26",
      docDate: "2026-12-09",
      subject: "Demande de relevé",
      bodyText: "Madame, Monsieur,\n\nVeuillez trouver ci-joint.",
      bankName: "BEA HMD 033",
      lang: "fr",
    });
    expect(html).toContain('lang="fr"');
    expect(html).toContain('dir="ltr"');
    expect(html).toContain("/hr-letterhead.png");
    expect(html).toContain("0007/26");
    expect(html).toContain("09/12/2026");
    expect(html).toContain("BEA HMD 033");
    expect(html).toContain("Objet");
    expect(html).toContain("Demande de relevé");
    expect(html).toContain('"Times New Roman"');
    expect(html).toContain("font-size: 14pt");
    expect(html).toContain("text-indent: 1.25cm");
  });

  it("prints Arabic body as rtl when lang=ar", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0008/26",
      docDate: "2026-12-09",
      subject: "طلب كشف حساب",
      bodyText: "السيد المدير المحترم،\n\nتحية طيبة وبعد،",
      bankName: "BEA HMD 033",
      lang: "ar",
    });
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("الموضوع");
    expect(html).toContain("الرقم");
    expect(html).toContain("التاريخ");
  });

  it("keeps French labels when lang=fr even with Arabic body", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0009/26",
      docDate: "2026-12-09",
      subject: "Objet test",
      bodyText: "نص عربي",
      lang: "fr",
    });
    expect(html).toContain('lang="fr"');
    expect(html).toContain("Objet");
    expect(html).not.toContain("الموضوع");
  });
});

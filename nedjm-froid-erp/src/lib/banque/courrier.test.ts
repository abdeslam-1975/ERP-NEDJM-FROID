import { describe, expect, it } from "vitest";
import {
  courrierBodyToHtml,
  courrierUiLabels,
  defaultSalutation,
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
    expect(courrierUiLabels("fr").envoiLabel).toBe("Envoi N°");
    expect(courrierUiLabels("fr").listOut).toBe("Correspondances départ");
    expect(courrierUiLabels("fr").listIn).toBe("Correspondances arrivée");
    expect(courrierUiLabels("fr").formNewOut).toBe("Nouveau départ");
    expect(courrierUiLabels("fr").formNewIn).toBe("Nouvelle arrivée (scan)");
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

  it("does not show literal &#39; for apostrophes already entity-encoded", () => {
    const html = courrierBodyToHtml("l&#39;expression de notre considération");
    expect(html).toContain("l'expression");
    expect(html).not.toContain("&#39;");
    expect(html).not.toContain("&amp;#39;");
  });

  it("uses blank line for new indented paragraphs", () => {
    const html = courrierBodyToHtml("Premier paragraphe.\n\nDeuxième paragraphe.");
    expect(html).toContain('class="para"');
    expect(html.match(/class="para"/g)?.length).toBe(2);
    const single = courrierBodyToHtml("Ligne A\nLigne B");
    expect(single.match(/class="para"/g)?.length).toBe(1);
    expect(single).toContain("Ligne A<br>Ligne B");
  });

  it("prints formal French letterhead layout", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "001/NF-B-ADM-HMD/2026",
      docDate: "2026-01-01",
      subject: "Caution de soumission.",
      bodyText: "Par la présente, nous vous prions de bien vouloir.",
      place: "Hassi Messaoud",
      recipientTitle: "Monsieur le directeur de",
      recipientOrg: "La Banque El Baraka",
      recipientCity: "Sétif",
      accountRef: "00600401303024158441",
      salutation: "Monsieur ;",
      lang: "fr",
    });
    expect(html).toContain("Hassi Messaoud le : 01/01/2026");
    expect(html).toContain("Monsieur le directeur de");
    expect(html).toContain("La Banque El Baraka");
    expect(html).toContain("Sétif");
    expect(html).toContain("Envoi N°");
    expect(html).toContain("001/NF-B-ADM-HMD/2026");
    expect(html).toContain("Objet");
    expect(html).toContain("Réf : Compte N°");
    expect(html).toContain("00600401303024158441");
    expect(html).toContain("Monsieur ;");
    expect(html).toContain('"Times New Roman"');
    expect(html).toContain("font-size: 14pt");
    expect(html).toContain("line-height: 1.28");
    expect(html).toContain("text-indent: 1.25cm");
    expect(html).toContain(".lieu {");
    expect(html).toContain("font-weight: 700");
    expect(html).toContain(".page-num");
    expect(html).toContain("lineSafe");
    expect(html).toContain(".sheet-inner p.para");
    expect(html).toContain("header-right");
    expect(html).toContain("Cachet et signature");
    expect(html).toContain('id="pages"');
    expect(html).toContain("onlySignature");
    expect(html).toContain("removeChild(child.firstChild)");
    expect(html).not.toContain("while (child.firstChild) nodes.push(child.firstChild);");
    expect(html).toContain("sheet first multipage");
    expect(html).toContain("sheet first single");
    expect(html).toContain(".sheet.first");
    expect(html).toContain(".sheet.cont .sheet-inner");
    expect(html).toContain("fitsOnePage");
    expect(html).toContain("splitParaToFit");
    expect(html).not.toContain("sigReserveFirst");
    expect(html).toContain("min-height: 34mm");
    expect(html).toContain("height: 34mm");
    expect(html).toContain("maxHFirstMulti");
    expect(html).toContain("if (total > 1)");
    expect(html).toContain(".sheet.first.multipage .page-num { bottom: 30mm; }");
    expect(html).toContain(".sheet.first.multipage .sheet-inner { bottom: 36mm; }");
    expect(html).toContain(".sheet.cont .sheet-inner");
    expect(html).toContain("bottom: 30mm");
    expect(html).toContain("margin: 0 0 20px");
    expect(html).toContain("margin: 0 0 12px");
    expect(html).toContain("top: 36mm");
    expect(defaultSalutation("fr", "Madame La directrice de")).toBe("Madame,");
  });

  it("prints Arabic body as rtl when lang=ar", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "002/NF-B-ADM-HMD/2026",
      docDate: "2026-12-09",
      subject: "طلب كشف حساب",
      bodyText: "تحية طيبة وبعد،",
      place: "حاسي مسعود",
      recipientTitle: "السيد مدير",
      recipientOrg: "بنك البركة",
      recipientCity: "سطيف",
      accountRef: "00600401303024158441",
      lang: "ar",
    });
    expect(html).toContain('lang="ar"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain("الموضوع");
    expect(html).toContain("رقم الإرسال");
  });
});

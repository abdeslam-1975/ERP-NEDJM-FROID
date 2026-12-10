import { describe, expect, it } from "vitest";
import { courrierBodyToHtml, renderBanqueCourrierSortantHtml } from "./courrier";

describe("banque courrier body / print", () => {
  it("turns pipe rows into a table", () => {
    const html = courrierBodyToHtml("Colonne A | Colonne B\n10 000,00 | 20\n");
    expect(html).toContain('<table class="courrier-table">');
    expect(html).toContain("<td>Colonne A</td>");
    expect(html).toContain("<td>10 000,00</td>");
  });

  it("escapes HTML in paragraphs", () => {
    const html = courrierBodyToHtml("Attention <script>");
    expect(html).toContain("Attention &lt;script&gt;");
    expect(html).not.toContain("<script>");
  });

  it("embeds letterhead and outgoing number", () => {
    const html = renderBanqueCourrierSortantHtml({
      letterheadUrl: "/hr-letterhead.png",
      refNo: "0007/26",
      docDate: "2026-12-09",
      subject: "Demande de relevé",
      bodyText: "Madame, Monsieur,\n\nVeuillez trouver ci-joint.",
      bankName: "BEA HMD 033",
    });
    expect(html).toContain("/hr-letterhead.png");
    expect(html).toContain("0007/26");
    expect(html).toContain("09/12/2026");
    expect(html).toContain("BEA HMD 033");
    expect(html).toContain("Demande de relevé");
  });
});

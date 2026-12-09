import { describe, expect, it } from "vitest";
import { LABOR_LAW_EMAIL, laborLawMessage, parseStatuteArticles, parseStatuteUpdates } from "@/lib/rules/statute-texts";

describe("labour law notices", () => {
  it("addresses the HR mailbox and withholds any effect before ratification", () => {
    expect(LABOR_LAW_EMAIL).toBe("chahinaz@nedjm-froid.com");
    const mail = laborLawMessage([
      {
        title: "Loi de finances pour 2026",
        url: "https://www.joradp.dz/JO2000/2026/001/F_Page.htm",
        keywords: ["loi de finances", "travail"],
      },
    ]);
    expect(mail.subject).toContain("إشعار بتحديث قانون");
    expect(mail.text).toContain("صدر تحديث");
    expect(mail.text).toContain("Loi de finances pour 2026");
    expect(mail.text).toContain("loi de finances، travail");
    expect(mail.text).toContain("https://www.joradp.dz/JO2000/2026/001/F_Page.htm");
    expect(mail.text).toContain("لا أثر على الأجور");
  });

  it("keeps an official article and drops a row without a wording", () => {
    const articles = parseStatuteArticles([
      { id: "a", code: "L9011-75", instrument: "Loi 90-11", reference: "Loi n° 90-11", article: "75", body: "Texte.", source_url: null, wording: "OFFICIAL" },
      { id: "b", wording: "NOTE" },
    ]);
    expect(articles).toHaveLength(1);
    expect(articles[0]?.article).toBe("75");
    const updates = parseStatuteUpdates([{ id: "u", title: "", url: "https://joradp.dz/a", keywords: ["travail"], status: "PENDING", consulted_at: null, ratified_at: null, created_at: "2026-12-09" }]);
    expect(updates[0]?.title).toBe("https://joradp.dz/a");
    expect(parseStatuteUpdates([{ id: "u", status: "MAYBE" }])).toEqual([]);
  });
});

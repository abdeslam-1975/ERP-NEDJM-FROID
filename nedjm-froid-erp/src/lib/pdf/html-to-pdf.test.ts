import { describe, expect, it } from "vitest";
import { htmlToPdf, withPdfTimeout } from "@/lib/pdf/html-to-pdf";

describe("withPdfTimeout", () => {
  it("returns the result when the step finishes in time", async () => {
    await expect(withPdfTimeout(Promise.resolve("ok"), 200, "expiré")).resolves.toBe("ok");
  });

  it("rejects when the step never finishes", async () => {
    const started = Date.now();
    await expect(withPdfTimeout(new Promise(() => undefined), 40, "expiré")).rejects.toThrow("expiré");
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe("htmlToPdf", () => {
  it("prints a fiche page without waiting forever for fonts", async () => {
    const pdf = await htmlToPdf(
      `<!doctype html><html><head><style>@font-face{font-family:Missing;src:url("https://127.0.0.1:9/missing.woff2")}</style></head><body style="font-family:Missing">Fiche</body></html>`,
    );
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }, 60_000);

  it("prints a page that loads the fiche fonts and letterhead", async () => {
    const html = `<!doctype html><html><head>
      <style>
        @font-face { font-family: "IBM Plex Sans"; src: url("/fonts/om/ibm-plex-sans-latin.woff2") format("woff2"); }
        @font-face { font-family: "Noto Naskh Arabic"; src: url("/fonts/om/noto-naskh-arabic-700.woff2") format("woff2"); }
        body { font-family: "IBM Plex Sans", "Noto Naskh Arabic", sans-serif; }
      </style>
    </head><body>
      <img src="/hr-letterhead.png" alt="">
      <p>Fiche de renseignements بطاقة المعلومات</p>
    </body></html>`;
    const pdf = await htmlToPdf(html, { baseUrl: "https://nedjm-froid-erp.vercel.app" });
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect(pdf.length).toBeGreaterThan(10_000);
  }, 60_000);
});

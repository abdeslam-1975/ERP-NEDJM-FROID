import { existsSync } from "node:fs";
import chromium from "@sparticuz/chromium";
import puppeteer, { type Browser } from "puppeteer-core";

export type PdfAsset = { body: Buffer; contentType: string };

export type PdfOptions = { baseUrl?: string; resolve?: (url: URL) => Promise<PdfAsset | null> };

const LOCAL_BROWSERS = [
  process.env.CHROME_PATH,
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
];

const LAUNCH_MS = 45_000;
const FONTS_MS = 8_000;
const PDF_MS = 30_000;
const CLOSE_MS = 5_000;

/** Stops waiting when a PDF step never finishes, so the save can return. */
export function withPdfTimeout<T>(work: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

async function launch(): Promise<Browser> {
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return puppeteer.launch({
      args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }),
      executablePath: await chromium.executablePath(),
      headless: "shell",
    });
  }
  const executablePath = LOCAL_BROWSERS.find((path) => path && existsSync(path));
  if (!executablePath) throw new Error("Navigateur introuvable pour générer le PDF (variable CHROME_PATH).");
  return puppeteer.launch({ executablePath, headless: true });
}

function withBase(html: string, baseUrl: string) {
  if (!baseUrl || /<base\s/i.test(html)) return html;
  const tag = `<base href="${baseUrl.replace(/"/g, "&quot;").replace(/\/?$/, "/")}">`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (head) => `${head}${tag}`) : `${tag}${html}`;
}

async function closeQuietly(close: () => Promise<void>) {
  try {
    await withPdfTimeout(close(), CLOSE_MS, "Fermeture du PDF expirée.");
  } catch {
    // The save must still return if the browser does not close.
  }
}

async function renderPdf(browser: Browser, html: string, options: PdfOptions): Promise<Buffer> {
  const page = await browser.newPage();
  try {
    const { resolve } = options;
    if (resolve) {
      await page.setRequestInterception(true);
      page.on("request", (request) => {
        void (async () => {
          let asset: PdfAsset | null = null;
          try {
            asset = await resolve(new URL(request.url()));
          } catch {
            asset = null;
          }
          if (asset) await request.respond({ status: 200, contentType: asset.contentType, body: asset.body });
          else await request.continue();
        })().catch(() => undefined);
      });
    }
    await page.setContent(withBase(html, options.baseUrl ?? ""), { waitUntil: "load", timeout: 30_000 });
    await page.evaluate((limit) => {
      return Promise.race([
        document.fonts.ready.then(() => undefined),
        new Promise<void>((done) => setTimeout(done, limit)),
      ]);
    }, FONTS_MS);
    return Buffer.from(
      await withPdfTimeout(
        page.pdf({ printBackground: true, preferCSSPageSize: true, format: "A4" }),
        PDF_MS,
        "Génération du PDF expirée.",
      ),
    );
  } finally {
    await closeQuietly(() => page.close());
  }
}

/**
 * Prints standalone HTML documents to PDF with the browser engine, exactly as « Imprimer » does
 * (the document's @page size and margins, backgrounds, web fonts loaded first).
 * `resolve` serves the assets the headless page cannot fetch itself (private files behind the session).
 * One browser serves every `render` call made inside `work`.
 */
export async function withPdfRenderer<T>(
  options: PdfOptions,
  work: (render: (html: string) => Promise<Buffer>) => Promise<T>,
): Promise<T> {
  const browser = await withPdfTimeout(launch(), LAUNCH_MS, "Ouverture du navigateur PDF expirée.");
  try {
    return await work((html) => renderPdf(browser, html, options));
  } finally {
    await closeQuietly(() => browser.close());
  }
}

export function htmlToPdf(html: string, options: PdfOptions = {}): Promise<Buffer> {
  return withPdfRenderer(options, (render) => render(html));
}

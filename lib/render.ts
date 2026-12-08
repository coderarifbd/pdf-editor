import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";
import { PDFDocument } from "pdf-lib";

const EDGE_CANDIDATES = [
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
];

function fileHref(filePath: string): string {
  return pathToFileURL(filePath).href;
}

export function prepareOrderHtml(html: string, fileUrls = true): string {
  const root = process.cwd();
  let css = readFileSync(path.join(root, "templates", "order.css"), "utf8");
  if (fileUrls) {
    const fontMap: Record<string, string> = {
      "/api/system-font/GARA.TTF": "C:/Windows/Fonts/GARA.TTF",
      "/api/system-font/GARABD.TTF": "C:/Windows/Fonts/GARABD.TTF",
      "/api/system-font/GARAIT.TTF": "C:/Windows/Fonts/GARAIT.TTF",
      "/api/system-font/arial.ttf": "C:/Windows/Fonts/arial.ttf",
      "/fonts/LiberationSans-Regular.ttf": path.join(
        root,
        "public/fonts/LiberationSans-Regular.ttf",
      ),
    };
    for (const [from, to] of Object.entries(fontMap)) {
      css = css.replaceAll(from, fileHref(to));
    }
    css = css.replaceAll(
      "/assets/stamps/gpo.png",
      fileHref(path.join(root, "public/assets/stamps/gpo.png")),
    );
  }
  let prepared = html.replace(
    '<link rel="stylesheet" href="order.css" />',
    `<style>\n${css}\n</style>`,
  );
  if (fileUrls) {
    prepared = prepared.replaceAll(
      "/assets/signatures/roy-k-altman.png",
      fileHref(path.join(root, "public/assets/signatures/roy-k-altman.png")),
    );
    prepared = prepared.replaceAll(
      "/assets/stamps/gpo.png",
      fileHref(path.join(root, "public/assets/stamps/gpo.png")),
    );
  }
  return prepared;
}

async function printHtml(html: string): Promise<Uint8Array> {
  const directory = mkdtempSync(path.join(tmpdir(), "order-"));
  const file = path.join(directory, "order.html");
  writeFileSync(file, html);
  const executablePath = EDGE_CANDIDATES.find((candidate) => existsSync(candidate));
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
  });
  try {
    const page = await browser.newPage();
    await page.goto(fileHref(file), { waitUntil: "networkidle0" });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "0", right: "0", bottom: "0", left: "0" },
    });
    return pdf;
  } finally {
    await browser.close();
    rmSync(directory, { recursive: true, force: true });
  }
}

async function flatten(pdfBytes: Uint8Array): Promise<Uint8Array> {
  const source = await PDFDocument.load(pdfBytes);
  const flattened = await PDFDocument.create();
  const pages = await flattened.copyPages(source, source.getPageIndices());
  for (const page of pages) {
    flattened.addPage(page);
  }
  return flattened.save();
}

/** The stamp sits in the bottom margin, which CSS fragmentation will not paint. */
async function placeGpoStamp(pdfBytes: Uint8Array, html: string): Promise<Uint8Array> {
  if (!html.includes('class="gpo')) return pdfBytes;
  const document = await PDFDocument.load(pdfBytes);
  const png = await document.embedPng(
    readFileSync(path.join(process.cwd(), "public/assets/stamps/gpo.png")),
  );
  const targets = html.includes('class="gpo all"') ? document.getPages() : [document.getPage(0)];
  for (const page of targets) {
    page.drawImage(png, { x: 35.5, y: 5.5, width: 65.25, height: 33.5 });
  }
  return document.save();
}

/** Two-pass render so the CM/ECF header can say Page N of Total. */
export async function renderOrderPdf(
  html: string,
  ecfPrefix = 'Case 0:21-cv-62079-RKA\u00a0\u00a0\u00a0Document 39\u00a0\u00a0\u00a0Entered on FLSD Docket 07/07/2022\u00a0\u00a0\u00a0Page ',
): Promise<Uint8Array> {
  const prepared = prepareOrderHtml(html).replaceAll("{{ecfPrefix}}", ecfPrefix);
  const probe = await printHtml(prepared.replaceAll("{{pageTotal}}", "??"));
  const counted = await PDFDocument.load(probe);
  const total = String(counted.getPageCount());
  const finalPass = await printHtml(prepared.replaceAll("{{pageTotal}}", total));
  return placeGpoStamp(await flatten(finalPass), prepared);
}

export function readStaticOrderHtml(): string {
  return readFileSync(path.join(process.cwd(), "templates", "order.html"), "utf8");
}

/** Screen preview. Page totals stay symbolic; the PDF path fills them in a second pass. */
export function previewOrderHtml(html: string, ecfPrefix: string): string {
  const prepared = prepareOrderHtml(html, false)
    .replaceAll("{{ecfPrefix}}", ecfPrefix)
    .replaceAll("{{pageTotal}}", "total");
  const banner = `<div style="margin:0;padding:8px 12px;font-family:Arial,sans-serif;font-size:13px;line-height:16px;color:#0000ff;white-space:nowrap;text-align:center">${escapeHtml(ecfPrefix)}1 of total</div>`;
  return prepared.replace("<body>", `<body>${banner}`);
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

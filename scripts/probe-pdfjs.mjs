import { readFileSync } from "node:fs";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const data = new Uint8Array(
  readFileSync(
    "c:/Users/ARIFUL ISLAM/.cursor/projects/f-Velos-Hub-PDF-generator/attachments/73cebce3-9956-4c0d-96d5-e96fa9548742/USCOURTS-cand-5_23-cv-05923-0.pdf",
  ),
);
const pdf = await getDocument({ data, disableWorker: true, useSystemFonts: true }).promise;
const page = await pdf.getPage(1);
const content = await page.getTextContent();
const styles = content.styles;
console.log("styles", JSON.stringify(styles, null, 2).slice(0, 1500));
const items = content.items.filter((item) => "str" in item && item.str.trim().length > 6).slice(0, 6);
for (const item of items) {
  if (!("str" in item)) continue;
  console.log(JSON.stringify({
    str: item.str.slice(0, 60),
    fontName: item.fontName,
    width: item.width,
    height: item.height,
    transform: item.transform.map((n) => Math.round(n * 10) / 10),
  }));
}

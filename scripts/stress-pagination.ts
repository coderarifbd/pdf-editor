import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import { compileOrder } from "../lib/compile-order";
import { documentSchema, type JudgmentDocument } from "../lib/schema";
import { renderOrderPdf } from "../lib/render";

const root = process.cwd();
const raw = documentSchema.parse(JSON.parse(readFileSync(path.join(root, "test", "reference-data.json"), "utf8")));

function withoutMarkup(document: JudgmentDocument): JudgmentDocument {
  return { ...document, bodyHtml: "" };
}

const cases: Array<[string, JudgmentDocument]> = [
  [
    "zero-rows",
    withoutMarkup({
      ...raw,
      scheduleA: { ...raw.scheduleA!, rows: [] },
      scheduleB: { ...raw.scheduleB!, rows: [] },
    }),
  ],
  [
    "two-hundred-rows",
    withoutMarkup({
      ...raw,
      scheduleA: {
        ...raw.scheduleA!,
        rows: Array.from({ length: 200 }, (_, index) => [String(index + 1), `domain${index}.example`]),
      },
    }),
  ],
  [
    "twenty-clauses",
    withoutMarkup({
      ...raw,
      orderedClauses: Array.from({ length: 20 }, (_, index) => ({
        id: `stress-${index}`,
        level: "1" as const,
        content: `Ruling ${index + 1} is GRANTED and the related request is not DENIED.`,
        isUnderlined: false,
      })),
    }),
  ],
  [
    "long-paragraph",
    withoutMarkup({
      ...raw,
      orderedClauses: [],
      orderBody: {
        paragraphs: [
          {
            type: "paragraph" as const,
            content: "The Court has reviewed the record. ".repeat(400),
          },
        ],
      },
    }),
  ],
];

mkdirSync(path.join(root, "output"), { recursive: true });

async function main() {
  for (const [name, document] of cases) {
    const { html, ecfPrefix } = compileOrder(document);
    const pdf = await renderOrderPdf(html, ecfPrefix);
    const counted = await PDFDocument.load(pdf);
    writeFileSync(path.join(root, "output", `stress-${name}.pdf`), pdf);
    console.log(name, "pages", counted.getPageCount(), "bytes", pdf.byteLength);
  }
}

main();

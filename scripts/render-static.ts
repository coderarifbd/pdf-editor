import { writeFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { compileOrder } from "../lib/compile-order";
import { renderOrderPdf } from "../lib/render";

async function main() {
  const root = process.cwd();
  const raw = JSON.parse(readFileSync(path.join(root, "test", "reference-data.json"), "utf8"));
  const { html, ecfPrefix } = compileOrder(raw);
  writeFileSync(path.join(root, "output", "compiled-order.html"), html);
  const pdf = await renderOrderPdf(html, ecfPrefix);
  writeFileSync(path.join(root, "output", "static-order.pdf"), pdf);
  console.log("bytes", pdf.byteLength);
}

main();

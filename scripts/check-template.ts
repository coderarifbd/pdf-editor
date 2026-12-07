import { readFileSync } from "node:fs";
import { compileOrder } from "../lib/compile-order";

const raw = JSON.parse(readFileSync("test/reference-data.json", "utf8"));
const { html, ecfPrefix } = compileOrder(raw);
const checks = [
  "The Plaintiff filed a Complaint",
  "Additional Equitable Relief",
  "fakeschanelshop.com",
  "officialshopservice@gmail.com",
  "CHANEL, INC.",
  "DONE AND ORDERED",
  "Fort Lauderdale",
  "{{pageTotal}}",
  "Defendant<br />Number",
  "class=\"num\"",
];
for (const check of checks) {
  console.log(html.includes(check) ? "OK" : "MISSING", check);
}
console.log("additional count", html.split("Additional Equitable Relief").length - 1);
console.log("body div count", html.split('class="body"').length - 1);
console.log("prefix", JSON.stringify(ecfPrefix.slice(-12)));
console.log("rows", html.split("<tr>").length - 1);

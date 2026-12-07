import { readFileSync } from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { documentSchema, type JudgmentDocument } from "./schema";

const NBSP = "\u00a0\u00a0\u00a0";
const ACTION_WORDS = [
  "ACCEPTED",
  "ADOPTED",
  "GRANTED",
  "DENIED",
  "CLOSED",
  "TERMINATED",
  "ORDERED",
];

let registered = false;

function registerHelpers() {
  if (registered) return;
  registered = true;
  const root = process.cwd();
  Handlebars.registerPartial(
    "clause",
    readFileSync(path.join(root, "templates", "clause.hbs"), "utf8"),
  );
  Handlebars.registerPartial(
    "schedule",
    readFileSync(path.join(root, "templates", "schedule.hbs"), "utf8"),
  );
  Handlebars.registerHelper("eq", (left: unknown, right: unknown) => left === right);
  Handlebars.registerHelper("and", (...args: unknown[]) =>
    args.slice(0, -1).every(Boolean),
  );
  Handlebars.registerHelper("ordinal", (value: unknown) => ordinal(String(value ?? "")));
  Handlebars.registerHelper("nl2br", (value: unknown) => {
    const escaped = Handlebars.escapeExpression(String(value ?? ""));
    return new Handlebars.SafeString(escaped.replaceAll("\n", "<br />"));
  });
  Handlebars.registerHelper("formatLegal", (value: unknown) => formatLegal(String(value ?? "")));
  Handlebars.registerHelper("childList", (level: unknown) => {
    if (level === "1") return "l2";
    if (level === "a") return "l3";
    return "l4";
  });
}

export function ordinal(value: string): string {
  const raw = value.trim();
  if (/^\d+(st|nd|rd|th)$/i.test(raw)) return raw;
  const day = Number(raw);
  if (!Number.isInteger(day) || day <= 0) return raw;
  const mod100 = day % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][day % 10] ?? "th");
  return `${day}${suffix}`;
}

export function formatLegal(value: string): Handlebars.SafeString {
  let html = Handlebars.escapeExpression(value);
  for (const word of ACTION_WORDS) {
    html = html.replaceAll(word, `<strong>${word}</strong>`);
  }
  html = html.replace(/\b(See|see|Id\.|de novo)\b/g, "<em>$1</em>");
  html = html.replace(
    /([A-Z][A-Za-z.'’-]{1,40} v\. [A-Z][A-Za-z.'’-]{1,40})/g,
    "<em>$1</em>",
  );
  return new Handlebars.SafeString(html);
}

export function buildEcfPrefix(document: JudgmentDocument): string {
  const meta = document.metadata;
  return `Case ${meta.casePrefix}:${meta.caseYear}-${meta.caseType}-${meta.caseNumber}-${meta.judgeInitials}${NBSP}Document ${meta.documentNumber}${NBSP}Entered on ${meta.docketCode} Docket ${meta.docketDate}${NBSP}Page `;
}

export function compileOrder(input: unknown): { html: string; ecfPrefix: string; document: JudgmentDocument } {
  registerHelpers();
  const document = documentSchema.parse(input);
  const source = readFileSync(path.join(process.cwd(), "templates", "order.html"), "utf8");
  const template = Handlebars.compile(source);
  const ecfPrefix = buildEcfPrefix(document);
  const html = template({ ...document, ecfLine: ecfPrefix });
  return { html, ecfPrefix, document };
}

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import puppeteer from "puppeteer";

const root = process.cwd();
const outputDir = path.join(root, "output");
mkdirSync(outputDir, { recursive: true });

const fontMap = {
  "/api/system-font/GARA.TTF": "C:/Windows/Fonts/GARA.TTF",
  "/api/system-font/GARABD.TTF": "C:/Windows/Fonts/GARABD.TTF",
  "/api/system-font/GARAIT.TTF": "C:/Windows/Fonts/GARAIT.TTF",
  "/api/system-font/arial.ttf": "C:/Windows/Fonts/arial.ttf",
  "/fonts/LiberationSans-Regular.ttf": path
    .join(root, "public/fonts/LiberationSans-Regular.ttf")
    .replaceAll("\\", "/"),
};

let css = readFileSync(path.join(root, "templates/order.css"), "utf8");
for (const [from, to] of Object.entries(fontMap)) {
  css = css.replaceAll(from, pathToFileURL(to).href);
}

let html = readFileSync(path.join(root, "templates/order.html"), "utf8");
html = html.replace('<link rel="stylesheet" href="order.css" />', `<style>\n${css}\n</style>`);
for (const relative of [
  "public/assets/signatures/roy-k-altman.png",
  "public/assets/stamps/gpo.png",
]) {
  const urlPath = "/" + relative.slice("public/".length).replaceAll("\\", "/");
  html = html.replaceAll(urlPath, pathToFileURL(path.join(root, relative)).href);
}

const tmp = path.join(outputDir, "static-order.html");
writeFileSync(tmp, html);

const browser = await puppeteer.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
});
const page = await browser.newPage();
await page.goto(pathToFileURL(tmp).href, { waitUntil: "networkidle0" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({
  path: path.join(outputDir, "static-order.pdf"),
  printBackground: true,
  preferCSSPageSize: true,
  margin: { top: "0", right: "0", bottom: "0", left: "0" },
});
await browser.close();
console.log("wrote output/static-order.pdf");

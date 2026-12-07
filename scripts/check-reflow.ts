import { spawnSync } from "node:child_process";
import { editWord, prepareWords, wordMoved, type PdfWord } from "../lib/pdf-editor/layout";

const pdf = process.argv[2];
const run = spawnSync("python", ["scripts/extract-pdf-words.py", pdf], { encoding: "utf8", maxBuffer: 20_000_000 });
if (run.status !== 0) {
  console.error(run.stderr);
  process.exit(1);
}
const payload = JSON.parse(run.stdout) as { pages: { width: number; words: PdfWord[] }[] };
const page = payload.pages[1];
const words = prepareWords(page.words, 1, page.width);
const blocks = new Map<number, PdfWord[]>();
for (const word of words) {
  const list = blocks.get(word.block) ?? [];
  list.push(word);
  blocks.set(word.block, list);
}
const ranked = [...blocks.values()].sort((a, b) => b.length - a.length);
console.log(
  ranked.slice(0, 8).map((list) => `${list.length}w/${new Set(list.map((word) => word.line)).size}L ${list.slice(0, 8).map((word) => word.text).join(" ")}`),
);
const paragraph = ranked.find((list) => new Set(list.map((word) => word.line)).size >= 3 && list.length > 12);
if (!paragraph) {
  console.error("no paragraph");
  process.exit(1);
}
const target = paragraph[4];
const before = paragraph.map((word) => `${word.text}@${word.x.toFixed(1)},${word.y.toFixed(1)}`).join(" | ");
const measure = (word: { text: string; fontSize: number }) => word.text.length * word.fontSize * 0.5;
const edited = editWord(words, target.id, "SUPERCALIFRAGILISTIC", page.width, measure, true);
const after = edited.filter((word) => word.block === target.block);
const moved = after.filter(wordMoved).length;
const linesBefore = new Set(paragraph.map((word) => word.line)).size;
const tops = new Set(after.map((word) => word.y.toFixed(1))).size;
console.log("target", target.text, target.fontFamily, target.fontSize, target.fontStyle);
console.log("lines", linesBefore, "->", tops, "moved", moved, "of", after.length);
console.log(before.slice(0, 240));
console.log(after.map((word) => `${word.text}@${word.x.toFixed(1)},${word.y.toFixed(1)}`).join(" | ").slice(0, 400));
if (moved < 2 || tops < linesBefore) process.exit(1);

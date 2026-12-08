import { execFileSync } from "node:child_process";
import path from "node:path";
import { editWord, prepareWords, type Measure, type PdfWord, type RawWord } from "../lib/pdf-editor/layout";

const root = path.resolve(import.meta.dirname, "..");

function extract(name: string) {
  const stdout = execFileSync("python", [path.join(root, "scripts", "extract-pdf-words.py"), path.join(root, "fixtures", name)], {
    encoding: "utf8",
  });
  return JSON.parse(stdout) as { pages: { width: number; words: RawWord[] }[] };
}

const measure: Measure = (word) => Math.max(word.text.length, 1) * word.fontSize * 0.45;

function fail(message: string): never {
  throw new Error(message);
}

function columnWrap() {
  const page = extract("04-columns.pdf").pages[0];
  let words = prepareWords(page.words, 0, page.width);
  const target = words.find((word) => word.text === "quick");
  if (!target) fail("missing quick");
  const rightBefore = words.filter((word) => word.source.x >= 300).map((word) => `${word.id}:${word.x}:${word.y}`);
  words = editWord(words, target.id, "incomprehensibly-enormous-replacement", page.width, measure, true);
  const left = words.filter((word) => word.source.x < 300 && word.text.trim());
  const edge = Math.max(...left.map((word) => word.limitRight ?? 0));
  for (const word of left) {
    if (word.x + word.width > edge + 1) fail(`left column overflow ${word.text} at ${word.x + word.width} > ${edge}`);
  }
  const rightAfter = words.filter((word) => word.source.x >= 300).map((word) => `${word.id}:${word.x}:${word.y}`);
  if (rightBefore.join("|") !== rightAfter.join("|")) fail("right column moved");
  console.log("columns ok", edge);
}

function justified() {
  const page = extract("03-aligned.pdf").pages[0];
  let words = prepareWords(page.words, 0, page.width);
  const target = words.find((word) => word.text === "brown");
  if (!target) fail("missing brown");
  if (target.align !== "justify") fail(`expected justify, got ${target.align}`);
  words = editWord(words, target.id, "extraordinarily-magnificent-golden", page.width, measure, true);
  const edited = words.filter((word) => word.block === target.block && word.text.trim());
  const edge = Math.max(...edited.map((word) => word.limitRight ?? 0));
  const lines = new Map<number, PdfWord[]>();
  for (const word of edited) {
    const key = Math.round(word.y);
    const line = lines.get(key) ?? [];
    line.push(word);
    lines.set(key, line);
  }
  const ordered = [...lines.values()].sort((a, b) => a[0].y - b[0].y);
  ordered.forEach((line, index) => {
    const right = Math.max(...line.map((word) => word.x + word.width));
    if (right > edge + 1) fail(`line overflow ${right} > ${edge}`);
    if (index < ordered.length - 1 && edge - right > 8) fail(`justified line stopped at ${right}, edge ${edge}`);
  });
  console.log("justify ok", ordered.length, edge);
}

function spacingAndBaseline() {
  const page = extract("02-mixed.pdf").pages[0];
  let words = prepareWords(page.words, 0, page.width);
  const comma = words.find((word) => word.text === ",");
  if (!comma || comma.spaceBefore) fail("comma should not be preceded by a space");
  const big = words.find((word) => word.text === "big");
  const code = words.find((word) => word.text === "code");
  if (!big || !code) fail("missing mixed words");
  const bigOrigin = big.y + (big.baseline || 0);
  const codeOrigin = code.y + (code.baseline || 0);
  if (Math.abs(bigOrigin - codeOrigin) > 0.8) fail(`baselines differ before edit ${bigOrigin} ${codeOrigin}`);
  const red = words.find((word) => word.text === "red");
  if (!red) fail("missing red");
  words = editWord(words, red.id, "redder", page.width, measure, true);
  const line = words
    .filter((word) => word.block === comma.block && word.text.trim())
    .sort((a, b) => a.x - b.x || a.source.x - b.source.x);
  for (let index = 1; index < line.length; index += 1) {
    const word = line[index];
    const previous = line[index - 1];
    if (Math.abs(word.y - previous.y) > 8) continue;
    if (word.spaceBefore === false) {
      const gap = word.x - (previous.x + previous.width);
      if (gap > 1.5) fail(`space inserted before ${word.text} (${gap})`);
    }
  }
  const editedBig = words.find((word) => word.id === big.id);
  const editedCode = words.find((word) => word.id === code.id);
  if (!editedBig || !editedCode) fail("style words missing after edit");
  if (Math.abs(editedBig.y + (editedBig.baseline || 0) - (editedCode.y + (editedCode.baseline || 0))) > 0.8) {
    fail("mixed sizes no longer share a baseline");
  }
  const superTwo = words.find((word) => word.text === "2" && (word.rise || 0) < 0);
  if (!superTwo) fail("missing superscript");
  words = editWord(words, superTwo.id, "10", page.width, measure, true);
  const editedSuper = words.find((word) => word.id === superTwo.id);
  const sub = words.find((word) => word.text === "2" && (word.rise || 0) > 0);
  const oxygen = words.find((word) => word.text === "O");
  if (!editedSuper || (editedSuper.rise || 0) >= 0) fail("superscript lost its rise");
  if (!sub || !oxygen) fail("subscript line broke");
  if (oxygen.x - (sub.x + sub.width) > 1.5) fail("space inserted in H2O");
  console.log("spacing ok");
}

function signatureRoom() {
  const page = extract("15-signature.pdf").pages[0];
  let words = prepareWords(page.words, 0, page.width);
  const name = words.find((word) => word.text === "Barbee");
  const dennis = words.find((word) => word.text.startsWith("DENNIS"));
  if (!name || !dennis) fail("missing signature words");
  if ((name.underlineRight ?? 0) < name.x + name.width + 30) fail("signature rule was not kept");
  const nameY = name.y;
  const dennisY = dennis.y;
  words = editWord(words, name.id, "Barbeeeee", page.width, measure, true);
  const edited = words.find((word) => word.id === name.id);
  const still = words.find((word) => word.text.startsWith("DENNIS"));
  if (!edited || !still) fail("signature edit lost a word");
  if (Math.abs(edited.y - nameY) > 1) fail(`signature name wrapped to ${edited.y} from ${nameY}`);
  if (edited.x + edited.width > (edited.underlineRight ?? 540) + 1) fail("signature name ran past the rule");
  if (Math.abs(still.y - dennisY) > 1) fail("the line under the signature moved");
  console.log("signature ok", edited.x + edited.width, edited.underlineRight);
}

function doubleSpacedLeading() {
  const raw: RawWord[] = [];
  const rows = [
    ["56.", "Defendant", "also", "targeted", "a", "California", "entity", "now"],
    ["expend", "significant", "time", "and", "resources", "today"],
    ["goodwill", "among", "the", "users", "there"],
  ];
  rows.forEach((row, lineIndex) => {
    let x = lineIndex === 0 ? 140 : 104;
    const y = 200 + lineIndex * 24;
    for (const text of row) {
      const width = text.length * 7;
      raw.push({
        text,
        x,
        y,
        width,
        height: 12,
        fontSize: 12,
        fontFamily: "Times New Roman",
        fontWeight: 400,
        fontStyle: "normal",
        color: "#000000",
        block: lineIndex,
        line: 0,
        baseline: 10,
        limitRight: 520,
        limitLeft: 104,
        spaceBefore: x > (lineIndex === 0 ? 140 : 104),
      });
      x += width + 4;
    }
    const last = raw[raw.length - 1];
    if (lineIndex < 2) last.width = 516 - last.x;
  });
  let words = prepareWords(raw, 0, 612);
  const target = words.find((word) => word.text === "California");
  const expend = words.find((word) => word.text === "expend");
  if (!target || !expend) fail("missing double-spaced words");
  if (target.block !== expend.block) fail("double-spaced lines were not one paragraph");
  words = editWord(words, target.id, "dfsdafasdf-very-long", 612, measure, true);
  const tops = [...new Set(words.filter((word) => word.block === target.block && word.text.trim()).map((word) => Math.round(word.y)))].sort((a, b) => a - b);
  for (let index = 1; index < tops.length; index += 1) {
    const gap = tops[index] - tops[index - 1];
    if (Math.abs(gap - 24) > 1.5) fail(`double-spaced line gap is ${gap}, expected 24`);
  }
  console.log("leading ok", tops.join(","));
}

function word(partial: Partial<RawWord> & Pick<RawWord, "text" | "x" | "y" | "width">): RawWord {
  return {
    height: 12,
    fontSize: 12,
    fontFamily: "Times New Roman",
    fontWeight: 400,
    fontStyle: "normal",
    color: "#000000",
    block: 0,
    line: 0,
    baseline: 10,
    limitRight: partial.x + partial.width,
    limitLeft: partial.x,
    spaceBefore: false,
    ...partial,
  };
}

function lineCenter(words: PdfWord[], y: number) {
  const line = words.filter((item) => item.text.trim() && Math.abs(item.y - y) < 1);
  const left = Math.min(...line.map((item) => item.x));
  const right = Math.max(...line.map((item) => item.x + item.width));
  return (left + right) / 2;
}

function captionStaysCentered() {
  const rows = [
    ["UNITED", "STATES", "DISTRICT", "COURT"],
    ["SOUTHERN", "DISTRICT", "OF", "FLORIDA"],
    ["CASE", "NO.", "21-62079-CIV-ALTMAN/Hunt"],
  ];
  const ys = [70.4, 83.9, 110.9];
  const raw: RawWord[] = [];
  rows.forEach((row, index) => {
    const total = row.reduce((sum, text) => sum + text.length * 8 + 3, -3);
    let x = (612 - total) / 2;
    for (const text of row) {
      const width = text.length * 8;
      raw.push(word({ text, x, y: ys[index], width, block: index, spaceBefore: x > (612 - total) / 2 + 1 }));
      x += width + 3;
    }
  });
  let words = prepareWords(raw, 0, 612);
  const florida = words.find((item) => item.text === "FLORIDA");
  const caseNo = words.find((item) => item.text === "CASE");
  if (!florida || !caseNo) fail("missing caption");
  if (florida.align !== "center") fail(`caption align is ${florida.align}`);
  if (florida.block === caseNo.block) fail("centered caption lines were merged");
  const caseY = caseNo.y;
  words = editWord(words, florida.id, "USACASEEXTRA", 612, measure, true);
  const edited = words.find((item) => item.id === florida.id);
  const still = words.find((item) => item.text === "CASE");
  if (!edited || !still) fail("caption edit lost a line");
  if (Math.abs(edited.y - florida.source.y) > 1) fail("centered line wrapped");
  if (Math.abs(lineCenter(words, edited.y) - 306) > 4) fail(`center drifted to ${lineCenter(words, edited.y)}`);
  if (Math.abs(still.y - caseY) > 1) fail("the line below moved up");
  words = editWord(words, florida.id, "FL", 612, measure, true);
  const shorter = words.find((item) => item.id === florida.id);
  const below = words.find((item) => item.text === "CASE");
  if (!shorter || !below) fail("caption delete lost a line");
  if (Math.abs(shorter.y - florida.source.y) > 1) fail("deleted caption changed line");
  if (Math.abs(lineCenter(words, shorter.y) - 306) > 4) fail("short caption is no longer centered");
  if (Math.abs(below.y - caseY) > 1) fail("deleting letters pulled the next line up");
  console.log("caption ok");
}

columnWrap();
justified();
spacingAndBaseline();
signatureRoom();
doubleSpacedLeading();
captionStaysCentered();
console.log("reflow checks passed");

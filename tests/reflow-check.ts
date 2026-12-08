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

function overflowJoinsNextLine() {
  const lineOf = (items: { text: string; x: number; width: number }[], y: number, block: number, line: number, limitRight: number) =>
    items.map((item, index) => word({
      text: item.text, x: item.x, y, width: item.width, fontSize: 11, height: 12, baseline: 9,
      limitRight, limitLeft: 72, spaceBefore: index > 0, block, line,
    }));
  const raw: RawWord[] = [
    ...lineOf([{ text: "Today", x: 72, width: 40 }, { text: "drafting", x: 116, width: 400 }], 469.5, 11, 0, 543),
    ...lineOf([{ text: "text", x: 72, width: 30 }, { text: "ensuring", x: 106, width: 410 }], 484, 11, 1, 543),
    ...lineOf([
      { text: "the", x: 72, width: 16 },
      { text: "final", x: 91, width: 20 },
      { text: "PDF", x: 114, width: 22 },
      { text: "matches", x: 139, width: 42 },
      { text: "court's", x: 184, width: 49 },
      { text: "exact", x: 236.6, width: 29.3 },
      { text: "formatting", x: 269, width: 52 },
      { text: "standards.", x: 324, width: 50 },
      { text: "This", x: 377, width: 22 },
      { text: "is", x: 402, width: 10 },
      { text: "slow,", x: 415, width: 24 },
      { text: "error-prone,", x: 442, width: 50 },
      { text: "and", x: 495, width: 16 },
    ], 498.6, 11, 2, 543),
    ...lineOf([{ text: "doesn't", x: 72, width: 36 }, { text: "scale.", x: 111, width: 28 }], 513.1, 12, 0, 543),
    ...lineOf([{ text: "How", x: 72, width: 28 }], 541.7, 13, 0, 158),
  ];
  let words = prepareWords(raw, 0, 612);
  const exact = words.find((item) => item.text === "exact");
  const tail = words.find((item) => item.text === "doesn't");
  const how = words.find((item) => item.text === "How");
  if (!exact || !tail || !how) fail("missing paragraph words");
  if (exact.block !== tail.block) fail("the short last line was not part of the paragraph");
  if (exact.block === how.block) fail("the heading was absorbed into the paragraph");
  const tailY = tail.source.y;
  words = editWord(words, exact.id, "exactffdfsdfddasfdf", 612, measure, true);
  const overflow = words.find((item) => item.text === "error-prone,");
  const joined = words.find((item) => item.text === "doesn't");
  const heading = words.find((item) => item.text === "How");
  if (!overflow || !joined || !heading) fail("overflow lost a word");
  if (Math.abs(overflow.y - tailY) > 1) fail(`overflow created a line at ${overflow.y}, next line is ${tailY}`);
  if (Math.abs(joined.y - overflow.y) > 1) fail("overflow did not join the next line");
  if (joined.x < overflow.x) fail("the next line stayed in front of the overflow");
  if (Math.abs(heading.y - 541.7) > 1) fail(`heading moved to ${heading.y}`);
  console.log("overflow join ok", overflow.y.toFixed(1));
}

function lineBreakKeepsSpace() {
  const lineOf = (items: { text: string; x: number; width: number }[], y: number, block: number, limitLeft: number) =>
    items.map((item, index) => word({
      text: item.text, x: item.x, y, width: item.width, fontSize: 12, height: 15, baseline: 10,
      limitRight: 543, limitLeft, spaceBefore: index > 0, block, line: 0,
    }));
  const raw: RawWord[] = [
    ...lineOf([{ text: "The", x: 108, width: 28 }, { text: "filed", x: 140, width: 380 }], 315, 1, 108),
    ...lineOf([
      { text: "we", x: 72, width: 18 },
      { text: "then", x: 94, width: 32 },
      { text: "filed", x: 130, width: 36 },
      { text: "motion", x: 170, width: 330 },
      { text: "referred", x: 504, width: 36 },
    ], 342, 2, 72),
    ...lineOf([
      { text: "to", x: 72, width: 12 },
      { text: "Magistrate", x: 88, width: 70 },
      { text: "Recommendation,", x: 380, width: 100 },
      { text: "[ECF", x: 510, width: 28 },
    ], 369, 3, 72),
    ...lineOf([{ text: "No", x: 72, width: 16 }, { text: "34].", x: 92, width: 24 }], 396, 4, 72),
  ];
  let words = prepareWords(raw, 0, 612);
  const target = words.find((item) => item.text === "Recommendation,");
  if (!target) fail("missing recommendation");
  words = editWord(words, target.id, "Recommendation,dfadf", 612, measure, true);
  const referred = words.find((item) => item.text === "referred");
  const to = words.find((item) => item.text === "to");
  const ecf = words.find((item) => item.text === "[ECF");
  const no = words.find((item) => item.text === "No");
  const margin = words.find((item) => item.text === "we");
  if (!referred || !to || !ecf || !no || !margin) fail("line break lost a word");
  if (margin.x > 80) fail(`wrapped line kept the first-line indent at ${margin.x}`);
  if (Math.abs(referred.y - to.y) < 1 && to.x < referred.x + referred.width + 2) fail("referredto has no space");
  if (Math.abs(ecf.y - no.y) < 1 && no.x < ecf.x + ecf.width + 2) fail("ECFNo has no space");
  console.log("line break space ok", margin.x.toFixed(1));
}

columnWrap();
justified();
spacingAndBaseline();
signatureRoom();
doubleSpacedLeading();
captionStaysCentered();
overflowJoinsNextLine();
lineBreakKeepsSpace();
console.log("reflow checks passed");

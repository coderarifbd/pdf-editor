export type RawWord = {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  fontStyle: "normal" | "italic";
  color: string;
  block: number;
  line: number;
  underline?: boolean;
  underlineOffset?: number;
  underlineSize?: number;
  strike?: boolean;
  strikeOffset?: number;
  strikeSize?: number;
  underlineColor?: string;
  strikeColor?: string;
  underlineLeft?: number;
  underlineRight?: number;
  baseline?: number;
  limitRight?: number;
};

export type PdfWord = RawWord & {
  id: string;
  originalText: string;
  gapBefore: number;
  reflow: boolean;
  pinned: boolean;
  source: { x: number; y: number; width: number; height: number };
};

export type Measure = (word: Pick<PdfWord, "text" | "fontSize" | "fontFamily" | "fontWeight" | "fontStyle">) => number;

export function prepareWords(raw: RawWord[], pageIndex: number, pageWidth = 612): PdfWord[] {
  const words: PdfWord[] = raw.map((word, index) => ({
    ...word,
    fontStyle: word.fontStyle === "italic" ? "italic" : "normal",
    id: `${pageIndex}-${index}`,
    originalText: word.text,
    gapBefore: 0,
    reflow: false,
    pinned: false,
    underline: Boolean(word.underline),
    underlineOffset: word.underlineOffset ?? 0,
    underlineSize: word.underlineSize ?? 0,
    strike: Boolean(word.strike),
    strikeOffset: word.strikeOffset ?? 0,
    strikeSize: word.strikeSize ?? 0,
    underlineColor: word.underlineColor || word.color,
    strikeColor: word.strikeColor || word.color,
    underlineLeft: word.underlineLeft,
    underlineRight: word.underlineRight,
    baseline: word.baseline ?? word.fontSize * 0.8,
    limitRight: word.limitRight ?? pageWidth - 36,
    source: { x: word.x, y: word.y, width: word.width, height: word.height },
  }));

  const lines = new Map<string, PdfWord[]>();
  for (const word of words) {
    const key = `${word.block}:${word.line}`;
    const line = lines.get(key) ?? [];
    line.push(word);
    lines.set(key, line);
  }
  for (const line of lines.values()) {
    line.sort((a, b) => a.x - b.x);
    for (let index = 1; index < line.length; index += 1) {
      const previous = line[index - 1];
      line[index].gapBefore = Math.max(0, line[index].x - (previous.x + previous.width));
    }
  }
  assignParagraphs(words, pageWidth);
  return words;
}

/** Join separately drawn lines into paragraphs so a longer word can wrap the whole paragraph. */
function assignParagraphs(words: PdfWord[], pageWidth: number) {
  const grouped = new Map<string, PdfWord[]>();
  for (const word of words) {
    const key = `${word.block}:${word.line}`;
    const line = grouped.get(key) ?? [];
    line.push(word);
    grouped.set(key, line);
  }
  const lines = [...grouped.values()]
    .map((line) => line.sort((a, b) => a.x - b.x))
    .sort((a, b) => a[0].y - b[0].y || a[0].x - b[0].x);
  const visual: PdfWord[][] = [];
  for (const line of lines) {
    if (isStray(line)) {
      for (const word of line) word.pinned = true;
      visual.push(line.slice());
      continue;
    }
    const left = Math.min(...line.map((word) => word.x));
    const right = Math.max(...line.map((word) => word.x + word.width));
    const host = visual.find((existing) => {
      if (Math.abs(line[0].y - existing[0].y) >= 3) return false;
      const existingRight = Math.max(...existing.map((word) => word.x + word.width));
      const existingLeft = Math.min(...existing.map((word) => word.x));
      const overlaps = left <= existingRight + 2 && right >= existingLeft;
      const near = left - existingRight >= -1 && left - existingRight < 18;
      return overlaps || near;
    });
    if (host) host.push(...line.sort((a, b) => a.x - b.x));
    else visual.push(line.slice());
  }

  let paragraph = 0;
  let group: PdfWord[][] = [];
  const flush = () => {
    if (group.length === 0) return;
    group.forEach((line, index) => {
      for (const word of line) {
        word.block = paragraph;
        word.line = index;
        if (isMarginLine(line) || isStray(line)) word.pinned = true;
      }
    });
    paragraph += 1;
    group = [];
  };
  for (const line of visual.filter((item) => !isMarginLine(item) && !isStray(item))) {
    if (group.length > 0 && !sameParagraph(group, line, pageWidth)) flush();
    group.push(line);
  }
  flush();
  for (const line of visual.filter((item) => isMarginLine(item) || isStray(item))) {
    group = [line];
    flush();
  }
}

function sameParagraph(group: PdfWord[][], next: PdfWord[], pageWidth: number) {
  if (isMarginLine(group[0]) || isMarginLine(next)) return false;
  const previous = group[group.length - 1];
  const size = previous[0]?.fontSize ?? 12;
  if (Math.abs((next[0]?.fontSize ?? size) - size) > 0.6) return false;
  if (previous[0]?.fontFamily !== next[0]?.fontFamily || previous[0]?.fontWeight !== next[0]?.fontWeight) return false;
  if ((previous[0]?.fontStyle ?? "normal") !== (next[0]?.fontStyle ?? "normal")) return false;
  const gap = lineTop(next) - lineTop(previous);
  if (gap < size * 0.75 || gap > size * 2.65) return false;
  const previousRight = lineRight(previous);
  const contentRight = Math.min(pageWidth - 36, ...group.map(columnEdge));
  const full = previousRight >= contentRight - 24 && previousRight > lineLeft(previous) + size * 8;
  if (!full) return false;
  const bodyLeft = Math.min(...group.map(lineLeft));
  const nextLeft = lineLeft(next);
  return nextLeft <= bodyLeft + size * 0.8 || Math.abs(nextLeft - lineLeft(previous)) < size * 0.7;
}

function isMarginLine(line: PdfWord[]) {
  return lineRight(line) < 96;
}

function isStray(line: PdfWord[]) {
  return line.length === 1 && line[0].width < 8 && !/[A-Za-z0-9]/.test(line[0].text);
}

function lineTop(line: PdfWord[]) {
  return Math.min(...line.map((word) => word.y));
}

function lineLeft(line: PdfWord[]) {
  return Math.min(...line.map((word) => word.x));
}

function lineRight(line: PdfWord[]) {
  return Math.max(...line.map((word) => word.x + word.width));
}

function columnEdge(line: PdfWord[]) {
  return Math.min(...line.map((word) => word.limitRight ?? 1000));
}

export function wordMoved(word: PdfWord): boolean {
  return (
    word.text !== word.originalText ||
    Math.abs(word.x - word.source.x) > 0.35 ||
    Math.abs(word.y - word.source.y) > 0.35
  );
}

export function layoutPage(words: PdfWord[], pageWidth: number, measure: Measure) {
  const byBlock = new Map<number, PdfWord[]>();
  for (const word of words) {
    const list = byBlock.get(word.block) ?? [];
    list.push(word);
    byBlock.set(word.block, list);
  }
  const blocks = [...byBlock.values()].sort(
    (a, b) => Math.min(...a.map((word) => word.source.y)) - Math.min(...b.map((word) => word.source.y)),
  );

  let delta = 0;
  for (const list of blocks) {
    if (!list.some((word) => word.reflow)) {
      const shift = list.every((word) => word.pinned) ? 0 : delta;
      for (const word of list) {
        word.x = word.source.x;
        word.y = word.source.y + shift;
        word.width = word.source.width;
        word.height = word.source.height;
      }
      continue;
    }
    reflowBlock(list, delta, pageWidth, measure);
    const oldTop = Math.min(...list.map((word) => word.source.y));
    const oldBottom = Math.max(...list.map((word) => word.source.y + word.source.height));
    const newTop = Math.min(...list.map((word) => word.y));
    const newBottom = Math.max(...list.map((word) => word.y + word.height));
    delta += newBottom - newTop - (oldBottom - oldTop);
  }
}

export function editWord(words: PdfWord[], id: string, text: string, pageWidth: number, measure: Measure, split: boolean): PdfWord[] {
  const index = words.findIndex((word) => word.id === id);
  if (index < 0) return words;
  const next = words.slice();
  const seed = next[index];
  const parts = split ? text.trim().split(/\s+/).filter(Boolean) : [text];
  if (split && parts.length === 0) {
    next[index] = { ...seed, text: "", reflow: true, pinned: false };
  } else {
    const created = parts.map((part, partIndex) => ({
      ...seed,
      id: partIndex === 0 ? seed.id : `${seed.id}-p${partIndex}`,
      text: part,
      originalText: partIndex === 0 ? seed.originalText : "",
      gapBefore: partIndex === 0 ? seed.gapBefore : 0,
      reflow: true,
      pinned: false,
    }));
    next.splice(index, 1, ...created);
  }
  for (const word of next) {
    if (word.block === seed.block) word.reflow = true;
  }
  layoutPage(next, pageWidth, measure);
  return next;
}

function reflowBlock(list: PdfWord[], delta: number, pageWidth: number, measure: Measure) {
  const ordered = list.slice().sort((a, b) => a.line - b.line || a.source.x - b.source.x || a.id.localeCompare(b.id));
  const firstLine = ordered[0]?.line ?? 0;
  const firstLeft = Math.min(...ordered.filter((word) => word.line === firstLine).map((word) => word.source.x));
  const bodyLeft = Math.min(...ordered.map((word) => word.source.x));
  let left = firstLeft;
  let x = left;
  let y = Math.min(...ordered.map((word) => word.source.y)) + delta;
  const lineHeight = lineGap(ordered);
  const wrapRight = wrapEdge(ordered, pageWidth);
  const space = typicalSpace(ordered);

  for (const word of ordered) {
    if (!word.text.trim()) {
      word.width = 0;
      continue;
    }
    const width = advance(word, measure);
    const gap = x === left ? 0 : word.gapBefore > 0.4 ? word.gapBefore : space;
    if (x !== left && x + gap + width > wrapRight + 0.75) {
      left = bodyLeft;
      x = left;
      y += lineHeight;
      word.x = x;
      word.y = y;
    } else {
      x += gap;
      word.x = x;
      word.y = y;
    }
    word.width = width;
    word.height = word.source.height || word.fontSize;
    x += width;
  }
}

function lineGap(words: PdfWord[]) {
  const lines = [...new Set(words.map((word) => word.line))].sort((a, b) => a - b);
  const tops = lines.map((line) => Math.min(...words.filter((word) => word.line === line).map((word) => word.source.y)));
  const gaps: number[] = [];
  for (let index = 1; index < tops.length; index += 1) gaps.push(tops[index] - tops[index - 1]);
  if (gaps.length === 0) return (words[0]?.fontSize ?? 12) * 1.15;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function advance(word: PdfWord, measure: Measure) {
  if (word.text === word.originalText && word.originalText !== "") return word.source.width;
  const measured = Math.max(measure(word), 0.5);
  if (!word.originalText) return measured;
  const sample = measure({ ...word, text: word.originalText });
  if (sample < 0.4) return measured;
  return measured * (word.source.width / sample);
}

function wrapEdge(words: PdfWord[], pageWidth: number) {
  const limit = Math.min(pageWidth - 36, ...words.map((word) => word.limitRight ?? pageWidth - 36));
  const rights = new Map<number, number>();
  for (const word of words) {
    const right = word.source.x + word.source.width;
    rights.set(word.line, Math.max(rights.get(word.line) ?? 0, right));
  }
  const values = [...rights.entries()].sort((a, b) => a[0] - b[0]).map((entry) => entry[1]);
  const body = values.length > 1 ? values.slice(0, -1) : values;
  if (body.length < 2) return limit;
  const maxRight = Math.max(...body);
  const aligned = body.every((right) => maxRight - right < 18);
  return Math.min(aligned ? maxRight : limit, limit);
}

function typicalSpace(words: PdfWord[]) {
  const gaps = words.map((word) => word.gapBefore).filter((gap) => gap > 0.4).sort((a, b) => a - b);
  if (gaps.length === 0) return (words[0]?.fontSize ?? 12) * 0.25;
  return gaps[Math.floor(gaps.length / 2)];
}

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
  limitLeft?: number;
  spaceBefore?: boolean;
  rise?: number;
  angle?: number;
  align?: "left" | "right" | "center" | "justify";
  fontResource?: string;
  blockBottom?: number;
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
    limitLeft: word.limitLeft ?? 36,
    spaceBefore: word.spaceBefore ?? false,
    rise: word.rise ?? 0,
    angle: word.angle ?? 0,
    fontResource: word.fontResource,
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
    // A signature rule runs past the glyphs. Every word on that line may grow
    // out to the rule before wrapping. The block box alone stops at the last letter.
    const rule = Math.max(0, ...line.map((word) => word.underlineRight ?? 0));
    if (rule > 0) {
      for (const word of line) word.limitRight = Math.max(word.limitRight ?? 0, rule);
    }
    for (let index = 1; index < line.length; index += 1) {
      const previous = line[index - 1];
      line[index].gapBefore = Math.max(0, line[index].x - (previous.x + previous.width));
      if (line[index].spaceBefore === false && line[index].gapBefore > line[index].fontSize * 0.18) line[index].spaceBefore = true;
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
    .flatMap((line) => splitColumnRuns(line.sort((a, b) => a.x - b.x)))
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
      const near = left - existingRight >= -1 && left - existingRight < Math.max(26, (line[0]?.fontSize ?? 12) * 2.1);
      return overlaps || near;
    });
    if (host) host.push(...line.sort((a, b) => a.x - b.x));
    else visual.push(line.slice());
  }

  let paragraph = 0;
  const flushGroup = (group: PdfWord[][]) => {
    if (group.length === 0) return;
    group.forEach((line, index) => {
      // A line break inside a paragraph is a space. The first word of the next
      // line has none stored, so pulling it up used to glue it to the word above.
      const head = line[0];
      const previous = group[index - 1];
      const hyphenated = /[A-Za-z]-$/.test(previous?.[previous.length - 1]?.text.trim() ?? "");
      const glued = /^[,.;:%)\]\}’”']/.test(head?.text.trim() ?? "");
      if (index > 0 && head && !head.spaceBefore && !hyphenated && !glued) head.spaceBefore = true;
      for (const word of line) {
        word.block = paragraph;
        word.line = index;
        if (isMarginLine(line) || isStray(line)) word.pinned = true;
      }
    });
    const align = detectAlign(group, pageWidth);
    const right = Math.max(...group.flat().map((word) => word.limitRight ?? 0));
    const left = Math.min(...group.flat().map((word) => word.limitLeft ?? word.x));
    for (const line of group) {
      for (const word of line) {
        word.align = align;
        if (right > 0) word.limitRight = right;
        word.limitLeft = left;
      }
    }
    paragraph += 1;
  };
  const leading = leadingOf(visual);
  // Keep open paragraphs per column: lines are sorted by y then x, so in a
  // two-column page the other column's line sits between two lines of the same paragraph.
  const groups: PdfWord[][][] = [];
  for (const line of visual.filter((item) => !isMarginLine(item) && !isStray(item))) {
    let host: PdfWord[][] | null = null;
    for (let index = groups.length - 1; index >= 0; index -= 1) {
      if (sameParagraph(groups[index], line, pageWidth, leading)) {
        host = groups[index];
        break;
      }
    }
    if (host) host.push(line);
    else groups.push([line]);
  }
  for (const group of groups) flushGroup(group);
  for (const line of visual.filter((item) => isMarginLine(item) || isStray(item))) {
    flushGroup([line]);
  }
}

function splitColumnRuns(line: PdfWord[]) {
  if (line.length === 0) return [];
  const runs: PdfWord[][] = [[line[0]]];
  for (let index = 1; index < line.length; index += 1) {
    const previous = line[index - 1];
    const gap = line[index].x - (previous.x + previous.width);
    // A column gutter is much wider than the tab after a paragraph number.
    if (gap > Math.max(28, previous.fontSize * 2.4)) runs.push([line[index]]);
    else runs[runs.length - 1].push(line[index]);
  }
  return runs;
}

function leadingOf(lines: PdfWord[][]) {
  const rows = lines
    .filter((line) => !isMarginLine(line) && !isStray(line))
    .map((line) => ({ y: lineTop(line), size: line[0]?.fontSize ?? 12, left: lineLeft(line), right: lineRight(line) }))
    .sort((a, b) => a.y - b.y || a.left - b.left);
  const gaps = new Map<number, number[]>();
  for (let index = 1; index < rows.length; index += 1) {
    const previous = rows[index - 1];
    const next = rows[index];
    if (Math.abs(next.size - previous.size) > 0.6) continue;
    if (next.left > previous.right - 8) continue;
    const gap = next.y - previous.y;
    if (gap < previous.size * 0.9 || gap > previous.size * 2.8) continue;
    const key = Math.round(previous.size);
    const list = gaps.get(key) ?? [];
    list.push(gap);
    gaps.set(key, list);
  }
  const leading = new Map<number, number>();
  for (const [key, list] of gaps) {
    const buckets = new Map<number, { gap: number; count: number }>();
    for (const gap of list) {
      const bucket = Math.round(gap * 2) / 2;
      const item = buckets.get(bucket) ?? { gap, count: 0 };
      item.count += 1;
      buckets.set(bucket, item);
    }
    let best = list[Math.floor(list.length / 2)];
    let count = 0;
    for (const item of buckets.values()) {
      if (item.count > count) {
        count = item.count;
        best = item.gap;
      }
    }
    leading.set(key, best);
  }
  return leading;
}

function isPageCentered(line: PdfWord[], pageWidth: number) {
  const left = lineLeft(line);
  const right = lineRight(line);
  const size = line[0]?.fontSize ?? 12;
  return Math.abs((left + right) / 2 - pageWidth / 2) <= Math.max(3, size * 0.35);
}

function isDisplayCentered(line: PdfWord[], pageWidth: number) {
  return isPageCentered(line, pageWidth) && lineRight(line) - lineLeft(line) < pageWidth * 0.55;
}

function sameParagraph(group: PdfWord[][], next: PdfWord[], pageWidth: number, leading: Map<number, number>) {
  if (isMarginLine(group[0]) || isMarginLine(next)) return false;
  const previous = group[group.length - 1];
  // A centered caption line is its own line. It must not swallow the line below.
  if (isDisplayCentered(previous, pageWidth) || isDisplayCentered(next, pageWidth)) return false;
  const size = previous[0]?.fontSize ?? 12;
  if (Math.abs((next[0]?.fontSize ?? size) - size) > 0.6) return false;
  if (previous[0]?.fontFamily !== next[0]?.fontFamily || previous[0]?.fontWeight !== next[0]?.fontWeight) return false;
  const gap = lineTop(next) - lineTop(previous);
  const expected = leading.get(Math.round(size));
  const matchesPage = expected != null && Math.abs(gap - expected) <= Math.max(1.6, expected * 0.16);
  const singleSpaced = gap >= size * 0.75 && gap <= size * 1.7;
  if (!matchesPage && !singleSpaced) return false;
  const previousRight = lineRight(previous);
  const contentRight = Math.min(pageWidth - 36, ...group.map(columnEdge));
  // A line can end a little short of the margin and still continue the paragraph.
  const full = previousRight >= contentRight - Math.max(42, size * 3.4) && previousRight > lineLeft(previous) + size * 8;
  if (!full) return false;
  const nextLeft = lineLeft(next);
  const anchorLeft = group.length === 1 ? lineLeft(group[0]) : Math.min(...group.slice(1).map(lineLeft));
  if (group.length === 1) {
    const body = listBodyLeft(group[0]);
    const matchesBody = Math.abs(nextLeft - body) <= size * 0.8;
    const matchesMarker = nextLeft <= anchorLeft + size * 0.8 && anchorLeft - nextLeft <= Math.max(size * 4.5, 54);
    if (!matchesBody && !matchesMarker) return false;
  } else if (Math.abs(nextLeft - anchorLeft) > size * 0.8) return false;
  return true;
}

function isListMarker(text: string) {
  const value = text.trim();
  return /^[A-Za-z][.)]$/.test(value) || /^\d+[.)]?$/.test(value) || /^[([]?[ivxlcdm]+[.)\]]$/i.test(value);
}

function listBodyLeft(line: PdfWord[]) {
  const body = line.filter((word, index) => index > 0 || !isListMarker(word.text));
  return body.length > 0 ? Math.min(...body.map((word) => word.x)) : lineLeft(line);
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

function detectAlign(lines: PdfWord[][], pageWidth: number): PdfWord["align"] {
  const usable = lines.filter((line) => line.some((word) => word.text.trim()));
  if (usable.length < 2) return usable[0] && isPageCentered(usable[0], pageWidth) ? "center" : "left";
  const size = usable[0][0]?.fontSize ?? 12;
  const body = usable.length > 2 ? usable.slice(1, -1) : usable.slice(0, -1);
  const lefts = body.map(lineLeft);
  const rights = usable.slice(0, -1).map(lineRight);
  const leftAligned = Math.max(...lefts) - Math.min(...lefts) < 3;
  const rightAligned = Math.max(...rights) - Math.min(...rights) < 4;
  const indent = lineLeft(usable[0]) - Math.min(...lefts);
  if (leftAligned && rightAligned && indent < size * 5) return "justify";
  const allRights = usable.map(lineRight);
  const allLefts = usable.map(lineLeft);
  if (Math.max(...allRights) - Math.min(...allRights) < 3 && Math.max(...allLefts) - Math.min(...allLefts) > 6) return "right";
  const centers = usable.map((line) => (lineLeft(line) + lineRight(line)) / 2);
  if (Math.max(...centers) - Math.min(...centers) < 4 && Math.max(...allLefts) - Math.min(...allLefts) > 6) return "center";
  return "left";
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

  const shifts: { left: number; right: number; top: number; delta: number }[] = [];
  const columnShift = (list: PdfWord[]) => {
    const left = Math.min(...list.map((word) => word.source.x));
    const right = Math.max(...list.map((word) => word.source.x + word.source.width));
    const top = Math.min(...list.map((word) => word.source.y));
    return shifts
      .filter((shift) => shift.top < top - 1 && left < shift.right - 4 && right > shift.left + 4)
      .reduce((sum, shift) => sum + shift.delta, 0);
  };
  for (const list of blocks) {
    const delta = columnShift(list);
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
    const size = list[0]?.fontSize ?? 12;
    const top = Math.min(...list.map((word) => word.source.y));
    reflowBlock(list, delta, pageWidth, measure, localLeading(words, size, top));
    const oldTop = Math.min(...list.map((word) => word.source.y));
    const oldBottom = Math.max(...list.map((word) => word.source.y + word.source.height));
    const newBottom = Math.max(...list.map((word) => word.y + word.height));
    const growth = newBottom - (oldBottom + (Math.min(...list.map((word) => word.y)) - oldTop));
    // Only push blocks below when the paragraph actually gained or lost a line,
    // not for sub-point baseline jitter on a single-line edit.
    if (Math.abs(growth) > Math.max(4, size * 0.4)) {
      shifts.push({
        left: Math.min(...list.map((word) => word.source.x)),
        right: Math.max(...list.map((word) => word.source.x + word.source.width)),
        top: oldTop,
        delta: growth,
      });
    }
  }
}

export function editWord(words: PdfWord[], id: string, text: string, pageWidth: number, measure: Measure, split: boolean): PdfWord[] {
  const index = words.findIndex((word) => word.id === id);
  if (index < 0) return words;
  const next = words.slice();
  const seed = next[index];
  if (Math.abs(seed.angle || 0) > 2) {
    const updated = { ...seed, text: split ? text.trim() : text, reflow: false, pinned: true };
    updated.width = updated.text.trim() ? advance(updated, measure) : 0;
    next[index] = updated;
    return next;
  }
  const parts = split ? text.trim().split(/\s+/).filter(Boolean) : [text];
  if (split && parts.length === 0) {
    next[index] = { ...seed, text: "", reflow: true, pinned: false };
  } else {
    const created = parts.map((part, partIndex) => ({
      ...seed,
      id: partIndex === 0 ? seed.id : `${seed.id}-p${partIndex}`,
      text: part,
      originalText: partIndex === 0 ? seed.originalText : "",
      gapBefore: partIndex === 0 ? seed.gapBefore : seed.fontSize * 0.25,
      spaceBefore: partIndex === 0 ? seed.spaceBefore : true,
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

function reflowBlock(list: PdfWord[], delta: number, pageWidth: number, measure: Measure, fallback: number) {
  const ordered = list.slice().sort((a, b) => a.line - b.line || a.source.x - b.source.x || a.id.localeCompare(b.id));
  const alive = ordered.filter((word) => word.text.trim());
  if (alive.length === 0) {
    for (const word of ordered) word.width = 0;
    return;
  }
  const firstLine = ordered[0]?.line ?? 0;
  const firstWords = ordered.filter((word) => word.line === firstLine);
  const firstLeft = Math.min(...firstWords.map((word) => word.source.x));
  const bodyLeft = Math.min(...alive.map((word) => word.limitLeft ?? word.source.x));
  const later = ordered.filter((word) => word.line !== firstLine && word.text.trim());
  const firstToken = firstWords.find((word) => word.text.trim());
  // A list keeps the body indent. Any other paragraph keeps the first-line indent
  // on the first line only; wrapped lines go back to the margin the next lines used.
  const continuation = firstToken && isListMarker(firstToken.text)
    ? listBodyLeft(firstWords.filter((word) => word.text.trim()))
    : later.length > 0
      ? Math.min(...later.map((word) => word.source.x))
      : firstLeft;
  const align = alive.find((word) => word.align)?.align ?? "left";
  const anchor = alive.reduce((best, word) => (word.fontSize > best.fontSize ? word : best), alive[0]);
  let baselineY = anchor.source.y + (anchor.baseline || anchor.fontSize * 0.8) - (anchor.rise || 0) + delta;
  const sourceLeft = Math.min(...alive.map((word) => word.source.x));
  const sourceRight = Math.max(...alive.map((word) => word.source.x + word.source.width));
  const center = (sourceLeft + sourceRight) / 2;
  const centered = align === "center";
  const room = Math.max(48, Math.min(center, pageWidth - center) - 18);
  let left = centered ? 0 : firstLeft;
  let x = left;
  const lineHeight = lineGap(ordered, fallback);
  const wrapRight = centered ? room * 2 : wrapEdge(ordered, pageWidth);
  const space = typicalSpace(ordered);
  let lineWords: PdfWord[] = [];

  const finishLine = (isLast: boolean) => {
    if (lineWords.length === 0) return;
    const end = lineWords[lineWords.length - 1].x + lineWords[lineWords.length - 1].width;
    const extra = wrapRight - end;
    if (align === "justify" && !isLast && lineWords.length > 1 && extra > 0.4) {
      const stretchable = lineWords.filter((word, index) => index > 0 && word.spaceBefore !== false);
      const slots = Math.max(stretchable.length, 1);
      const add = extra / slots;
      let cursor = lineWords[0].x;
      for (let index = 1; index < lineWords.length; index += 1) {
        const word = lineWords[index];
        const previous = lineWords[index - 1];
        const baseGap = word.spaceBefore === false ? Math.min(word.gapBefore, 1.2) : space;
        cursor = previous.x + previous.width + baseGap + (word.spaceBefore === false ? 0 : add);
        word.x = cursor;
      }
    } else if (align === "right" && extra > 0) {
      for (const word of lineWords) word.x += extra;
    } else if (align === "center") {
      const width = end - lineWords[0].x;
      const shift = center - (lineWords[0].x + width / 2);
      for (const word of lineWords) word.x += shift;
    }
    lineWords = [];
  };

  for (const word of ordered) {
    if (!word.text.trim()) {
      word.width = 0;
      continue;
    }
    const width = advance(word, measure);
    const gap = x === left ? 0 : word.spaceBefore === false ? Math.min(Math.max(word.gapBefore, 0), 1.2) : word.gapBefore > 0.4 ? word.gapBefore : space;
    if (x !== left && x + gap + width > wrapRight + 0.6) {
      finishLine(false);
      left = centered ? 0 : continuation || bodyLeft;
      x = left;
      baselineY += lineHeight;
    }
    x += x === left ? 0 : gap;
    word.x = x;
    word.width = width;
    word.height = word.source.height || word.fontSize;
    word.y = baselineY + (word.rise || 0) - (word.baseline || word.fontSize * 0.8);
    x += width;
    lineWords.push(word);
  }
  finishLine(true);
}

function lineGap(words: PdfWord[], fallback: number) {
  const lines = [...new Set(words.map((word) => word.line))].sort((a, b) => a - b);
  const tops = lines.map((line) => Math.min(...words.filter((word) => word.line === line).map((word) => word.source.y)));
  const gaps: number[] = [];
  for (let index = 1; index < tops.length; index += 1) {
    const gap = tops[index] - tops[index - 1];
    if (gap > (words[0]?.fontSize ?? 12) * 0.85) gaps.push(gap);
  }
  if (gaps.length === 0) return fallback;
  gaps.sort((a, b) => a - b);
  return gaps[Math.floor(gaps.length / 2)];
}

function localLeading(words: PdfWord[], size: number, y: number) {
  const tops = [...new Set(words.filter((word) => !word.pinned && Math.abs(word.fontSize - size) < 0.6).map((word) => Math.round(word.source.y * 2) / 2))];
  let best = 0;
  for (const top of tops) {
    const gap = Math.abs(top - y);
    if (gap >= size * 0.85 && gap <= size * 2.6 && (best === 0 || gap < best)) best = gap;
  }
  if (best > 0) return best;
  const height = Math.max(...words.filter((word) => Math.abs(word.source.y - y) < 1.5).map((word) => word.source.height || size));
  return Math.max(height, size);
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
  const limits = words.map((word) => word.limitRight).filter((value): value is number => typeof value === "number" && value > 0);
  if (limits.length === 0) return pageWidth - 36;
  return Math.min(...limits);
}

function typicalSpace(words: PdfWord[]) {
  const gaps = words.map((word) => word.gapBefore).filter((gap) => gap > 0.4).sort((a, b) => a - b);
  if (gaps.length === 0) return (words[0]?.fontSize ?? 12) * 0.25;
  return gaps[Math.floor(gaps.length / 2)];
}

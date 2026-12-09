import { getDocument, OPS, PasswordResponses } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import type { RawWord } from "@/lib/pdf-editor/layout";

type PdfError = { error: string; message: string };

type EmbeddedFace = { fontFamily: string; fontWeight: number; fontStyle: "normal" | "italic"; data: string };

type Extracted = {
  pages: { width: number; height: number; rotation: number; matrix: null; words: RawWord[] }[];
  fonts: EmbeddedFace[];
};

type Edit = {
  page: number;
  source: { x: number; y: number; width: number; height: number };
  x: number;
  y: number;
  text: string;
  fontSize: number;
  fontFamily: string;
  fontWeight: number;
  fontStyle: string;
  color: string;
  baseline?: number;
  width?: number;
  fontResource?: string;
  underline?: boolean;
  underlineOffset?: number;
  underlineSize?: number;
  underlineColor?: string;
  strike?: boolean;
  strikeOffset?: number;
  strikeSize?: number;
  strikeColor?: string;
};

type TextItem = {
  str: string;
  transform: number[];
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
};

export async function extractPdfWords(bytes: Uint8Array, password = ""): Promise<Extracted | PdfError> {
  try {
    const task = getDocument({
      data: new Uint8Array(bytes),
      password: password || undefined,
      disableFontFace: false,
      useSystemFonts: false,
      fontExtraProperties: true,
    });
    const document = await task.promise;
    const pages: Extracted["pages"] = [];
    const fonts = new Map<string, EmbeddedFace>();
    for (let index = 1; index <= document.numPages; index += 1) {
      const page = await document.getPage(index);
      const view = page.view;
      const width = view[2] - view[0];
      const height = view[3] - view[1];
      const content = await page.getTextContent();
      const paint = await readPagePaint(page);
      for (const face of paint.fonts) if (!fonts.has(face.fontFamily)) fonts.set(face.fontFamily, face);
      pages.push({
        width,
        height,
        rotation: page.rotate || 0,
        matrix: null,
        words: wordsOnPage(content.items as TextItem[], content.styles, width, height, paint.cursor, paint.traits),
      });
    }
    if (!pages.some((page) => page.words.length > 0)) {
      return { error: "no_text", message: "This PDF has no editable text (scanned image). OCR is needed." };
    }
    return { pages, fonts: [...fonts.values()] };
  } catch (error) {
    return classify(error, password);
  }
}

export async function exportPdfEdits(
  bytes: Uint8Array,
  edits: Edit[],
  password = "",
): Promise<{ bytes: Uint8Array; warnings: string[] } | PdfError> {
  const warnings: string[] = [];
  let document;
  const embedded = await fontFiles(bytes, edits.map((edit) => edit.page));
  try {
    document = await PDFDocument.load(bytes);
    document.registerFontkit(fontkit);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/encrypt/i.test(message)) {
      return {
        error: "encrypted",
        message: password ? "That password did not open the PDF." : "This PDF needs a password.",
      };
    }
    return { error: "damaged", message: "The edited PDF could not be built." };
  }
  const fonts = new Map<string, PDFFont>();
  const fontFor = async (edit: Edit, preferEmbedded: boolean) => {
    const resource = preferEmbedded ? edit.fontResource || "" : "";
    const key = resource || `standard:${familyKind(edit.fontFamily)}:${edit.fontWeight >= 700}:${edit.fontStyle === "italic"}`;
    const cached = fonts.get(key);
    if (cached) return cached;
    const bytesForFont = resource ? embedded.get(resource) : undefined;
    const face = bytesForFont ? await document.embedFont(bytesForFont, { subset: true }) : await document.embedFont(standardFont(edit));
    fonts.set(key, face);
    return face;
  };
  const byPage = new Map<number, Edit[]>();
  for (const edit of edits) {
    const list = byPage.get(edit.page) ?? [];
    list.push(edit);
    byPage.set(edit.page, list);
  }
  try {
    for (const [index, list] of byPage) {
      if (index < 0 || index >= document.getPageCount()) continue;
      const page = document.getPage(index);
      const height = page.getHeight();
      for (const edit of list) cover(page, edit, height);
      for (const edit of list) {
        const text = edit.text ?? "";
        if (!text.trim()) continue;
        const baseline = edit.baseline || edit.fontSize * 0.8;
        const drawn = await drawFitted(page, edit, text, height, baseline, fontFor);
        if (drawn === "standard") warnings.push(`“${text}” was redrawn in a standard font because the original font could not draw it.`);
        if (!drawn) warnings.push(`“${text}” could not be drawn.`);
        if (drawn) drawRules(page, edit, text, height, await fontFor(edit, drawn === "embedded"));
      }
    }
    return { bytes: await document.save(), warnings };
  } catch {
    return { error: "damaged", message: "The edited PDF could not be built." };
  }
}

function wordsOnPage(
  items: TextItem[],
  styles: Record<string, { ascent?: number; descent?: number; fontFamily?: string }>,
  pageWidth: number,
  pageHeight: number,
  colors: TextCursor,
  traits: Map<string, FontTraits>,
) {
  const words: RawWord[] = [];
  for (const item of items) {
    const paint = colors.take(item.str || "", item.width || 0);
    if (!item.str?.trim()) continue;
    const style = styles[item.fontName] ?? {};
    const fontSize = Math.hypot(item.transform[0] || 0, item.transform[1] || 0) || item.height || 12;
    const ascent = ratio(style.ascent, 0.8);
    const descent = ratio(style.descent, -0.2);
    const face = faceFrom(style.fontFamily || "");
    const fontResource = paint.font || item.fontName || "";
    const trait = fontResource ? traits.get(fontResource) : undefined;
    const y = pageHeight - item.transform[5] - ascent * fontSize;
    const height = Math.max((ascent - descent) * fontSize, fontSize * 0.8);
    const baseline = ascent * fontSize;
    const chars = Math.max(item.str.length, 1);
    const average = item.width / chars;
    const parts = item.str.split(/(\s+)/).filter(Boolean);
    const hasPaint = paint.advances.length === item.str.length;
    const rawWidths = !hasPaint ? parts.map(proportionalWidth) : null;
    const rawTotal = rawWidths ? rawWidths.reduce((total, value) => total + value, 0) : 0;
    let cursor = item.transform[4];
    let pendingSpace = false;
    let charIndex = 0;
    for (let partIndex = 0; partIndex < parts.length; partIndex += 1) {
      const part = parts[partIndex];
      const slice = hasPaint ? paint.advances.slice(charIndex, charIndex + part.length) : [];
      const width = hasPaint
        ? slice.reduce((total, value) => total + value, 0)
        : rawWidths && rawTotal > 0
          ? (rawWidths[partIndex] / rawTotal) * item.width
          : part.length * average;
      charIndex += part.length;
      if (/^\s+$/.test(part)) {
        cursor += width;
        pendingSpace = true;
        continue;
      }
      words.push({
        text: part,
        x: round(cursor),
        y: round(y),
        width: round(Math.max(width, 0.5)),
        height: round(height),
        fontSize: round(fontSize),
        fontFamily: face.fontFamily,
        fontWeight: trait ? (trait.bold ? 700 : 400) : face.fontWeight,
        fontStyle: trait ? (trait.italic ? "italic" : "normal") : face.fontStyle,
        color: paint.color,
        fontResource: fontResource || undefined,
        block: 0,
        line: 0,
        baseline: round(baseline),
        spaceBefore: pendingSpace,
        angle: 0,
        limitLeft: 36,
        limitRight: Math.max(pageWidth - 36, cursor + width),
      });
      cursor += width;
      pendingSpace = false;
    }
  }
  words.sort((a, b) => a.y - b.y || a.x - b.x);
  let block = 0;
  let previous = -1;
  for (const word of words) {
    if (previous >= 0 && word.y - previous > Math.max(word.fontSize * 0.45, 3)) block += 1;
    word.block = block;
    previous = word.y;
  }
  return words;
}

// Proportional fallback when a PDF text item has no per-glyph advances
// (common on subsetted CID fonts), so spaces do not steal width from words.
function proportionalWidth(text: string) {
  let total = 0;
  for (const char of text) {
    if (char === " ") total += 0.34;
    else if (/[ilI.,;:'!|[\]()]/.test(char)) total += 0.42;
    else if (/[MWmw]/.test(char)) total += 1.25;
    else if (/[A-Z]/.test(char)) total += 0.95;
    else if (/[0-9]/.test(char)) total += 0.72;
    else total += 0.68;
  }
  return Math.max(total, 0.2);
}

type TextCursor = { take(fragment: string, itemWidth: number): { color: string; font: string; advances: number[] } };

type PaintPage = {
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs: { get(name: string): { data?: Uint8Array; bold?: boolean; italic?: boolean } };
};

type FontTraits = { bold: boolean; italic: boolean; measure?: (text: string) => number };

// pdf.js does not expose bold/italic for embedded fonts, so read them from the
// font program itself (its name and OS/2 weight class).
function fontTraits(bytes: Uint8Array, face: { bold?: boolean; italic?: boolean }): FontTraits {
  let name = "";
  let weight = 400;
  let angle = 0;
  let measure: ((text: string) => number) | undefined;
  try {
    const parsed = fontkit.create(Buffer.from(bytes)) as unknown as {
      fullName?: string;
      postscriptName?: string;
      italicAngle?: number;
      "OS/2"?: { usWeightClass?: number };
      layout?: (text: string) => { advanceWidth?: number };
    };
    name = `${parsed.fullName ?? ""} ${parsed.postscriptName ?? ""}`;
    weight = parsed["OS/2"]?.usWeightClass ?? 400;
    angle = parsed.italicAngle ?? 0;
    if (typeof parsed.layout === "function") {
      measure = (text: string) => {
        try {
          return parsed.layout!(text)?.advanceWidth ?? 0;
        } catch {
          return 0;
        }
      };
    }
  } catch {
    name = "";
  }
  return {
    bold: face.bold === true || weight >= 600 || /bold|black|semibold|demi|heavy/i.test(name),
    italic: face.italic === true || angle !== 0 || /italic|oblique/i.test(name),
    measure,
  };
}

async function readPagePaint(page: PaintPage): Promise<{ cursor: TextCursor; fonts: EmbeddedFace[]; traits: Map<string, FontTraits> }> {
  const blank = { cursor: { take: fallbackPaint }, fonts: [] as EmbeddedFace[], traits: new Map<string, FontTraits>() };
  try {
    const list = await page.getOperatorList();
    let fill = "#000000";
    const stack: string[] = [];
    let fontSize = 12;
    let fontName = "";
    let horizontal = 1;
    let charSpacing = 0;
    let wordSpacing = 0;
    let source = "";
    const colors: string[] = [];
    const advances: number[] = [];
    const faces: string[] = [];
    const used = new Set<string>();
    for (let index = 0; index < list.fnArray.length; index += 1) {
      const fn = list.fnArray[index];
      const args = list.argsArray[index] as unknown[] | undefined;
      if (fn === OPS.save) stack.push(fill);
      else if (fn === OPS.restore) fill = stack.pop() ?? "#000000";
      else if (fn === OPS.setFont) {
        fontName = String(args?.[0] || "");
        fontSize = Number(args?.[1]) || fontSize;
        if (fontName) used.add(fontName);
      } else if (fn === OPS.setHScale) horizontal = (Number(args?.[0]) || 100) / 100;
      else if (fn === OPS.setCharSpacing) charSpacing = Number(args?.[0]) || 0;
      else if (fn === OPS.setWordSpacing) wordSpacing = Number(args?.[0]) || 0;
      else if (fn === OPS.setFillRGBColor) {
        const next = args?.[0];
        if (typeof next === "string" && /^#[0-9a-fA-F]{6}$/.test(next)) fill = next.toLowerCase();
      } else if (fn === OPS.showText) {
        let pending = 0;
        const unit = (fontSize / 1000) * horizontal;
        for (const glyph of Array.isArray(args?.[0]) ? args[0] : []) {
          if (typeof glyph === "number") {
            pending += -glyph * unit;
            continue;
          }
          const unicode = glyph && typeof glyph === "object" && "unicode" in glyph ? String(glyph.unicode || "") : "";
          const units = glyph && typeof glyph === "object" && "width" in glyph ? Number(glyph.width) || 0 : 0;
          const chars = [...unicode];
          if (chars.length === 0) continue;
          chars.forEach((char, charIndex) => {
            const extra = char === " " ? wordSpacing * horizontal : 0;
            const width = charIndex === 0 ? units * unit + charSpacing * horizontal + extra + pending : 0;
            pending = 0;
            source += char;
            colors.push(fill);
            advances.push(width);
            faces.push(fontName);
          });
        }
      }
    }
    let cursor = 0;
    const fonts: EmbeddedFace[] = [];
    const traits = new Map<string, FontTraits>();
    for (const name of used) {
      try {
        const face = page.commonObjs.get(name);
        const bytes = face?.data instanceof Uint8Array ? new Uint8Array(face.data) : null;
        if (!bytes?.length) continue;
        const trait = fontTraits(bytes, face);
        traits.set(name, trait);
        fonts.push({
          fontFamily: name,
          fontWeight: trait.bold ? 700 : 400,
          fontStyle: trait.italic ? "italic" : "normal",
          data: Buffer.from(bytes).toString("base64"),
        });
      } catch {
        continue;
      }
    }
    return {
      fonts,
      traits,
      cursor: {
        take(fragment, itemWidth) {
          if (!fragment) return { color: "#000000", font: "", advances: [] };
          const at = source.startsWith(fragment, cursor) ? cursor : source.indexOf(fragment, cursor);
          if (at < 0 || (at !== cursor && at - cursor > 12)) return fallbackPaint(fragment, itemWidth);
          const slice = advances.slice(at, at + fragment.length);
          const sum = slice.reduce((total, width) => total + width, 0);
          const scale = sum > 0.2 && itemWidth > 0 ? itemWidth / sum : 1;
          let color = "#000000";
          let font = "";
          for (let index = 0; index < fragment.length; index += 1) {
            if (!/\s/.test(fragment[index] || "")) {
              color = colors[at + index] || "#000000";
              font = faces[at + index] || "";
              break;
            }
          }
          cursor = at + fragment.length;
          return { color, font, advances: slice.map((width) => width * scale) };
        },
      },
    };
  } catch {
    return blank;
  }
}

function fallbackPaint(_fragment: string, _itemWidth: number) {
  return { color: "#000000", font: "", advances: [] as number[] };
}

async function fontFiles(bytes: Uint8Array, pages: number[]) {
  const files = new Map<string, Uint8Array>();
  const wanted = new Set(pages.filter((page) => page >= 0));
  if (wanted.size === 0) return files;
  try {
    const task = getDocument({ data: new Uint8Array(bytes), disableFontFace: false, useSystemFonts: false, fontExtraProperties: true });
    const document = await task.promise;
    for (const index of wanted) {
      if (index >= document.numPages) continue;
      const page = await document.getPage(index + 1);
      const list = await page.getOperatorList();
      for (let op = 0; op < list.fnArray.length; op += 1) {
        if (list.fnArray[op] !== OPS.setFont) continue;
        const name = String((list.argsArray[op] as unknown[] | undefined)?.[0] || "");
        if (!name || files.has(name)) continue;
        try {
          const face = page.commonObjs.get(name) as { data?: Uint8Array };
          if (face?.data instanceof Uint8Array && face.data.length > 0) files.set(name, new Uint8Array(face.data));
        } catch {
          continue;
        }
      }
    }
  } catch {
    return files;
  }
  return files;
}

async function drawFitted(
  page: PDFPage,
  edit: Edit,
  text: string,
  pageHeight: number,
  baseline: number,
  fontFor: (edit: Edit, preferEmbedded: boolean) => Promise<PDFFont>,
) {
  const options = (font: PDFFont) => ({
    x: edit.x,
    y: pageHeight - (edit.y + baseline),
    size: edit.fontSize || 12,
    font,
    color: colorOf(edit.color),
  });
  try {
    page.drawText(text, options(await fontFor(edit, true)));
    return "embedded" as const;
  } catch {
    try {
      page.drawText(text, options(await fontFor(edit, false)));
      return "standard" as const;
    } catch {
      return null;
    }
  }
}


// Underline and strikethrough are drawn from the new text's width, the same as
// the local Python export, so the line stops where the new word stops.
function drawRules(page: PDFPage, edit: Edit, text: string, pageHeight: number, font: PDFFont) {
  const size = edit.fontSize || 12;
  let width = 0;
  try {
    width = font.widthOfTextAtSize(text, size);
  } catch {
    return;
  }
  if (width <= 0) return;
  if (edit.underline) {
    const y = pageHeight - (edit.y + (edit.underlineOffset || size));
    page.drawLine({
      start: { x: edit.x, y },
      end: { x: edit.x + width, y },
      thickness: edit.underlineSize || 0.6,
      color: colorOf(edit.underlineColor || edit.color),
    });
  }
  if (edit.strike) {
    const y = pageHeight - (edit.y + (edit.strikeOffset || size * 0.55));
    page.drawLine({
      start: { x: edit.x, y },
      end: { x: edit.x + width, y },
      thickness: edit.strikeSize || 0.7,
      color: colorOf(edit.strikeColor || edit.color),
    });
  }
}

function cover(page: PDFPage, edit: Edit, pageHeight: number) {
  const size = edit.fontSize || 12;
  const baseline = edit.baseline || size * 0.8;
  if (edit.source) white(page, edit.source, edit.source.y + baseline, size, pageHeight);
  if (edit.width && edit.width > 0) {
    const height = edit.source?.height || size;
    white(page, { x: edit.x, y: edit.y, width: edit.width, height }, edit.y + baseline, size, pageHeight);
  }
}

// A white box that covers the word's caps and descenders but stops above the
// line before it. Neighbouring lines can have font boxes that overlap by a few
// points, so the full font height would whiteout their letters.
function white(
  page: PDFPage,
  box: { x: number; y: number; width: number; height: number } | undefined,
  base: number,
  size: number,
  pageHeight: number,
) {
  if (!box || box.width <= 0 || box.height <= 0) return;
  const top = Math.max(box.y + 0.3, base - size * 0.8);
  const bottom = box.y + box.height + 0.4;
  if (bottom <= top) return;
  page.drawRectangle({
    x: box.x - 0.4,
    y: pageHeight - bottom,
    width: box.width + 0.8,
    height: bottom - top,
    color: rgb(1, 1, 1),
    borderWidth: 0,
  });
}

function standardFont(edit: Edit) {
  const kind = familyKind(edit.fontFamily);
  const bold = edit.fontWeight >= 700;
  const italic = edit.fontStyle === "italic";
  if (kind === "mono") {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (kind === "sans") {
    if (bold && italic) return StandardFonts.HelveticaBoldOblique;
    if (bold) return StandardFonts.HelveticaBold;
    if (italic) return StandardFonts.HelveticaOblique;
    return StandardFonts.Helvetica;
  }
  if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
  if (bold) return StandardFonts.TimesRomanBold;
  if (italic) return StandardFonts.TimesRomanItalic;
  return StandardFonts.TimesRoman;
}

function familyKind(name: string) {
  const lowered = name.toLowerCase();
  if (/cour|mono|consol|code|typewriter/.test(lowered)) return "mono";
  if (/arial|helv|sans|calibri|gothic|verdana/.test(lowered)) return "sans";
  return "serif";
}

function faceFrom(family: string) {
  const blob = family.toLowerCase();
  const italic = /italic|oblique/.test(blob);
  const bold = /bold|black|semibold|demi/.test(blob);
  let fontFamily = "Times New Roman";
  if (/sans|arial|helvetica|calibri/.test(blob)) fontFamily = "Arial";
  else if (/mono|courier|consol/.test(blob)) fontFamily = "Courier New";
  return { fontFamily, fontWeight: bold ? 700 : 400, fontStyle: italic ? ("italic" as const) : ("normal" as const) };
}

function ratio(value: number | undefined, fallback: number) {
  if (typeof value !== "number" || !Number.isFinite(value) || Math.abs(value) > 3) return fallback;
  return value;
}

function colorOf(value: string) {
  const raw = (value || "#000000").replace("#", "");
  if (raw.length !== 6) return rgb(0, 0, 0);
  return rgb(parseInt(raw.slice(0, 2), 16) / 255, parseInt(raw.slice(2, 4), 16) / 255, parseInt(raw.slice(4, 6), 16) / 255);
}

function classify(error: unknown, password: string): PdfError {
  const name = error instanceof Error ? error.name : "";
  const code = (error as { code?: number } | null)?.code;
  if (name === "PasswordException" || code === PasswordResponses.NEED_PASSWORD || code === PasswordResponses.INCORRECT_PASSWORD) {
    return {
      error: "encrypted",
      message: password ? "That password did not open the PDF." : "This PDF needs a password.",
    };
  }
  if (name === "InvalidPDFException") return { error: "not_pdf", message: "That file is not a PDF." };
  return { error: "damaged", message: "That PDF is damaged and could not be repaired." };
}

function round(value: number) {
  return Math.round(value * 100) / 100;
}

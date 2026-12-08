import { getDocument, OPS, PasswordResponses } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { RawWord } from "@/lib/pdf-editor/layout";

type PdfError = { error: string; message: string };

type Extracted = {
  pages: { width: number; height: number; rotation: number; matrix: null; words: RawWord[] }[];
  fonts: [];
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
      disableFontFace: true,
      useSystemFonts: false,
    });
    const document = await task.promise;
    const pages: Extracted["pages"] = [];
    for (let index = 1; index <= document.numPages; index += 1) {
      const page = await document.getPage(index);
      const view = page.view;
      const width = view[2] - view[0];
      const height = view[3] - view[1];
      const content = await page.getTextContent();
      const colors = await readFillColors(page);
      pages.push({
        width,
        height,
        rotation: page.rotate || 0,
        matrix: null,
        words: wordsOnPage(content.items as TextItem[], content.styles, width, height, colors),
      });
    }
    if (!pages.some((page) => page.words.length > 0)) {
      return { error: "no_text", message: "This PDF has no editable text (scanned image). OCR is needed." };
    }
    return { pages, fonts: [] };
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
  try {
    document = await PDFDocument.load(bytes);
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
  const fontFor = async (edit: Edit) => {
    const key = `${familyKind(edit.fontFamily)}:${edit.fontWeight >= 700}:${edit.fontStyle === "italic"}`;
    const cached = fonts.get(key);
    if (cached) return cached;
    const embedded = await document.embedFont(standardFont(edit));
    fonts.set(key, embedded);
    return embedded;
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
        try {
          const font = await fontFor(edit);
          const baseline = edit.baseline || edit.fontSize * 0.8;
          page.drawText(text, {
            x: edit.x,
            y: height - (edit.y + baseline),
            size: edit.fontSize || 12,
            font,
            color: colorOf(edit.color),
          });
        } catch {
          warnings.push(`“${text}” could not be drawn with a standard font.`);
        }
      }
    }
    if (warnings.length === 0 && edits.length > 0) {
      warnings.push("Edited words were redrawn in a standard font. Images and the rest of the page were kept.");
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
  colors: ColorCursor,
) {
  const words: RawWord[] = [];
  for (const item of items) {
    const color = colors.take(item.str || "");
    if (!item.str?.trim()) continue;
    const style = styles[item.fontName] ?? {};
    const fontSize = Math.hypot(item.transform[0] || 0, item.transform[1] || 0) || item.height || 12;
    const ascent = ratio(style.ascent, 0.8);
    const descent = ratio(style.descent, -0.2);
    const face = faceFrom(style.fontFamily || "");
    const y = pageHeight - item.transform[5] - ascent * fontSize;
    const height = Math.max((ascent - descent) * fontSize, fontSize * 0.8);
    const baseline = ascent * fontSize;
    const chars = Math.max(item.str.length, 1);
    const advance = item.width / chars;
    let cursor = item.transform[4];
    let pendingSpace = false;
    for (const part of item.str.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) {
        cursor += part.length * advance;
        pendingSpace = true;
        continue;
      }
      const width = Math.max(part.length * advance, 0.5);
      words.push({
        text: part,
        x: round(cursor),
        y: round(y),
        width: round(width),
        height: round(height),
        fontSize: round(fontSize),
        fontFamily: face.fontFamily,
        fontWeight: face.fontWeight,
        fontStyle: face.fontStyle,
        color,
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

type ColorCursor = { take(fragment: string): string };

async function readFillColors(page: { getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }> }): Promise<ColorCursor> {
  try {
    const list = await page.getOperatorList();
    let fill = "#000000";
    const stack: string[] = [];
    let source = "";
    const colors: string[] = [];
    for (let index = 0; index < list.fnArray.length; index += 1) {
      const fn = list.fnArray[index];
      const args = list.argsArray[index] as unknown[] | undefined;
      if (fn === OPS.save) stack.push(fill);
      else if (fn === OPS.restore) fill = stack.pop() ?? "#000000";
      else if (fn === OPS.setFillRGBColor) {
        const next = args?.[0];
        if (typeof next === "string" && /^#[0-9a-fA-F]{6}$/.test(next)) fill = next.toLowerCase();
      } else if (fn === OPS.showText) {
        const text = glyphText(args?.[0]);
        source += text;
        for (let char = 0; char < text.length; char += 1) colors.push(fill);
      }
    }
    let cursor = 0;
    return {
      take(fragment) {
        if (!fragment) return "#000000";
        let at = source.startsWith(fragment, cursor) ? cursor : source.indexOf(fragment, cursor);
        if (at < 0 || (at !== cursor && at - cursor > 12)) return "#000000";
        let color = "#000000";
        for (let index = at; index < at + fragment.length; index += 1) {
          if (!/\s/.test(fragment[index - at] || "")) {
            color = colors[index] || "#000000";
            break;
          }
        }
        cursor = at + fragment.length;
        return color;
      },
    };
  } catch {
    return { take: () => "#000000" };
  }
}

function glyphText(glyphs: unknown) {
  if (!Array.isArray(glyphs)) return "";
  let text = "";
  for (const glyph of glyphs) {
    if (typeof glyph === "string") text += glyph;
    else if (glyph && typeof glyph === "object" && "unicode" in glyph) text += String((glyph as { unicode?: string }).unicode || "");
  }
  return text;
}

function cover(page: PDFPage, edit: Edit, pageHeight: number) {
  const box = edit.source;
  if (!box || box.width <= 0 || box.height <= 0) return;
  page.drawRectangle({
    x: box.x - 0.6,
    y: pageHeight - (box.y + box.height) - 0.6,
    width: box.width + 1.2,
    height: box.height + 1.2,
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

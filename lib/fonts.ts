import path from "path";

/** System fonts are loaded at render time and are not committed. */
export const SYSTEM_FONTS = {
  garamond: "GARA.TTF",
  garamondBold: "GARABD.TTF",
  garamondItalic: "GARAIT.TTF",
  times: "times.ttf",
  timesBold: "timesbd.ttf",
  timesItalic: "timesi.ttf",
  timesBoldItalic: "timesbi.ttf",
  arial: "arial.ttf",
  arialBold: "arialbd.ttf",
  arialItalic: "ariali.ttf",
  arialBoldItalic: "arialbi.ttf",
  calibri: "calibri.ttf",
  calibriBold: "calibrib.ttf",
  calibriItalic: "calibrii.ttf",
  calibriBoldItalic: "calibriz.ttf",
} as const;

export type SystemFontFile = (typeof SYSTEM_FONTS)[keyof typeof SYSTEM_FONTS];

const WINDOWS_FONTS = "C:\\Windows\\Fonts";

export function systemFontPath(file: SystemFontFile): string {
  return path.join(WINDOWS_FONTS, file);
}

export function systemFontFileUrl(file: SystemFontFile): string {
  return `/api/system-font/${file}`;
}

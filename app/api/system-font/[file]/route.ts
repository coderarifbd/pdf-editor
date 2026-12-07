import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { SYSTEM_FONTS, systemFontPath, type SystemFontFile } from "@/lib/fonts";

const ALLOWED = new Map<string, SystemFontFile>(
  Object.values(SYSTEM_FONTS).map((file) => [file.toLowerCase(), file]),
);

export async function GET(
  _request: Request,
  context: { params: Promise<{ file: string }> },
) {
  const { file } = await context.params;
  const resolved = ALLOWED.get(file.toLowerCase());
  if (!resolved) {
    return new NextResponse("Not found", { status: 404 });
  }

  const bytes = await readFile(systemFontPath(resolved));
  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "font/ttf",
      "Cache-Control": "public, max-age=86400",
    },
  });
}

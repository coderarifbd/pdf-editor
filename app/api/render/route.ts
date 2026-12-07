import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { compileOrder } from "@/lib/compile-order";
import { exportFilename } from "@/lib/filename";
import { renderOrderPdf } from "@/lib/render";

export async function POST(request: Request) {
  try {
    const { html, ecfPrefix, document } = compileOrder(await request.json());
    const pdf = await renderOrderPdf(html, ecfPrefix);
    const filename = exportFilename(document);
    recordExport(filename);
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", issues: error.issues }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "Render failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

function recordExport(filename: string) {
  const directory = path.join(process.cwd(), "data");
  mkdirSync(directory, { recursive: true });
  const file = path.join(directory, "export-log.json");
  const current = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as unknown[]) : [];
  current.unshift({ at: new Date().toISOString(), filename });
  writeFileSync(file, JSON.stringify(current.slice(0, 100), null, 2));
}

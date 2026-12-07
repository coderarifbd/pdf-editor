import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { compileOrder } from "@/lib/compile-order";
import { previewOrderHtml } from "@/lib/render";

export async function POST(request: Request) {
  try {
    const { html, ecfPrefix } = compileOrder(await request.json());
    return new NextResponse(previewOrderHtml(html, ecfPrefix), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json({ error: "Validation failed", issues: error.issues }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "Preview failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

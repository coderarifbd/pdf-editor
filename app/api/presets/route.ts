import { readFileSync } from "node:fs";
import path from "node:path";
import { connection, NextResponse } from "next/server";

export async function GET() {
  await connection();
  const raw = readFileSync(path.join(process.cwd(), "data", "presets.json"), "utf8");
  return new NextResponse(raw, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

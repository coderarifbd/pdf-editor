import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { connection, NextResponse } from "next/server";

export async function GET() {
  await connection();
  const file = path.join(process.cwd(), "data", "export-log.json");
  const raw = existsSync(file) ? readFileSync(file, "utf8") : "[]";
  return new NextResponse(raw, {
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

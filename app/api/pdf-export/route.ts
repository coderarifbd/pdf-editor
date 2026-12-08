import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { exportPdfEdits } from "@/lib/pdf-editor/server-pdf";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  const editsRaw = form.get("edits");
  if (!(file instanceof File) || typeof editsRaw !== "string") {
    return NextResponse.json({ error: "unknown", message: "The edited PDF could not be built." }, { status: 400 });
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const password = String(form.get("password") || "");
  let edits: Parameters<typeof exportPdfEdits>[1];
  try {
    const parsed = JSON.parse(editsRaw) as Parameters<typeof exportPdfEdits>[1];
    if (!Array.isArray(parsed)) throw new Error("edits");
    edits = parsed;
  } catch {
    return NextResponse.json({ error: "unknown", message: "The edited PDF could not be built." }, { status: 400 });
  }
  if (process.env.VERCEL) return pdfResponse(await exportPdfEdits(bytes, edits, password));

  const dir = await mkdtemp(path.join(os.tmpdir(), "pdf-export-"));
  const pdfPath = path.join(dir, "source.pdf");
  const editsPath = path.join(dir, "edits.json");
  const outPath = path.join(dir, "out.pdf");
  try {
    await writeFile(pdfPath, Buffer.from(bytes));
    await writeFile(editsPath, editsRaw);
    const script = path.join(process.cwd(), "scripts", "export-pdf-edits.py");
    const result = await runPython(script, [pdfPath, editsPath, outPath], password);
    if (result.code !== 0) {
      const payload = parsePayload(result.stdout) ?? { error: "unknown", message: "The edited PDF could not be built." };
      console.error(result.stderr);
      return NextResponse.json({ error: payload.error, message: payload.message }, { status: 422 });
    }
    const pdf = await readFile(outPath);
    const warnings = parsePayload(result.stdout)?.warnings ?? [];
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "X-Export-Warnings": encodeURIComponent(JSON.stringify(warnings)),
      },
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("Python is not available")) {
      return pdfResponse(await exportPdfEdits(bytes, edits, password));
    }
    console.error(error);
    return NextResponse.json({ error: "unknown", message: "The edited PDF could not be built." }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function pdfResponse(result: { bytes: Uint8Array; warnings: string[] } | { error: string; message: string }) {
  if ("error" in result) {
    const status = result.error === "encrypted" ? 401 : 422;
    return NextResponse.json({ error: result.error, message: result.message }, { status });
  }
  return new NextResponse(new Uint8Array(result.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "X-Export-Warnings": encodeURIComponent(JSON.stringify(result.warnings)),
    },
  });
}

function parsePayload(stdout: string): { error?: string; message?: string; warnings?: string[] } | null {
  try {
    return JSON.parse(stdout) as { error?: string; message?: string; warnings?: string[] };
  } catch {
    return null;
  }
}

function runPython(script: string, args: string[], password: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn("python", [script, ...args], {
      windowsHide: true,
      env: { ...process.env, PDF_PASSWORD: password },
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", () => reject(new Error("Python is not available.")));
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
  });
}

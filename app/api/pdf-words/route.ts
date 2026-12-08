import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";
import { extractPdfWords } from "@/lib/pdf-editor/server-pdf";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload a PDF file." }, { status: 400 });
  }
  if (file.size > 40 * 1024 * 1024) {
    return NextResponse.json({ error: "PDF must be under 40 MB." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const password = String(form.get("password") || "");
  if (process.env.VERCEL) return respond(await extractPdfWords(bytes, password));

  const dir = await mkdtemp(path.join(os.tmpdir(), "pdf-words-"));
  const pdfPath = path.join(dir, "upload.pdf");
  try {
    await writeFile(pdfPath, Buffer.from(bytes));
    const script = path.join(process.cwd(), "scripts", "extract-pdf-words.py");
    const result = await runPython(script, pdfPath, password);
    const payload = parsePayload(result.stdout);
    if (!payload) {
      console.error(result.stderr);
      return NextResponse.json({ error: "unknown", message: "Could not read that PDF." }, { status: 500 });
    }
    if (payload.error) {
      console.error(result.stderr);
      return NextResponse.json({ error: payload.error, message: payload.message }, { status: statusFor(payload.error) });
    }
    return NextResponse.json(payload);
  } catch (error) {
    if (error instanceof Error && error.message.includes("Python is not available")) {
      return respond(await extractPdfWords(bytes, password));
    }
    console.error(error);
    return NextResponse.json({ error: "unknown", message: "Could not read that PDF." }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function respond(payload: { error?: string; message?: string } | { pages: unknown }) {
  if ("error" in payload && payload.error) {
    return NextResponse.json(
      { error: payload.error, message: payload.message },
      { status: statusFor(payload.error) },
    );
  }
  return NextResponse.json(payload);
}

function statusFor(code: string) {
  if (code === "not_pdf") return 415;
  if (code === "encrypted") return 401;
  if (code === "damaged" || code === "no_text") return 422;
  return 500;
}

function parsePayload(stdout: string): { error?: string; message?: string } | null {
  try {
    return JSON.parse(stdout) as { error?: string; message?: string };
  } catch {
    return null;
  }
}

function runPython(script: string, pdfPath: string, password: string) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn("python", [script, pdfPath], {
      windowsHide: true,
      env: { ...process.env, PDF_PASSWORD: password },
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", () => reject(new Error("Python is not available, so the PDF words could not be read.")));
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout: Buffer.concat(out).toString("utf8"), stderr: Buffer.concat(err).toString("utf8") });
    });
  });
}

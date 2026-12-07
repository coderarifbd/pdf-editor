import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { NextResponse } from "next/server";

export async function POST(request: Request) {
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Upload a PDF file." }, { status: 400 });
  }
  if (file.size > 40 * 1024 * 1024) {
    return NextResponse.json({ error: "PDF must be under 40 MB." }, { status: 400 });
  }

  const dir = await mkdtemp(path.join(os.tmpdir(), "pdf-words-"));
  const pdfPath = path.join(dir, "upload.pdf");
  try {
    await writeFile(pdfPath, Buffer.from(await file.arrayBuffer()));
    const script = path.join(process.cwd(), "scripts", "extract-pdf-words.py");
    const stdout = await runPython(script, pdfPath);
    return NextResponse.json(JSON.parse(stdout));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not read that PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function runPython(script: string, pdfPath: string) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn("python", [script, pdfPath], { windowsHide: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", () => reject(new Error("Python is not available, so the PDF words could not be read.")));
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(Buffer.concat(err).toString("utf8").trim() || "Could not read the words in that PDF."));
        return;
      }
      resolve(Buffer.concat(out).toString("utf8"));
    });
  });
}

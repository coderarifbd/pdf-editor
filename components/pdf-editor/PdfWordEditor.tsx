"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { editWord, prepareWords, wordMoved, type Measure, type PdfWord, type RawWord } from "@/lib/pdf-editor/layout";

const RENDER = 2;

type PageModel = { width: number; height: number; words: PdfWord[] };

type EditSession = { page: number; id: string; before: string };

export function PdfWordEditor() {
  const [pages, setPages] = useState<PageModel[]>([]);
  const [fileName, setFileName] = useState("");
  const [status, setStatus] = useState("Upload a PDF, then click a word.");
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState(1);
  const [edit, setEdit] = useState<EditSession | null>(null);
  const [notice, setNotice] = useState<PdfWord | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const bytesRef = useRef<Uint8Array | null>(null);
  const measureRef = useRef<CanvasRenderingContext2D | null>(null);
  const editRef = useRef<EditSession | null>(null);
  const draftRef = useRef("");
  const pagesRef = useRef<PageModel[]>([]);
  const pastRef = useRef<PageModel[][]>([]);
  const futureRef = useRef<PageModel[][]>([]);
  const pendingRef = useRef<PageModel[] | null>(null);
  const sessionRef = useRef(false);
  pagesRef.current = pages;
  const [steps, setSteps] = useState({ undo: 0, redo: 0 });
  editRef.current = edit;

  const measure = useCallback<Measure>((word) => {
    if (!measureRef.current) {
      const canvas = document.createElement("canvas");
      measureRef.current = canvas.getContext("2d");
    }
    const context = measureRef.current;
    if (!context) return word.fontSize * word.text.length * 0.5;
    context.font = fontCss(word, word.fontSize);
    return context.measureText(word.text).width;
  }, []);

  useEffect(() => {
    const node = frameRef.current;
    if (!node || pages.length === 0) return;
    const apply = () => {
      const pageWidth = pages[0]?.width ?? 612;
      setScale(Math.min(1.35, Math.max(0.7, (node.clientWidth - 32) / pageWidth)));
    };
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(node);
    return () => observer.disconnect();
  }, [pages]);

  function goHome() {
    void pdfRef.current?.destroy();
    pdfRef.current = null;
    bytesRef.current = null;
    pastRef.current = [];
    futureRef.current = [];
    pendingRef.current = null;
    sessionRef.current = false;
    pagesRef.current = [];
    editRef.current = null;
    draftRef.current = "";
    setEdit(null);
    setNotice(null);
    setFileName("");
    setPages([]);
    setSteps({ undo: 0, redo: 0 });
    setBusy(false);
    setStatus("Upload a PDF, then click a word.");
  }

  async function openFile(file: File) {
    setBusy(true);
    setStatus("Reading the PDF…");
    setEdit(null);
    setNotice(null);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const body = new FormData();
      body.set("file", file);
      const response = await fetch("/api/pdf-words", { method: "POST", body });
      const payload = (await response.json()) as { pages?: { width: number; height: number; words: RawWord[] }[]; error?: string };
      if (!response.ok || !payload.pages) throw new Error(payload.error || "Could not read that PDF.");
      const pdfjs = await loadPdfjs();
      const pdf = await pdfjs.getDocument({ data: bytes.slice() }).promise;
      pdfRef.current = pdf;
      bytesRef.current = bytes;
      const faces = new Set(payload.pages.flatMap((page) => page.words.map((word) => `${word.fontStyle} ${word.fontWeight} 16px "${word.fontFamily}"`)));
      await Promise.all([...faces].map((face) => document.fonts.load(face).catch(() => [])));
      await document.fonts.ready;
      pastRef.current = [];
      futureRef.current = [];
      pendingRef.current = null;
      sessionRef.current = false;
      setSteps({ undo: 0, redo: 0 });
      setFileName(file.name);
      const opened = payload.pages.map((page, index) => ({
        width: page.width,
        height: page.height,
        words: prepareWords(page.words, index, page.width),
      }));
      pagesRef.current = opened;
      setPages(opened);
      setStatus("Click a word to edit it. Enter keeps the change.");
    } catch (error) {
      setPages([]);
      setStatus(error instanceof Error ? error.message : "Could not open that PDF.");
    } finally {
      setBusy(false);
    }
  }

  const remember = useCallback(() => {
    setSteps({ undo: pastRef.current.length, redo: futureRef.current.length });
  }, []);

  const applyText = useCallback(
    (pageIndex: number, id: string, text: string, split: boolean, record: "live" | "commit" | "revert") => {
      const current = pagesRef.current;
      if (record === "live" && !sessionRef.current) {
        pendingRef.current = clonePages(current);
        sessionRef.current = true;
      }
      if (record === "commit") {
        pastRef.current.push(pendingRef.current ?? clonePages(current));
        if (pastRef.current.length > 50) pastRef.current.shift();
        pendingRef.current = null;
        sessionRef.current = false;
        futureRef.current = [];
        remember();
      }
      if (record === "revert") {
        pendingRef.current = null;
        sessionRef.current = false;
      }
      const next = current.map((page, index) =>
        index === pageIndex ? { ...page, words: editWord(page.words, id, text, page.width, measure, split) } : page,
      );
      pagesRef.current = next;
      setPages(next);
    },
    [measure, remember],
  );

  const undo = useCallback(() => {
    const open = editRef.current;
    if (open) {
      draftRef.current = open.before;
      editRef.current = null;
      setEdit(null);
      applyText(open.page, open.id, open.before, false, "revert");
      setStatus("Edit cancelled.");
      return;
    }
    const previous = pastRef.current.pop();
    if (!previous) return;
    futureRef.current.push(clonePages(pagesRef.current));
    pagesRef.current = previous;
    setPages(previous);
    remember();
    setNotice(null);
    setStatus("Undone.");
  }, [applyText, remember]);

  const redo = useCallback(() => {
    if (editRef.current) return;
    const next = futureRef.current.pop();
    if (!next) return;
    pastRef.current.push(clonePages(pagesRef.current));
    pagesRef.current = next;
    setPages(next);
    remember();
    setNotice(null);
    setStatus("Redone.");
  }, [remember]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      const target = event.target;
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;
      const key = event.key.toLowerCase();
      if (key === "z" && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if (key === "y" || (key === "z" && event.shiftKey)) {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  function commitEdit(onlyId?: string) {
    const current = editRef.current;
    if (!current || (onlyId && current.id !== onlyId)) return;
    const text = draftRef.current;
    const changed = text.trim() !== current.before;
    editRef.current = null;
    setEdit(null);
    if (!changed) {
      pendingRef.current = null;
      sessionRef.current = false;
      if (text !== current.before) applyText(current.page, current.id, current.before, false, "revert");
      return;
    }
    applyText(current.page, current.id, text, true, "commit");
  }

  async function download() {
    const pdf = pdfRef.current;
    const bytes = bytesRef.current;
    if (!pdf || !bytes) return;
    setBusy(true);
    setStatus("Building the edited PDF…");
    try {
      await document.fonts.ready;
      const { PDFDocument } = await import("pdf-lib");
      const out = await PDFDocument.create();
      for (let index = 0; index < pages.length; index += 1) {
        const source = await pdf.getPage(index + 1);
        const viewport = source.getViewport({ scale: RENDER });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const context = canvas.getContext("2d");
        if (!context) continue;
        await source.render({ canvas, viewport }).promise;
        paintEdits(context, pages[index].words, RENDER, null, false);
        const image = await out.embedPng(canvas.toDataURL("image/png"));
        const page = out.addPage([pages[index].width, pages[index].height]);
        page.drawImage(image, { x: 0, y: 0, width: pages[index].width, height: pages[index].height });
      }
      const saved = await out.save();
      const blob = new Blob([new Uint8Array(saved)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName.replace(/\.pdf$/i, "") + "-edited.pdf";
      link.click();
      URL.revokeObjectURL(url);
      setStatus("Edited PDF downloaded.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not build the PDF.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-zinc-100">
      <style>{`
        @font-face { font-family: "Liberation Sans"; src: url("/fonts/LiberationSans-Regular.ttf") format("truetype"); font-weight: 400; font-style: normal; }
        @font-face { font-family: "Liberation Sans"; src: url("/fonts/LiberationSans-Bold.ttf") format("truetype"); font-weight: 700; font-style: normal; }
        @font-face { font-family: "Garamond"; src: url("/api/system-font/GARA.TTF") format("truetype"); font-weight: 400; font-style: normal; }
        @font-face { font-family: "Garamond"; src: url("/api/system-font/GARABD.TTF") format("truetype"); font-weight: 700; font-style: normal; }
        @font-face { font-family: "Garamond"; src: url("/api/system-font/GARAIT.TTF") format("truetype"); font-weight: 400; font-style: italic; }
        @font-face { font-family: "Times New Roman"; src: url("/api/system-font/times.ttf") format("truetype"); font-weight: 400; font-style: normal; }
        @font-face { font-family: "Times New Roman"; src: url("/api/system-font/timesbd.ttf") format("truetype"); font-weight: 700; font-style: normal; }
        @font-face { font-family: "Times New Roman"; src: url("/api/system-font/timesi.ttf") format("truetype"); font-weight: 400; font-style: italic; }
        @font-face { font-family: "Times New Roman"; src: url("/api/system-font/timesbi.ttf") format("truetype"); font-weight: 700; font-style: italic; }
        @font-face { font-family: "Arial"; src: url("/api/system-font/arial.ttf") format("truetype"); font-weight: 400; font-style: normal; }
        @font-face { font-family: "Arial"; src: url("/api/system-font/arialbd.ttf") format("truetype"); font-weight: 700; font-style: normal; }
        @font-face { font-family: "Arial"; src: url("/api/system-font/ariali.ttf") format("truetype"); font-weight: 400; font-style: italic; }
        @font-face { font-family: "Arial"; src: url("/api/system-font/arialbi.ttf") format("truetype"); font-weight: 700; font-style: italic; }
        @font-face { font-family: "Calibri"; src: url("/api/system-font/calibri.ttf") format("truetype"); font-weight: 400; font-style: normal; }
        @font-face { font-family: "Calibri"; src: url("/api/system-font/calibrib.ttf") format("truetype"); font-weight: 700; font-style: normal; }
        @font-face { font-family: "Calibri"; src: url("/api/system-font/calibrii.ttf") format("truetype"); font-weight: 400; font-style: italic; }
        @font-face { font-family: "Calibri"; src: url("/api/system-font/calibriz.ttf") format("truetype"); font-weight: 700; font-style: italic; }
      `}</style>
      <header className="flex flex-wrap items-center gap-3 border-b border-zinc-200 bg-white px-4 py-3">
        <div className="flex min-w-48 flex-1 items-center gap-3">
          <Link href="/" aria-label="Home" className="shrink-0 rounded-lg" onClick={goHome}>
            <img src="/editor-logo.svg" alt="" width={32} height={32} className="size-8" />
          </Link>
          <div>
            <h1 className="text-lg font-semibold">PDF word editor</h1>
            <p className="text-sm text-zinc-600">{fileName ? `${fileName} · ${pages.length} pages` : status}</p>
          </div>
        </div>
        <label className="inline-flex cursor-pointer items-center rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm">
          {busy ? "Working…" : "Upload PDF"}
          <input
            id="pdf-upload"
            className="sr-only"
            type="file"
            accept="application/pdf,.pdf"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void openFile(file);
            }}
          />
        </label>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Undo (Ctrl+Z)"
          disabled={busy || (steps.undo === 0 && !edit)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={undo}
        >
          Undo
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Redo (Ctrl+Y)"
          disabled={busy || steps.redo === 0 || edit !== null}
          onMouseDown={(event) => event.preventDefault()}
          onClick={redo}
        >
          Redo
        </Button>
        <Button type="button" size="sm" disabled={busy || pages.length === 0} onClick={() => void download()}>
          Download PDF
        </Button>
        <Link href="/order" className="text-sm text-blue-700 underline">
          Judgment form
        </Link>
      </header>
      {fileName ? <p className="px-4 py-2 text-sm text-zinc-600">{status} Ctrl+Z undoes. Ctrl+Y or Ctrl+Shift+Z redoes.</p> : null}
      {notice ? (
        <p className="px-4 pb-2 text-sm text-zinc-700">
          {notice.fontFamily} · {notice.fontSize} pt · {faceLabel(notice)} · {ruleColors(notice)}
          {notice.color}
        </p>
      ) : null}
      <div ref={frameRef} className="min-h-0 flex-1 overflow-auto px-4 pb-8">
        {pages.length === 0 ? (
          <label
            htmlFor="pdf-upload"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              const file = event.dataTransfer.files?.[0];
              if (file && !busy) void openFile(file);
            }}
            className="mx-auto mt-16 block max-w-lg cursor-pointer rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-10 text-center hover:border-zinc-500 hover:bg-zinc-50"
          >
            <p className="text-base font-medium">Click or drop a text PDF</p>
            <p className="mt-2 text-sm text-zinc-600">
              The page stays on screen. Click a word and the replacement keeps that word’s font, size, weight, style, and color. A longer or shorter word reflows the rest of the paragraph. Ctrl+Z undoes a change and Ctrl+Y brings it back.
            </p>
          </label>
        ) : (
          <div className="mx-auto flex w-fit flex-col gap-6">
            {pages.map((page, index) => (
              <PageSheet
                key={index}
                pdf={pdfRef.current}
                pageNumber={index + 1}
                page={page}
                scale={scale}
                edit={edit?.page === index ? edit : null}
                measure={measure}
                onHover={setNotice}
                onDraft={(value) => {
                  draftRef.current = value;
                  if (editRef.current?.page === index) applyText(index, editRef.current.id, value, false, "live");
                }}
                onEdit={(word) => {
                  const current = editRef.current;
                  if (current && (current.page !== index || current.id !== word.id)) commitEdit();
                  draftRef.current = word.text;
                  const session = { page: index, id: word.id, before: word.text };
                  editRef.current = session;
                  setEdit(session);
                  setNotice(word);
                }}
                onCommit={commitEdit}
                onCancel={() => {
                  const current = editRef.current;
                  if (!current) return;
                  draftRef.current = current.before;
                  applyText(current.page, current.id, current.before, false, "revert");
                  editRef.current = null;
                  setEdit(null);
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const PageSheet = memo(function PageSheet({
  pdf,
  pageNumber,
  page,
  scale,
  edit,
  measure,
  onHover,
  onDraft,
  onEdit,
  onCommit,
  onCancel,
}: {
  pdf: PDFDocumentProxy | null;
  pageNumber: number;
  page: PageModel;
  scale: number;
  edit: EditSession | null;
  measure: Measure;
  onHover: (word: PdfWord | null) => void;
  onDraft: (value: string) => void;
  onEdit: (word: PdfWord) => void;
  onCommit: (onlyId?: string) => void;
  onCancel: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(0);
  const width = page.width * scale;
  const height = page.height * scale;

  useEffect(() => {
    const canvas = canvasRef.current;
    const overlay = overlayRef.current;
    if (!canvas || !overlay || !pdf) return;
    const state = { cancelled: false, task: null as RenderTask | null };
    void (async () => {
      const source = await pdf.getPage(pageNumber);
      if (state.cancelled) return;
      const viewport = source.getViewport({ scale: RENDER });
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      overlay.width = viewport.width;
      overlay.height = viewport.height;
      state.task = source.render({ canvas, viewport });
      try {
        await state.task.promise;
      } catch {
        return;
      }
      if (!state.cancelled) setPainted((value) => value + 1);
    })();
    return () => {
      state.cancelled = true;
      state.task?.cancel();
    };
  }, [pdf, pageNumber]);

  useEffect(() => {
    const overlay = overlayRef.current;
    const context = overlay?.getContext("2d");
    if (!overlay || !context || overlay.width === 0) return;
    paintEdits(context, page.words, overlay.width / page.width, edit?.id ?? null, true);
  }, [page.words, page.width, edit?.id, painted]);

  return (
    <article className="relative overflow-hidden bg-white shadow-md" style={{ width, height }} onMouseDown={() => onCommit()}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={overlayRef} className="absolute inset-0 h-full w-full" />
      {page.words.map((word) =>
        edit?.id === word.id ? (
          <WordInput
            key={word.id}
            word={word}
            scale={scale}
            measure={measure}
            onDraft={onDraft}
            onCommit={onCommit}
            onCancel={onCancel}
          />
        ) : word.text ? (
          <button
            key={word.id}
            type="button"
            aria-label={word.text}
            className="absolute cursor-text hover:bg-blue-500/15"
            style={{
              left: word.x * scale,
              top: word.y * scale,
              width: Math.max(word.width * scale, 4),
              height: Math.max(word.height * scale, word.fontSize * scale * 0.7),
            }}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onMouseEnter={() => onHover(word)}
            onFocus={() => onHover(word)}
            onClick={() => onEdit(word)}
          />
        ) : null,
      )}
    </article>
  );
}, (prev, next) => prev.page === next.page && prev.scale === next.scale && prev.edit === next.edit && prev.pdf === next.pdf && prev.pageNumber === next.pageNumber && prev.measure === next.measure);

function WordInput({
  word,
  scale,
  measure,
  onDraft,
  onCommit,
  onCancel,
}: {
  word: PdfWord;
  scale: number;
  measure: Measure;
  onDraft: (value: string) => void;
  onCommit: (onlyId?: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(word.text);
  const width = Math.max(word.width, measure({ ...word, text: value || " " })) * scale + 2;
  return (
    <input
      autoFocus
      value={value}
      aria-label={`Edit ${word.originalText}`}
      className="absolute z-10 box-border border border-blue-600 bg-white p-0"
      style={{
        left: word.x * scale,
        top: word.y * scale - 1,
        width,
        height: Math.max(word.height * scale, word.fontSize * scale),
        font: fontCss(word, word.fontSize * scale),
        color: word.color,
        lineHeight: 1,
        textDecoration: decorationLine(word),
        textDecorationColor: decorationColor(word),
        textDecorationThickness: `${Math.max((word.strike ? word.strikeSize : word.underlineSize) || 0.6, 0.45) * scale}px`,
        textUnderlineOffset: word.underline ? `${Math.max(((word.underlineOffset ?? word.fontSize) - word.fontSize * 0.8) * scale, 1)}px` : undefined,
      }}
      onMouseDown={(event) => event.stopPropagation()}
      onChange={(event) => {
        setValue(event.target.value);
        onDraft(event.target.value);
      }}
      onBlur={() => onCommit(word.id)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          onCommit();
        }
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    />
  );
}

function paintEdits(context: CanvasRenderingContext2D, words: PdfWord[], renderScale: number, editingId: string | null, clear: boolean) {
  if (clear) context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  const moved = words.filter((word) => !word.pinned && (wordMoved(word) || word.id === editingId));
  if (moved.length === 0) return;
  context.fillStyle = "#ffffff";
  for (const word of moved) {
    const pad = 1.4;
    context.fillRect(
      (word.source.x - pad) * renderScale,
      (word.source.y - pad) * renderScale,
      (word.source.width + pad * 2) * renderScale,
      (word.source.height + pad * 2) * renderScale,
    );
  }
  for (const word of moved) {
    if (word.id === editingId || word.text === "") continue;
    context.font = fontCss(word, word.fontSize * renderScale);
    context.fillStyle = word.color;
    context.textBaseline = "alphabetic";
    const baseline = word.baseline || word.fontSize * 0.8;
    context.fillText(word.text, word.x * renderScale, (word.y + baseline) * renderScale);
  }
  const visible = moved.filter((word) => word.id !== editingId);
  drawRules(context, visible, renderScale, "underline");
  drawRules(context, visible, renderScale, "strike");
}

function drawRules(context: CanvasRenderingContext2D, words: PdfWord[], renderScale: number, kind: "underline" | "strike") {
  const rows = words
    .filter((word) => word.text && (kind === "underline" ? word.underline : word.strike))
    .sort((a, b) => a.y - b.y || a.x - b.x);
  let run: PdfWord[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const first = run[0];
    const last = run[run.length - 1];
    const offset = kind === "underline" ? first.underlineOffset : first.strikeOffset;
    const size = kind === "underline" ? first.underlineSize : first.strikeSize;
    const thickness = Math.max(size || 0.6, 0.45) * renderScale;
    const y = (first.y + (offset || first.height * (kind === "underline" ? 0.85 : 0.55))) * renderScale;
    const sameLine = Math.abs(first.y - first.source.y) < 2;
    const left =
      kind === "underline" && sameLine && first.underlineLeft != null ? Math.min(first.x, first.underlineLeft) : first.x;
    const right =
      kind === "underline" && sameLine && first.underlineRight != null
        ? Math.max(last.x + last.width, first.underlineRight)
        : last.x + last.width;
    context.fillStyle = ruleColor(first, kind);
    context.fillRect(left * renderScale, y - thickness / 2, (right - left) * renderScale, thickness);
    run = [];
  };
  for (const word of rows) {
    const previous = run[run.length - 1];
    const gap = previous ? word.x - (previous.x + previous.width) : 0;
    const continues =
      previous &&
      Math.abs(word.y - previous.y) < 2 &&
      gap < previous.fontSize * 1.5 &&
      gap > -1 &&
      ruleColor(word, kind) === ruleColor(previous, kind) &&
      (kind !== "underline" || (word.underlineLeft === previous.underlineLeft && word.underlineRight === previous.underlineRight));
    if (previous && !continues) flush();
    run.push(word);
  }
  flush();
}

function ruleColor(word: PdfWord, kind: "underline" | "strike") {
  if (kind === "strike") return word.strikeColor || word.color;
  return word.underlineColor || word.color;
}

function decorationColor(word: PdfWord) {
  if (word.strike) return word.strikeColor || word.color;
  if (word.underline) return word.underlineColor || word.color;
  return word.color;
}

function ruleColors(word: PdfWord) {
  const colors = [word.strike ? word.strikeColor : "", word.underline ? word.underlineColor : ""].filter(
    (color): color is string => typeof color === "string" && color !== "" && color.toLowerCase() !== word.color.toLowerCase(),
  );
  return colors.length ? `${colors.join(" · ")} · ` : "";
}

function decorationLine(word: PdfWord) {
  return [word.underline ? "underline" : "", word.strike ? "line-through" : ""].filter(Boolean).join(" ") || "none";
}

function faceLabel(word: { fontWeight: number; fontStyle: string; underline?: boolean; strike?: boolean }) {
  const face = [word.fontWeight >= 700 ? "bold" : "", word.fontStyle === "italic" ? "italic" : ""].filter(Boolean).join(" ") || "regular";
  const marks = [word.strike ? "strikethrough" : "", word.underline ? "underline" : ""].filter(Boolean);
  return [face, ...marks].join(" ");
}

function clonePages(pages: PageModel[]): PageModel[] {
  return pages.map((page) => ({
    width: page.width,
    height: page.height,
    words: page.words.map((word) => ({ ...word, source: { ...word.source } })),
  }));
}

function fontCss(word: { fontStyle: string; fontWeight: number; fontFamily: string }, size: number) {
  const generic = /times|garamond/i.test(word.fontFamily) ? "serif" : "sans-serif";
  return `${word.fontStyle} ${word.fontWeight} ${size}px "${word.fontFamily}", ${generic}`;
}

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

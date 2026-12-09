"use client";

import Link from "next/link";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { PDFDocumentProxy, RenderTask } from "pdfjs-dist";
import { editWord, prepareWords, wordMoved, type Measure, type PdfWord, type RawWord } from "@/lib/pdf-editor/layout";
import { isOffAxis, visualAngle, visualBox, visualPoint, type Matrix } from "@/lib/pdf-editor/visual";

const RENDER = 2;

type PageModel = { width: number; height: number; rotation: number; matrix: Matrix | null; words: PdfWord[] };

type ExtractPayload = {
  pages?: { width: number; height: number; rotation?: number; matrix?: Matrix; words: RawWord[] }[];
  fonts?: { fontFamily: string; fontWeight: number; fontStyle: string; data: string }[];
  repaired?: boolean;
  pdfBase64?: string;
  error?: string;
  message?: string;
};

type EditSession = { page: number; id: string; before: string };

export function PdfWordEditor() {
  const [pages, setPages] = useState<PageModel[]>([]);
  const [fileName, setFileName] = useState("");
  const [status, setStatus] = useState("Upload a PDF, then click a word.");
  const [busy, setBusy] = useState(false);
  const [scale, setScale] = useState(1);
  const [edit, setEdit] = useState<EditSession | null>(null);
  const [notice, setNotice] = useState<PdfWord | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [passwordFile, setPasswordFile] = useState<File | null>(null);
  const [passwordValue, setPasswordValue] = useState("");
  const frameRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PDFDocumentProxy | null>(null);
  const bytesRef = useRef<Uint8Array | null>(null);
  const passwordRef = useRef("");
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
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findCursor, setFindCursor] = useState(0);
  const findRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ url: string; warnings: string[] } | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  editRef.current = edit;

  const closePreview = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreview(null);
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (!preview) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePreview();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [preview, closePreview]);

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
    closePreview();
    void (pdfRef.current as { destroy?: () => void } | null)?.destroy?.();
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
    setFindText("");
    setReplaceText("");
    setFindCursor(0);
    setStatus("Upload a PDF, then click a word.");
  }

  async function openFile(file: File, password = "") {
    closePreview();
    setBusy(true);
    setErrorText(null);
    setStatus("Reading the PDF…");
    try {
      const original = new Uint8Array(await file.arrayBuffer());
      const body = new FormData();
      body.set("file", file);
      if (password) body.set("password", password);
      const response = await fetch("/api/pdf-words", { method: "POST", body });
      const payload = (await response.json()) as ExtractPayload;
      if (!response.ok || payload.error || !payload.pages) {
        if (payload.error === "encrypted") setPasswordFile(file);
        setErrorText(payload.message || "Could not open that PDF.");
        setStatus("");
        return;
      }
      let bytes = original;
      if (payload.pdfBase64) {
        const binary = atob(payload.pdfBase64);
        bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
      }
      await loadEmbeddedFonts(payload.fonts ?? []);
      const pdfjs = await loadPdfjs();
      const pdf = await pdfjs.getDocument({ data: bytes.slice(), password: payload.pdfBase64 ? undefined : password || undefined }).promise;
      pdfRef.current = pdf;
      bytesRef.current = bytes;
      passwordRef.current = password;
      const faces = new Set(payload.pages.flatMap((page) => page.words.map((word) => `${word.fontStyle} ${word.fontWeight} 16px "${word.fontFamily}"`)));
      await Promise.all([...faces].map((face) => document.fonts.load(face).catch(() => [])));
      await document.fonts.ready;
      pastRef.current = [];
      futureRef.current = [];
      pendingRef.current = null;
      sessionRef.current = false;
      setSteps({ undo: 0, redo: 0 });
      setEdit(null);
      setNotice(null);
      setPasswordFile(null);
      setPasswordValue("");
      setFindText("");
      setReplaceText("");
      setFindCursor(0);
      setFileName(file.name);
      const opened = payload.pages.map((page, index) => ({
        width: page.width,
        height: page.height,
        rotation: page.rotation ?? 0,
        matrix: page.matrix ?? null,
        words: prepareWords(page.words, index, page.width),
      }));
      pagesRef.current = opened;
      setPages(opened);
      setStatus("");
      setErrorText(null);
    } catch {
      setErrorText("Could not open that PDF.");
      setStatus("");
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
      if (record === "commit") {
        const page = next[pageIndex];
        if (page?.words.some((word) => visualPoint(page.matrix, word.x, word.y + word.height)[1] > page.height - 12)) {
          setStatus("This paragraph runs past the bottom of the page.");
        }
      }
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

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f" || !fileName) return;
      event.preventDefault();
      findRef.current?.focus();
      findRef.current?.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fileName]);

  function recordPages(next: PageModel[]) {
    pastRef.current.push(clonePages(pagesRef.current));
    if (pastRef.current.length > 50) pastRef.current.shift();
    futureRef.current = [];
    pagesRef.current = next;
    setPages(next);
    remember();
  }

  function moveFind(step: number) {
    const hits = collectHits(pagesRef.current, findText.trim());
    if (hits.length === 0) return;
    setFindCursor((value) => {
      const current = Math.min(value, hits.length - 1);
      return (current + step + hits.length) % hits.length;
    });
  }

  function replaceMatches(hits: FindHit[], replacement: string) {
    if (hits.length === 0 || replacement === findText.trim()) return false;
    commitEdit();
    // Work on copies: the layout writes into word objects, and the undo snapshot
    // must be the page as it was before the replacement.
    recordPages(replaceHits(clonePages(pagesRef.current), hits, replacement, measure));
    return true;
  }

  function replaceOne() {
    const query = findText.trim();
    const hits = collectHits(pagesRef.current, query);
    if (hits.length === 0) {
      setStatus(query ? `No matches for “${query}”. Matching is case sensitive.` : "Type the word to find.");
      return;
    }
    const index = Math.min(findCursor, hits.length - 1);
    const hit = hits[index];
    const replacement = replaceText.trim();
    if (!replaceMatches([hit], replacement)) return;
    const more = index < hits.length - 1;
    setStatus(more ? `Replaced “${hit.text}” on page ${hit.page + 1}. The next match is highlighted.` : `Replaced “${hit.text}” on page ${hit.page + 1}.`);
  }

  function replaceAll() {
    const query = findText.trim();
    const hits = collectHits(pagesRef.current, query);
    if (hits.length === 0) {
      setStatus(query ? `No matches for “${query}”. Matching is case sensitive.` : "Type the word to find.");
      return;
    }
    const replacement = replaceText.trim();
    if (!replaceMatches(hits, replacement)) return;
    setFindCursor(0);
    setStatus(`Replaced ${hits.length} ${hits.length === 1 ? "word" : "words"} in the PDF.`);
  }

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

  async function buildEditedPdf() {
    const bytes = bytesRef.current;
    if (!bytes) return null;
    const edits = pages.flatMap((page, index) =>
      page.words.filter((word) => wordMoved(word) || word.text !== word.originalText).map((word) => ({
        page: index,
        source: word.source,
        x: word.x,
        y: word.y,
        text: word.text,
        fontSize: word.fontSize,
        fontFamily: word.fontFamily,
        fontWeight: word.fontWeight,
        fontStyle: word.fontStyle,
        color: word.color,
        baseline: word.baseline,
        width: word.width,
        fontResource: word.fontResource,
        angle: word.angle,
        underline: word.underline,
        underlineOffset: word.underlineOffset,
        underlineSize: word.underlineSize,
        underlineColor: word.underlineColor,
        strike: word.strike,
        strikeOffset: word.strikeOffset,
        strikeSize: word.strikeSize,
        strikeColor: word.strikeColor,
      })),
    );
    const payload = edits.length === 0 ? { bytes, warnings: [] as string[] } : await exportEdits(bytes, fileName, edits, passwordRef.current);
    return { ...payload, hasEdits: edits.length > 0 };
  }

  function triggerDownload(url: string) {
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName.replace(/\.pdf$/i, "") + "-edited.pdf";
    link.click();
  }

  async function openPreview() {
    if (!bytesRef.current) return;
    setBusy(true);
    setErrorText(null);
    setStatus("Building PDF preview…");
    try {
      const payload = await buildEditedPdf();
      if (!payload) return;
      const blob = new Blob([Uint8Array.from(payload.bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = url;
      setPreview({ url, warnings: payload.warnings });
      setStatus("");
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not build the PDF preview.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!bytesRef.current) return;
    setBusy(true);
    setErrorText(null);
    setStatus("Exporting the edited pages…");
    try {
      const payload = await buildEditedPdf();
      if (!payload) return;
      const blob = new Blob([Uint8Array.from(payload.bytes)], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      triggerDownload(url);
      URL.revokeObjectURL(url);
      setStatus(payload.warnings.length ? payload.warnings.join(" ") : "Edited PDF downloaded.");
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Could not build the PDF.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  const editingWord = edit ? (pages[edit.page]?.words.find((word) => word.id === edit.id) ?? null) : null;
  const findQuery = findText.trim();
  const findHits = findQuery ? collectHits(pages, findQuery) : [];
  const findIndex = findHits.length === 0 ? 0 : Math.min(findCursor, findHits.length - 1);
  const currentHit = findHits[findIndex] ?? null;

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
            <p className="text-sm text-zinc-600">{fileName ? `${fileName} · ${pages.length} ${pages.length === 1 ? "page" : "pages"}` : "Upload a PDF, then click a word."}</p>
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
          disabled={busy || steps.undo === 0}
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
        <Button type="button" variant="outline" size="sm" disabled={busy || pages.length === 0} onClick={() => void openPreview()}>
          Preview PDF
        </Button>
        <Button type="button" size="sm" disabled={busy || pages.length === 0} onClick={() => void download()}>
          Download PDF
        </Button>
        <Link href="/order" className="text-sm text-blue-700 underline">
          Judgment form
        </Link>
      </header>
      {fileName ? (
        <form
          className="flex flex-wrap items-center gap-2 border-b border-zinc-200 bg-white px-4 py-2"
          onSubmit={(event) => {
            event.preventDefault();
            replaceOne();
          }}
        >
          <input
            ref={findRef}
            aria-label="Find word"
            value={findText}
            onChange={(event) => {
              setFindText(event.target.value);
              setFindCursor(0);
            }}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              moveFind(event.shiftKey ? -1 : 1);
            }}
            placeholder="Find word"
            className="h-8 w-36 rounded-md border border-zinc-300 px-2 text-sm"
          />
          <input
            aria-label="Replace with"
            value={replaceText}
            onChange={(event) => setReplaceText(event.target.value)}
            placeholder="Replace with"
            className="h-8 w-36 rounded-md border border-zinc-300 px-2 text-sm"
          />
          <span data-testid="find-count" className="min-w-16 text-sm text-zinc-600">
            {findQuery ? (findHits.length ? `${findIndex + 1} of ${findHits.length}` : "No matches") : ""}
          </span>
          <Button type="button" variant="outline" size="sm" disabled={findHits.length === 0} onClick={() => moveFind(-1)}>
            Previous
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={findHits.length === 0} onClick={() => moveFind(1)}>
            Next
          </Button>
          <Button type="button" variant="outline" size="sm" disabled={!currentHit || replaceText.trim() === findQuery} onClick={replaceOne}>
            Replace one
          </Button>
          <Button type="button" size="sm" disabled={findHits.length === 0 || replaceText.trim() === findQuery} onClick={replaceAll}>
            Replace all
          </Button>
          <span className="text-xs text-zinc-500">Case sensitive</span>
        </form>
      ) : null}
      {fileName && currentHit ? (
        <p data-testid="find-current" className="px-4 pt-2 text-sm text-zinc-800">
          Showing “{currentHit.text}” on page {currentHit.page + 1}. Replace one changes only this match.
        </p>
      ) : null}
      {fileName ? <p className="min-h-6 px-4 pt-2 text-sm text-zinc-700">{styleLine(editingWord ?? notice)}</p> : null}
      {fileName ? <p className="px-4 pb-1 text-sm text-zinc-500">Ctrl+Z undoes. Ctrl+Y or Ctrl+Shift+Z redoes.</p> : null}
      {status ? <p className="px-4 pb-1 text-sm text-zinc-600">{status}</p> : null}
      {errorText ? <p className="px-4 pb-2 text-sm text-red-700">{errorText}</p> : null}
      {passwordFile ? (
        <form
          className="flex items-center gap-2 px-4 pb-2"
          onSubmit={(event) => {
            event.preventDefault();
            void openFile(passwordFile, passwordValue);
          }}
        >
          <input
            type="password"
            value={passwordValue}
            onChange={(event) => setPasswordValue(event.target.value)}
            placeholder="PDF password"
            className="h-8 rounded-md border border-zinc-300 px-2 text-sm"
            autoFocus
          />
          <Button type="submit" size="sm" disabled={busy || passwordValue.length === 0}>
            Unlock
          </Button>
        </form>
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
              <LazyPage
                key={index}
                eager={index < 2 || currentHit?.page === index}
                pdf={pdfRef.current}
                pageNumber={index + 1}
                page={page}
                scale={scale}
                highlight={highlightFor(index, findHits, currentHit)}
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
      {preview ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="PDF preview"
          className="fixed inset-0 z-50 flex flex-col bg-zinc-950/70 p-4"
        >
          <div className="mx-auto flex h-full w-full max-w-5xl flex-col overflow-hidden rounded-lg bg-white shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-zinc-900">Download preview — {fileName}</h2>
                {preview.warnings.length ? <p className="text-xs text-amber-700">{preview.warnings.join(" ")}</p> : null}
              </div>
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" onClick={() => triggerDownload(preview.url)}>
                  Download PDF
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={closePreview}>
                  Close
                </Button>
              </div>
            </div>
            <iframe src={preview.url} title="Edited PDF preview" className="h-full w-full flex-1 bg-zinc-200" />
          </div>
        </div>
      ) : null}
    </div>
  );
}

const PageSheet = memo(function PageSheet({
  pdf,
  pageNumber,
  page,
  scale,
  highlight,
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
  highlight: { current: string; ids: string };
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
  const sheetRef = useRef<HTMLElement>(null);
  const matchIds = highlight.ids ? new Set(highlight.ids.split(" ")) : null;
  const currentMatchIds = highlight.current ? new Set(highlight.current.split(" ")) : null;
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
    paintEdits(context, page.words, overlay.width / page.width, edit?.id ?? null, true, page.matrix);
  }, [page.words, page.width, edit?.id, painted]);

  useEffect(() => {
    if (!highlight.current) return;
    sheetRef.current?.querySelector("[data-find-current='true']")?.scrollIntoView({ block: "center", inline: "nearest" });
  }, [highlight.current, page.words]);

  return (
    <article ref={sheetRef} className="relative overflow-hidden bg-white shadow-md" style={{ width, height }} onMouseDown={() => onCommit()}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <canvas ref={overlayRef} className="absolute inset-0 h-full w-full" />
      {page.words.map((word) => {
        const box = placeWord(word, page.matrix);
        const boxStyle = {
          left: box.x * scale,
          top: box.y * scale,
          width: Math.max(box.width * scale, 4),
          height: Math.max(box.height * scale, word.fontSize * scale * 0.7),
          transform: box.rotate ? `rotate(${box.angle}deg)` : undefined,
          transformOrigin: box.rotate ? "0% 80%" : undefined,
        };
        const active = currentMatchIds?.has(word.id) ?? false;
        const marked = matchIds?.has(word.id) ?? false;
        return edit?.id === word.id ? (
          <WordInput
            key={word.id}
            word={word}
            scale={scale}
            measure={measure}
            box={box}
            onDraft={onDraft}
            onCommit={onCommit}
            onCancel={onCancel}
          />
        ) : word.text ? (
          <button
            key={word.id}
            type="button"
            aria-label={word.text}
            data-find-match={marked ? "true" : undefined}
            data-find-current={active ? "true" : undefined}
            className={`absolute cursor-text hover:bg-blue-500/15 ${active ? "z-10 bg-orange-400/50 ring-2 ring-orange-600" : marked ? "bg-amber-300/45 ring-1 ring-amber-500" : ""}`}
            style={boxStyle}
            onMouseDown={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onMouseEnter={() => onHover(word)}
            onFocus={() => onHover(word)}
            onClick={() => onEdit(word)}
          />
        ) : null;
      })}
    </article>
  );
}, (prev, next) => prev.page === next.page && prev.scale === next.scale && prev.edit === next.edit && prev.pdf === next.pdf && prev.pageNumber === next.pageNumber && prev.measure === next.measure && prev.highlight.current === next.highlight.current && prev.highlight.ids === next.highlight.ids);

function WordInput({
  word,
  scale,
  measure,
  box,
  onDraft,
  onCommit,
  onCancel,
}: {
  word: PdfWord;
  scale: number;
  measure: Measure;
  box: { x: number; y: number; width: number; height: number; angle: number; rotate: boolean };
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
        left: box.x * scale,
        top: box.y * scale - 1,
        width,
        transform: box.rotate ? `rotate(${box.angle}deg)` : undefined,
        transformOrigin: box.rotate ? "0% 80%" : undefined,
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

function paintEdits(
  context: CanvasRenderingContext2D,
  words: PdfWord[],
  renderScale: number,
  editingId: string | null,
  clear: boolean,
  matrix: Matrix | null,
) {
  if (clear) context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  const moved = words.filter((word) => !word.pinned && (wordMoved(word) || word.id === editingId));
  if (moved.length === 0) return;
  context.fillStyle = "#ffffff";
  const cleared: { x: number; y: number; width: number; height: number }[] = [];
  for (const word of moved) {
    const pad = 1.4;
    const source = visualBox(matrix, word.source.x - pad, word.source.y - pad, word.source.width + pad * 2, word.source.height + pad * 2);
    cleared.push(source);
    context.fillRect(source.x * renderScale, source.y * renderScale, source.width * renderScale, source.height * renderScale);
  }
  const covered = words.filter((word) => {
    if (!word.text.trim() || word.pinned || moved.includes(word)) return false;
    const box = visualBox(matrix, word.x, word.y, word.width, word.height);
    return cleared.some((source) => box.x < source.x + source.width && box.x + box.width > source.x && box.y < source.y + source.height && box.y + box.height > source.y);
  });
  for (const word of [...moved, ...covered]) {
    if (word.text === "") continue;
    context.font = fontCss(word, word.fontSize * renderScale);
    context.fillStyle = word.color;
    context.textBaseline = "alphabetic";
    const baseline = word.baseline || word.fontSize * 0.8;
    const angle = visualAngle(matrix, word.angle || 0);
    const [x, y] = visualPoint(matrix, word.x, word.y + baseline);
    context.save();
    context.translate(x * renderScale, y * renderScale);
    context.rotate((angle * Math.PI) / 180);
    context.fillText(word.text, 0, 0);
    context.restore();
  }
  const visible = moved.filter((word) => word.id !== editingId);
  drawRules(context, visible, renderScale, "underline", matrix);
  drawRules(context, visible, renderScale, "strike", matrix);
}

function drawRules(
  context: CanvasRenderingContext2D,
  words: PdfWord[],
  renderScale: number,
  kind: "underline" | "strike",
  matrix: Matrix | null,
) {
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
    const laterText = words.some((word) => word.underlineRight === first.underlineRight && word.x > last.x + last.width + 1);
    const right =
      kind === "underline" && sameLine && first.underlineRight != null && !laterText
        ? Math.max(last.x + last.width, first.underlineRight)
        : last.x + last.width;
    context.strokeStyle = ruleColor(first, kind);
    context.lineWidth = thickness;
    const [x0, y0] = visualPoint(matrix, left, y / renderScale);
    const [x1, y1] = visualPoint(matrix, right, y / renderScale);
    context.beginPath();
    context.moveTo(x0 * renderScale, y0 * renderScale);
    context.lineTo(x1 * renderScale, y1 * renderScale);
    context.stroke();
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

// A match is one or more words that sit next to each other on the same line,
// so "Los Angeles" matches two words and "Chicago" matches one.
// lead and tail are the punctuation around the match ("(" before, "," after), so
// "Angeles," still matches "Angeles" and the comma stays when the word is replaced.
type FindHit = { page: number; ids: string[]; text: string; lead: string; tail: string };

// The letters and digits of a word, without punctuation at either edge.
function coreOf(text: string) {
  return text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

function edgesOf(text: string) {
  return {
    lead: text.match(/^[^\p{L}\p{N}]*/u)?.[0] ?? "",
    tail: text.match(/[^\p{L}\p{N}]*$/u)?.[0] ?? "",
  };
}

function collectHits(pages: PageModel[], query: string): FindHit[] {
  const tokens = query.split(/\s+/).map(coreOf).filter(Boolean);
  if (tokens.length === 0) return [];
  const hits: FindHit[] = [];
  pages.forEach((page, pageIndex) => {
    const words = page.words.filter((word) => word.text.trim());
    for (const start of words) {
      if (coreOf(start.text) !== tokens[0]) continue;
      const chain = [start];
      let cursor = start;
      for (const token of tokens.slice(1)) {
        // The next word must be the one directly after the current word on that line,
        // so "the river" does not match when another word sits between them. Widths
        // can change after an undo, so the order comes from the left edge alone.
        let next: PdfWord | null = null;
        for (const candidate of words) {
          if (Math.abs(candidate.y - cursor.y) > 1) continue;
          if (candidate.x <= cursor.x + 0.5) continue;
          if (!next || candidate.x < next.x) next = candidate;
        }
        if (!next || coreOf(next.text) !== token) break;
        chain.push(next);
        cursor = next;
      }
      if (chain.length === tokens.length) {
        // Keep punctuation the query did not type itself. Finding "[PROPOSED]" and
        // replacing with "[CHANGE]" must not add a second pair of brackets.
        const typedFirst = /^[^\p{L}\p{N}]/u.test(query.trim().split(/\s+/)[0] ?? "");
        const typedLast = /[^\p{L}\p{N}]$/u.test(query.trim().split(/\s+/).pop() ?? "");
        const lead = typedFirst ? "" : edgesOf(chain[0].text).lead;
        const tail = typedLast ? "" : edgesOf(chain[chain.length - 1].text).tail;
        hits.push({ page: pageIndex, ids: chain.map((word) => word.id), text: query, lead, tail });
      }
    }
  });
  return hits;
}

function highlightFor(pageIndex: number, hits: FindHit[], current: FindHit | null) {
  const ids = hits
    .filter((hit) => hit.page === pageIndex)
    .flatMap((hit) => hit.ids)
    .join(" ");
  const active = current && current.page === pageIndex ? current.ids.join(" ") : "";
  return { current: active, ids };
}

// The first word takes the replacement (split into words when it has spaces);
// the rest of the match is emptied, so the paragraph reflows around the new text.
function replaceHits(pages: PageModel[], hits: FindHit[], replacement: string, measure: Measure) {
  const ids = new Map<number, FindHit[]>();
  for (const hit of hits) {
    const list = ids.get(hit.page) ?? [];
    list.push(hit);
    ids.set(hit.page, list);
  }
  return pages.map((page, index) => {
    const list = ids.get(index);
    if (!list) return page;
    let words = page.words;
    for (const hit of list) {
      hit.ids.forEach((id, position) => {
        // Punctuation around the match goes on the first word: "Angeles," -> "Chicago,".
        const text = position === 0 ? `${hit.lead}${replacement}${hit.tail}` : "";
        words = editWord(words, id, text, page.width, measure, true);
      });
    }
    return { ...page, words };
  });
}

function clonePages(pages: PageModel[]): PageModel[] {
  return pages.map((page) => ({
    ...page,
    words: page.words.map((word) => ({ ...word, source: { ...word.source } })),
  }));
}

function fontCss(word: { fontStyle: string; fontWeight: number; fontFamily: string; fontResource?: string }, size: number) {
  const family = word.fontFamily.toLowerCase();
  const generic = /courier|mono|consolas|code/.test(family)
    ? "monospace"
    : /times|garamond|dejavu|georgia|cambria|liberation serif|serif/.test(family)
      ? "serif"
      : "sans-serif";
  // Standard families have every glyph locally; putting a subsetted PDF font
  // resource ahead of them mixes glyphs from two fonts and causes overlaps.
  const standard = /^(times new roman|helvetica|arial|courier|courier new|garamond|georgia|cambria|calibri|liberation sans|liberation serif)$/.test(family);
  const names = word.fontResource && !standard ? `"${word.fontResource}", "${word.fontFamily}"` : `"${word.fontFamily}"`;
  return `${word.fontStyle} ${word.fontWeight} ${size}px ${names}, "Nirmala UI", "Segoe UI Emoji", ${generic}`;
}

function styleLine(word: PdfWord | null) {
  if (!word) return "\u00a0";
  return `${word.fontFamily} · ${word.fontSize} pt · ${faceLabel(word)} · ${ruleColors(word)}${word.color}`;
}

function placeWord(word: PdfWord, matrix: Matrix | null) {
  const angle = visualAngle(matrix, word.angle || 0);
  if (isOffAxis(word.angle || 0) || isOffAxis(angle)) {
    const baseline = word.baseline || word.fontSize * 0.8;
    const [x, y] = visualPoint(matrix, word.x, word.y + baseline);
    return { x, y: y - baseline, width: Math.max(word.width, 4), height: Math.max(word.height, word.fontSize), angle, rotate: true };
  }
  return { ...visualBox(matrix, word.x, word.y, Math.max(word.width, 4), Math.max(word.height, word.fontSize * 0.7)), angle: 0, rotate: false };
}

function LazyPage({ eager, page, ...props }: { eager: boolean; page: PageModel } & Omit<Parameters<typeof PageSheet>[0], "page">) {
  const [shown, setShown] = useState(eager);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || eager) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown(true);
        else setShown(false);
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [eager]);
  const width = page.width * props.scale;
  const height = page.height * props.scale;
  return (
    <div ref={ref} style={{ width, height }}>
      {shown ? <PageSheet {...props} page={page} /> : null}
    </div>
  );
}

async function loadEmbeddedFonts(fonts: { fontFamily: string; fontWeight: number; fontStyle: string; data: string }[]) {
  await Promise.all(
    fonts.map(async (font) => {
      try {
        const face = new FontFace(font.fontFamily, `url(data:font/ttf;base64,${font.data})`, {
          weight: String(font.fontWeight),
          style: font.fontStyle === "italic" ? "italic" : "normal",
        });
        await face.load();
        document.fonts.add(face);
      } catch {
        /* a subset the browser cannot decode falls back to the family stack */
      }
    }),
  );
}

async function exportEdits(bytes: Uint8Array, name: string, edits: unknown[], password: string) {
  const body = new FormData();
  body.set("file", new File([Uint8Array.from(bytes)], name, { type: "application/pdf" }));
  body.set("edits", JSON.stringify(edits));
  if (password) body.set("password", password);
  const response = await fetch("/api/pdf-export", { method: "POST", body });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(payload?.message || "Could not build the PDF.");
  }
  const warnings = JSON.parse(decodeURIComponent(response.headers.get("X-Export-Warnings") || "%5B%5D")) as string[];
  return { bytes: new Uint8Array(await response.arrayBuffer()), warnings };
}

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  return pdfjs;
}

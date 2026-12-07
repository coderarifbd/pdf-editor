"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { CaptionForm } from "@/components/form/CaptionForm";
import { CaseMetadataForm } from "@/components/form/CaseMetadataForm";
import { ClauseBuilder } from "@/components/form/ClauseBuilder";
import { ClosingDateForm } from "@/components/form/ClosingDateForm";
import { CourtHeaderDisplay } from "@/components/form/CourtHeaderDisplay";
import { GpoStampToggle } from "@/components/form/GpoStampToggle";
import { OrderBodyEditor } from "@/components/form/OrderBodyEditor";
import { ScheduleTableBuilder } from "@/components/form/ScheduleTableBuilder";
import { SignatureBlockForm, type JudgeRecord } from "@/components/form/SignatureBlockForm";
import { DocumentPreview } from "@/components/preview/DocumentPreview";
import { blankDocument } from "@/lib/blank-document";
import { ensureIds } from "@/lib/clauses";
import { exportFilename } from "@/lib/filename";
import { documentSchema, type JudgmentDocument } from "@/lib/schema";

type LogEntry = { at: string; filename: string };
const scheduleANote =
  'Schedule A — Defendant/Domain Table. Reference title: SCHEDULE "A" / DEFENDANTS BY NUMBER AND SUBJECT DOMAIN NAME. Reference columns: Defendant Number | Defendant / Subject Domain Name. You can configure 1–5 columns. Paste rows, import a CSV, or enter them manually.';
const scheduleBNote =
  'Schedule B — Email/Contact Table. Reference title: SCHEDULE "B" / E-MAIL ADDRESSES USED IN CONNECTION WITH THE SALE OF COUNTERFEIT GOODS BEARING THE CHANEL MARKS. Single-column table by default. Add columns if needed.';

export function OrderWorkbench() {
  const form = useForm<JudgmentDocument>({ defaultValues: blankDocument });
  const values = form.watch();
  const [mounted, setMounted] = useState(false);
  const [html, setHtml] = useState("");
  const [pending, setPending] = useState(false);
  const [issues, setIssues] = useState<string[]>([]);
  const [status, setStatus] = useState("Loading the Chanel reference order…");
  const [log, setLog] = useState<LogEntry[]>([]);
  const snapshot = JSON.stringify(values);

  const loadReference = useCallback(async () => {
    const response = await fetch("/api/reference");
    if (!response.ok) throw new Error("The reference order could not be loaded.");
    const parsed = documentSchema.parse(await response.json());
    form.reset({ ...parsed, orderedClauses: ensureIds(parsed.orderedClauses) });
    setStatus("Chanel reference loaded.");
  }, [form]);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem("fdj-export-log");
    if (stored) setLog(JSON.parse(stored) as LogEntry[]);
    void loadReference().catch((error: unknown) => {
      setStatus(error instanceof Error ? error.message : "Reference load failed.");
    });
  }, [loadReference]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      setPending(true);
      void fetch("/api/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: snapshot,
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(await response.text());
          const text = await response.text();
          if (!cancelled) setHtml(text);
        })
        .catch(() => {
          if (!cancelled) setHtml("");
        })
        .finally(() => {
          if (!cancelled) setPending(false);
        });
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [snapshot]);

  function saveDraft(download: boolean) {
    const current = form.getValues();
    localStorage.setItem("fdj-document", JSON.stringify(current));
    setStatus("Draft saved in this browser.");
    if (!download) return;
    const parsed = documentSchema.safeParse(current);
    const name = parsed.success ? exportFilename(parsed.data).replace(/\.pdf$/, ".json") : "order-draft.json";
    downloadBlob(new Blob([JSON.stringify(current, null, 2)], { type: "application/json" }), name);
  }

  async function exportPdf() {
    const parsed = documentSchema.safeParse(form.getValues());
    if (!parsed.success) {
      setIssues(parsed.error.issues.map((issue) => `${issue.path.join(".") || "document"}: ${issue.message}`));
      setStatus("Export blocked. Fix the highlighted fields.");
      return;
    }
    setIssues([]);
    setStatus("Rendering PDF…");
    setPending(true);
    try {
      const response = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string; issues?: Array<{ path: Array<string | number>; message: string }> } | null;
        if (payload?.issues?.length) {
          setIssues(payload.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
        }
        throw new Error(payload?.error || "Export failed.");
      }
      const filename = filenameFrom(response.headers.get("Content-Disposition")) ?? exportFilename(parsed.data);
      downloadBlob(await response.blob(), filename);
      const entry = { at: new Date().toISOString(), filename };
      const next = [entry, ...log].slice(0, 20);
      setLog(next);
      localStorage.setItem("fdj-export-log", JSON.stringify(next));
      setStatus(`Downloaded ${filename}.`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Export failed.");
    } finally {
      setPending(false);
    }
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveDraft(true);
      }
      if (event.key.toLowerCase() === "p") {
        event.preventDefault();
        void exportPdf();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const scheduleA = values.scheduleA ?? blankDocument.scheduleA;
  const scheduleB = values.scheduleB ?? blankDocument.scheduleB;

  if (!mounted) {
    return (
      <div className="grid h-screen place-items-center text-sm text-zinc-500">Loading the order form…</div>
    );
  }

  return (
    <div className="grid h-screen grid-cols-1 lg:grid-cols-[minmax(280px,1fr)_minmax(0,2.2fr)]">
      <form
        className="overflow-y-auto border-r border-zinc-200 px-5 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          void exportPdf();
        }}
      >
        <div className="mb-4 flex flex-col gap-3">
          <div>
            <p className="text-xs tracking-wide text-zinc-500 uppercase">Southern District of Florida</p>
            <h1 className="text-xl font-semibold">Final Default Judgment &amp; Order</h1>
            <p className="text-sm text-zinc-600">{status}</p>
            <Link href="/" className="text-sm text-blue-700 underline">
              Edit any PDF
            </Link>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void loadReference()}>
              Chanel reference
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                form.reset(blankDocument);
                setStatus("Blank order.");
              }}
            >
              Blank order
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => saveDraft(true)}>
              Save JSON
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const stored = localStorage.getItem("fdj-document");
                if (!stored) {
                  setStatus("No saved draft in this browser.");
                  return;
                }
                const parsed = documentSchema.safeParse(JSON.parse(stored));
                if (!parsed.success) {
                  setStatus("The saved draft is not valid.");
                  return;
                }
                form.reset({ ...parsed.data, orderedClauses: ensureIds(parsed.data.orderedClauses) });
                setStatus("Saved draft restored.");
              }}
            >
              Load saved
            </Button>
            <label className="inline-flex cursor-pointer items-center rounded-lg border px-2.5 text-sm">
              Open JSON
              <input
                type="file"
                accept="application/json"
                className="hidden"
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const parsed = documentSchema.safeParse(JSON.parse(await file.text()));
                  if (!parsed.success) {
                    setIssues(parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
                    setStatus("That file is not a valid order.");
                    return;
                  }
                  form.reset({ ...parsed.data, orderedClauses: ensureIds(parsed.data.orderedClauses) });
                  setIssues([]);
                  setStatus(`Loaded ${file.name}.`);
                  event.target.value = "";
                }}
              />
            </label>
            <Button type="submit" size="sm">
              Export PDF
            </Button>
          </div>
          <p className="text-xs text-zinc-500">Ctrl+S saves a JSON copy. Ctrl+P exports the PDF.</p>
          {issues.length ? (
            <ul className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              {issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          ) : null}
        </div>

        <CaseMetadataForm
          metadata={values.metadata}
          caseNumberFull={values.caseNumberFull}
          caseTypeSuffix={values.caseTypeSuffix}
          judgeLastName={values.judgeLastName}
          magistrateLastName={values.magistrateLastName}
          onMetadata={(metadata) => form.setValue("metadata", metadata)}
          onCase={(patch) => {
            if (patch.caseNumberFull !== undefined) form.setValue("caseNumberFull", patch.caseNumberFull);
            if (patch.caseTypeSuffix !== undefined) form.setValue("caseTypeSuffix", patch.caseTypeSuffix);
            if (patch.judgeLastName !== undefined) form.setValue("judgeLastName", patch.judgeLastName);
            if (patch.magistrateLastName !== undefined) form.setValue("magistrateLastName", patch.magistrateLastName);
          }}
        />
        <CourtHeaderDisplay />
        <CaptionForm caption={values.caption} onChange={(caption) => form.setValue("caption", caption)} />
        <OrderBodyEditor
          paragraphs={values.orderBody.paragraphs}
          usingExactMarkup={Boolean(values.bodyHtml)}
          onChange={(paragraphs) => {
            form.setValue("orderBody", { paragraphs });
            form.setValue("bodyHtml", "");
          }}
          onUseStructured={() => form.setValue("bodyHtml", "")}
        />
        <ClauseBuilder
          clauses={values.orderedClauses}
          onChange={(orderedClauses) => {
            form.setValue("orderedClauses", orderedClauses);
            form.setValue("bodyHtml", "");
          }}
        />
        <ClosingDateForm closing={values.closing} onChange={(closing) => form.setValue("closing", closing)} />
        <SignatureBlockForm
          signature={values.signature}
          onChange={(signature) => form.setValue("signature", signature)}
          onJudge={(judge) => applyJudge(form, judge)}
        />
        {scheduleA ? (
          <ScheduleTableBuilder
            title={'PART 07 — Schedule "A"'}
            note={scheduleANote}
            value={scheduleA}
            onChange={(schedule) => form.setValue("scheduleA", schedule)}
          />
        ) : null}
        {scheduleB ? (
          <ScheduleTableBuilder
            title={'PART 08 — Schedule "B"'}
            note={scheduleBNote}
            value={scheduleB}
            onChange={(schedule) => form.setValue("scheduleB", schedule)}
          />
        ) : null}
        <GpoStampToggle stamp={values.gpoStamp} onChange={(stamp) => form.setValue("gpoStamp", stamp)} />

        <section className="py-5">
          <h2 className="mb-2 text-sm font-semibold">Export log</h2>
          {log.length === 0 ? (
            <p className="text-xs text-zinc-500">No PDFs exported from this browser yet.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-xs text-zinc-600">
              {log.map((entry) => (
                <li key={`${entry.at}-${entry.filename}`}>
                  {entry.filename} · {entry.at}
                </li>
              ))}
            </ul>
          )}
        </section>
      </form>
      <DocumentPreview html={html} pending={pending} />
    </div>
  );
}

function applyJudge(form: ReturnType<typeof useForm<JudgmentDocument>>, judge: JudgeRecord) {
  const signature = form.getValues("signature");
  form.setValue("signature", {
    ...signature,
    judgeFullName: judge.judgeFullName,
    judgeTitle: judge.judgeTitle,
    signatureImagePath: judge.signatureImagePath,
  });
  form.setValue("judgeLastName", judge.judgeLastName);
  form.setValue("magistrateLastName", judge.magistrateLastName);
  form.setValue("metadata", { ...form.getValues("metadata"), judgeInitials: judge.judgeInitials });
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function filenameFrom(header: string | null): string | null {
  const match = header?.match(/filename="([^"]+)"/);
  return match?.[1] ?? null;
}

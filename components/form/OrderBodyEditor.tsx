"use client";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { JudgmentDocument } from "@/lib/schema";
import { FormSection } from "./FormSection";

const note =
  "Order Body — The main narrative text of the order. Reference begins: 'The Plaintiff filed a Complaint [ECF No. 1], to which the Defendants did not respond. The Plaintiff then filed a Motion for Default Judgment [ECF No. 33]...' Paste the full procedural history. Use the Block Quote button for indented single-spaced quotations. Footnotes can be added with the footnote button.";

type Paragraph = JudgmentDocument["orderBody"]["paragraphs"][number];

export function OrderBodyEditor({
  paragraphs,
  usingExactMarkup,
  onChange,
  onUseStructured,
}: {
  paragraphs: Paragraph[];
  usingExactMarkup: boolean;
  onChange: (next: Paragraph[]) => void;
  onUseStructured: () => void;
}) {
  function update(index: number, patch: Partial<Paragraph>) {
    onChange(paragraphs.map((paragraph, item) => (item === index ? { ...paragraph, ...patch } : paragraph)));
  }

  function add(type: Paragraph["type"]) {
    const footnoteNumber =
      type === "footnote"
        ? Math.max(0, ...paragraphs.map((paragraph) => paragraph.footnoteNumber ?? 0)) + 1
        : undefined;
    onChange([...paragraphs, { type, content: "", footnoteNumber }]);
  }

  return (
    <FormSection title="PART 05-B — Order Body" note={note}>
      {usingExactMarkup ? (
        <div className="flex flex-col gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <p>
            This draft is using the Chanel order&apos;s exact body markup, so the PDF keeps that order&apos;s line
            breaks. Editing a paragraph, or choosing structured text, switches the PDF to the paragraphs and clauses
            below.
          </p>
          <Button type="button" variant="outline" size="sm" className="w-fit" onClick={onUseStructured}>
            Use structured text
          </Button>
        </div>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => add("paragraph")}>
          Add paragraph
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => add("blockquote")}>
          Add block quote
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => add("footnote")}>
          Add footnote
        </Button>
      </div>
      <div className="flex flex-col gap-3">
        {paragraphs.map((paragraph, index) => (
          <div key={`${paragraph.type}-${index}`} className="flex flex-col gap-2 rounded-md border p-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-zinc-600">
                {paragraph.type}
                <select
                  className="ml-2 rounded border px-1 py-0.5"
                  value={paragraph.type}
                  onChange={(event) => update(index, { type: event.target.value as Paragraph["type"] })}
                >
                  <option value="paragraph">paragraph</option>
                  <option value="blockquote">blockquote</option>
                  <option value="footnote">footnote</option>
                </select>
              </label>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onChange(paragraphs.filter((_, item) => item !== index))}
              >
                Remove
              </Button>
            </div>
            {paragraph.type === "footnote" ? (
              <label className="text-xs text-zinc-600">
                Number
                <input
                  className="ml-2 w-16 rounded border px-1"
                  value={paragraph.footnoteNumber ?? ""}
                  onChange={(event) => update(index, { footnoteNumber: Number(event.target.value) || undefined })}
                />
              </label>
            ) : null}
            <Textarea
              value={paragraph.content}
              onChange={(event) => update(index, { content: event.target.value })}
            />
          </div>
        ))}
      </div>
    </FormSection>
  );
}

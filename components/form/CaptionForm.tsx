"use client";

import { Input } from "@/components/ui/input";
import type { JudgmentDocument } from "@/lib/schema";
import { Field, FormSection } from "./FormSection";

const note =
  "Case Caption — Plaintiff vs. Defendant names. Reference: 'CHANEL, INC., Plaintiff, v. FAKESCHANELSHOP.COM, et al., Defendants.' Enter names exactly as they appear on the complaint. Use ALL CAPS for party names.";

export function CaptionForm({
  caption,
  onChange,
}: {
  caption: JudgmentDocument["caption"];
  onChange: (next: JudgmentDocument["caption"]) => void;
}) {
  function set(patch: Partial<JudgmentDocument["caption"]>) {
    onChange({ ...caption, ...patch });
  }

  return (
    <FormSection title="PART 04 — Case Caption" note={note}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Plaintiff name">
          <Input value={caption.plaintiffName} onChange={(event) => set({ plaintiffName: event.target.value })} />
        </Field>
        <Field label="Plaintiff label">
          <Input value={caption.plaintiffLabel} onChange={(event) => set({ plaintiffLabel: event.target.value })} />
        </Field>
        <Field label="Defendant name">
          <Input value={caption.defendantName} onChange={(event) => set({ defendantName: event.target.value })} />
        </Field>
        <Field label="Defendant suffix">
          <Input value={caption.defendantSuffix} onChange={(event) => set({ defendantSuffix: event.target.value })} />
        </Field>
        <Field label="Defendant label">
          <Input value={caption.defendantLabel} onChange={(event) => set({ defendantLabel: event.target.value })} />
        </Field>
      </div>
    </FormSection>
  );
}

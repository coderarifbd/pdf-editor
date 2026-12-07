"use client";

import { Input } from "@/components/ui/input";
import type { JudgmentDocument } from "@/lib/schema";
import { Field, FormSection } from "./FormSection";

const note =
  "Closing Date — The 'DONE AND ORDERED' line. Reference: 'DONE AND ORDERED in Fort Lauderdale, Florida this 6th day of July 2022.' Enter the city, state, and date of the order. A plain day number such as 6 is printed as 6th.";

export function ClosingDateForm({
  closing,
  onChange,
}: {
  closing: JudgmentDocument["closing"];
  onChange: (next: JudgmentDocument["closing"]) => void;
}) {
  function set(patch: Partial<JudgmentDocument["closing"]>) {
    onChange({ ...closing, ...patch });
  }

  return (
    <FormSection title="PART 05-D — Closing Date" note={note}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City">
          <Input value={closing.city} onChange={(event) => set({ city: event.target.value })} />
        </Field>
        <Field label="State">
          <Input value={closing.state} onChange={(event) => set({ state: event.target.value })} />
        </Field>
        <Field label="Day">
          <Input value={closing.day} onChange={(event) => set({ day: event.target.value })} />
        </Field>
        <Field label="Month">
          <Input value={closing.month} onChange={(event) => set({ month: event.target.value })} />
        </Field>
        <Field label="Year">
          <Input value={closing.year} onChange={(event) => set({ year: event.target.value })} />
        </Field>
      </div>
    </FormSection>
  );
}

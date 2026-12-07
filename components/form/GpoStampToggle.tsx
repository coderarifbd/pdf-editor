"use client";

import type { JudgmentDocument } from "@/lib/schema";
import { FormSection } from "./FormSection";

const note =
  "GPO Authentication Stamp — The seal at the lower left of the order. Reference: the stamp appears on page 1 only. Turn it on or off, and choose whether it prints on the first page or on every page.";

export function GpoStampToggle({
  stamp,
  onChange,
}: {
  stamp: JudgmentDocument["gpoStamp"];
  onChange: (next: JudgmentDocument["gpoStamp"]) => void;
}) {
  return (
    <FormSection title="PART 09 — GPO Authentication Stamp" note={note}>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stamp.enabled}
          onChange={(event) => onChange({ ...stamp, enabled: event.target.checked })}
        />
        Show the GPO stamp
      </label>
      <div className="flex gap-4 text-sm">
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="gpo-pages"
            checked={stamp.showOnPages === "first"}
            onChange={() => onChange({ ...stamp, showOnPages: "first" })}
          />
          First page
        </label>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="gpo-pages"
            checked={stamp.showOnPages === "all"}
            onChange={() => onChange({ ...stamp, showOnPages: "all" })}
          />
          Every page
        </label>
      </div>
    </FormSection>
  );
}

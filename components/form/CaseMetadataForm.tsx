"use client";

import { Input } from "@/components/ui/input";
import type { JudgmentDocument } from "@/lib/schema";
import { Field, FormSection } from "./FormSection";

const headerNote =
  "CM/ECF Docket Header — The blue stamp at the top of every page. Reference: 'Case 0:21-cv-62079-RKA  Document 39  Entered on FLSD Docket 07/07/2022  Page 1 of 10'. Enter each component separately. Page numbers are auto-calculated.";

const caseNote =
  "Case Number — The case identifier below the court name. Reference: 'CASE NO. 21-62079-CIV-ALTMAN/Hunt'. Format: [year]-[number]-[type]-[JUDGE]/[Magistrate].";

type Metadata = JudgmentDocument["metadata"];

export function CaseMetadataForm({
  metadata,
  caseNumberFull,
  caseTypeSuffix,
  judgeLastName,
  magistrateLastName,
  onMetadata,
  onCase,
}: {
  metadata: Metadata;
  caseNumberFull: string;
  caseTypeSuffix: string;
  judgeLastName: string;
  magistrateLastName: string;
  onMetadata: (next: Metadata) => void;
  onCase: (patch: {
    caseNumberFull?: string;
    caseTypeSuffix?: string;
    judgeLastName?: string;
    magistrateLastName?: string;
  }) => void;
}) {
  function setMeta(patch: Partial<Metadata>) {
    const next = { ...metadata, ...patch };
    onMetadata(next);
    if (patch.caseYear !== undefined || patch.caseNumber !== undefined) {
      onCase({ caseNumberFull: `${next.caseYear}-${next.caseNumber}` });
    }
  }

  return (
    <>
      <FormSection title="PART 01 — CM/ECF Docket Header" note={headerNote}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Case prefix">
            <Input value={metadata.casePrefix} onChange={(event) => setMeta({ casePrefix: event.target.value })} />
          </Field>
          <Field label="Year">
            <Input value={metadata.caseYear} maxLength={2} onChange={(event) => setMeta({ caseYear: event.target.value })} />
          </Field>
          <Field label="Type">
            <Input value={metadata.caseType} onChange={(event) => setMeta({ caseType: event.target.value })} />
          </Field>
          <Field label="Case number">
            <Input value={metadata.caseNumber} onChange={(event) => setMeta({ caseNumber: event.target.value })} />
          </Field>
          <Field label="Judge initials">
            <Input value={metadata.judgeInitials} maxLength={5} onChange={(event) => setMeta({ judgeInitials: event.target.value })} />
          </Field>
          <Field label="Document number">
            <Input value={metadata.documentNumber} onChange={(event) => setMeta({ documentNumber: event.target.value })} />
          </Field>
          <Field label="Docket code">
            <Input value={metadata.docketCode} onChange={(event) => setMeta({ docketCode: event.target.value })} />
          </Field>
          <Field label="Docket date">
            <Input value={metadata.docketDate} onChange={(event) => setMeta({ docketDate: event.target.value })} placeholder="MM/DD/YYYY" />
          </Field>
        </div>
      </FormSection>
      <FormSection title="PART 03 — Case Number" note={caseNote}>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Case number line">
            <Input value={caseNumberFull} onChange={(event) => onCase({ caseNumberFull: event.target.value })} />
          </Field>
          <Field label="Type suffix">
            <Input value={caseTypeSuffix} onChange={(event) => onCase({ caseTypeSuffix: event.target.value })} />
          </Field>
          <Field label="Judge last name">
            <Input value={judgeLastName} onChange={(event) => onCase({ judgeLastName: event.target.value })} />
          </Field>
          <Field label="Magistrate last name">
            <Input value={magistrateLastName} onChange={(event) => onCase({ magistrateLastName: event.target.value })} />
          </Field>
        </div>
        <p className="text-xs text-zinc-500">
          CASE NO. {caseNumberFull}-{caseTypeSuffix}-{judgeLastName}/{magistrateLastName}
        </p>
      </FormSection>
    </>
  );
}

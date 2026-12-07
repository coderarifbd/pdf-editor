"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import type { JudgmentDocument } from "@/lib/schema";
import { Field, FormSection } from "./FormSection";

const note =
  "Signature Block — Judge's signature, name, title, and CC line. Reference: Judge ROY K. ALTMAN, UNITED STATES DISTRICT JUDGE. cc: counsel of record. Select the judge from the dropdown — their signature image and title load automatically.";

export type JudgeRecord = {
  id: string;
  judgeFullName: string;
  judgeLastName: string;
  judgeInitials: string;
  judgeTitle: string;
  signatureImagePath: string;
  magistrateLastName: string;
};

export function SignatureBlockForm({
  signature,
  onChange,
  onJudge,
}: {
  signature: JudgmentDocument["signature"];
  onChange: (next: JudgmentDocument["signature"]) => void;
  onJudge: (judge: JudgeRecord) => void;
}) {
  const [judges, setJudges] = useState<JudgeRecord[]>([]);

  useEffect(() => {
    void fetch("/api/judges")
      .then((response) => response.json())
      .then((data: JudgeRecord[]) => setJudges(data))
      .catch(() => setJudges([]));
  }, []);

  return (
    <FormSection title="PART 06 — Signature Block" note={note}>
      <Field label="Judge">
        <select
          className="h-8 rounded-lg border px-2 text-sm"
          value={judges.find((judge) => judge.judgeFullName === signature.judgeFullName)?.id ?? ""}
          onChange={(event) => {
            const judge = judges.find((item) => item.id === event.target.value);
            if (judge) onJudge(judge);
          }}
        >
          <option value="">Select a judge</option>
          {judges.map((judge) => (
            <option key={judge.id} value={judge.id}>
              {judge.judgeFullName}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Full name">
          <Input
            value={signature.judgeFullName}
            onChange={(event) => onChange({ ...signature, judgeFullName: event.target.value })}
          />
        </Field>
        <Field label="Title">
          <Input
            value={signature.judgeTitle}
            onChange={(event) => onChange({ ...signature, judgeTitle: event.target.value })}
          />
        </Field>
        <Field label="Signature image path">
          <Input
            value={signature.signatureImagePath}
            onChange={(event) => onChange({ ...signature, signatureImagePath: event.target.value })}
          />
        </Field>
        <Field label="CC recipients">
          <Input
            value={signature.ccRecipients.join(", ")}
            onChange={(event) =>
              onChange({
                ...signature,
                ccRecipients: event.target.value
                  .split(",")
                  .map((item) => item.trim())
                  .filter(Boolean),
              })
            }
          />
        </Field>
      </div>
    </FormSection>
  );
}

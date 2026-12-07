import type { JudgmentDocument } from "./schema";

export function exportFilename(document: JudgmentDocument): string {
  const date = document.metadata.docketDate.replaceAll("/", "-");
  const caseNumber = document.caseNumberFull.replaceAll(":", "-");
  return `Order_${caseNumber}_${document.metadata.documentNumber}_${date}.pdf`;
}

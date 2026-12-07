import type { JudgmentDocument } from "./schema";

export const blankDocument: JudgmentDocument = {
  metadata: {
    casePrefix: "0",
    caseYear: "26",
    caseType: "cv",
    caseNumber: "10001",
    judgeInitials: "RKA",
    documentNumber: "1",
    docketCode: "FLSD",
    docketDate: "01/01/2026",
  },
  caseNumberFull: "26-10001",
  caseTypeSuffix: "CIV",
  judgeLastName: "ALTMAN",
  magistrateLastName: "Hunt",
  caption: {
    plaintiffName: "",
    plaintiffLabel: "Plaintiff",
    defendantName: "",
    defendantSuffix: "et al.",
    defendantLabel: "Defendants",
  },
  orderBody: {
    paragraphs: [
      {
        type: "paragraph",
        content: "The Plaintiff filed a Complaint, to which the Defendants did not respond.",
      },
    ],
  },
  orderedClauses: [
    {
      id: "clause-granted",
      level: "1",
      content: "The Motion is GRANTED.",
      isUnderlined: false,
    },
  ],
  closing: {
    city: "Fort Lauderdale",
    state: "Florida",
    day: "1",
    month: "January",
    year: "2026",
  },
  signature: {
    judgeFullName: "ROY K. ALTMAN",
    judgeTitle: "UNITED STATES DISTRICT JUDGE",
    signatureImagePath: "/assets/signatures/roy-k-altman.png",
    ccRecipients: ["counsel of record"],
  },
  scheduleA: {
    enabled: true,
    title: "SCHEDULE “A”",
    subtitle: "DEFENDANTS BY NUMBER AND SUBJECT DOMAIN NAME",
    columns: ["Defendant\nNumber", "Defendant /\nSubject Domain Name"],
    rows: [],
    showHeader: true,
    numericFirst: true,
    tableClass: "grid",
  },
  scheduleB: {
    enabled: true,
    title: "SCHEDULE “B”",
    subtitle: "E-MAIL ADDRESSES",
    columns: ["Email"],
    rows: [],
    showHeader: false,
    numericFirst: false,
    tableClass: "emails",
  },
  gpoStamp: { enabled: true, showOnPages: "first" },
};

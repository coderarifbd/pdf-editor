import { z } from "zod";

export const clauseLevelSchema = z.enum(["1", "a", "i", "A"]);

export type Clause = {
  id?: string;
  level: z.infer<typeof clauseLevelSchema>;
  content: string;
  subHeading?: string;
  isUnderlined: boolean;
  spread?: boolean;
  boldPhrases?: string[];
  children?: Clause[];
};

export const clauseSchema: z.ZodType<Clause> = z.lazy(() =>
  z.object({
    id: z.string().optional(),
    level: clauseLevelSchema,
    content: z.string(),
    subHeading: z.string().optional(),
    isUnderlined: z.boolean(),
    spread: z.boolean().optional(),
    boldPhrases: z.array(z.string()).optional(),
    children: z.array(clauseSchema).optional(),
  }),
);

const scheduleSchema = z.object({
  enabled: z.boolean().default(true),
  title: z.string(),
  subtitle: z.string(),
  columns: z.array(z.string()).min(1).max(5),
  rows: z.array(z.array(z.string())),
  showHeader: z.boolean().optional(),
  numericFirst: z.boolean().optional(),
  tableClass: z.enum(["grid", "emails"]).optional(),
});

export const documentSchema = z.object({
  metadata: z.object({
    casePrefix: z.string().default("0"),
    caseYear: z.string().regex(/^\d{2}$/),
    caseType: z.string().default("cv"),
    caseNumber: z.string().regex(/^\d+$/),
    judgeInitials: z.string().max(5),
    documentNumber: z.string(),
    docketCode: z.string().default("FLSD"),
    docketDate: z.string(),
  }),
  caseNumberFull: z.string(),
  caseTypeSuffix: z.string().default("CIV"),
  judgeLastName: z.string(),
  magistrateLastName: z.string(),
  caption: z.object({
    plaintiffName: z.string(),
    plaintiffLabel: z.string().default("Plaintiff"),
    defendantName: z.string(),
    defendantSuffix: z.string().default(", et al."),
    defendantLabel: z.string().default("Defendants"),
  }),
  orderBody: z.object({
    paragraphs: z.array(
      z.object({
        type: z.enum(["paragraph", "blockquote", "footnote"]),
        content: z.string(),
        footnoteNumber: z.number().optional(),
      }),
    ),
  }),
  orderedClauses: z.array(clauseSchema),
  closing: z.object({
    city: z.string(),
    state: z.string(),
    day: z.string(),
    month: z.string(),
    year: z.string(),
  }),
  signature: z.object({
    judgeFullName: z.string(),
    judgeTitle: z.string().default("UNITED STATES DISTRICT JUDGE"),
    signatureImagePath: z.string(),
    ccRecipients: z.array(z.string()).default(["counsel of record"]),
  }),
  scheduleA: scheduleSchema.optional(),
  scheduleB: scheduleSchema.optional(),
  gpoStamp: z.object({
    enabled: z.boolean().default(true),
    showOnPages: z.enum(["first", "all"]).default("first"),
  }),
  /** Exact order body markup. Used for the reference document. */
  bodyHtml: z.string().optional(),
});

export type JudgmentDocument = z.infer<typeof documentSchema>;

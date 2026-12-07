"use client";

import { useEffect, useState } from "react";
import "@/templates/order.css";

const SAMPLES = [
  {
    label: "Garamond Bold 12pt",
    className: "court-bold",
    text: "CHANEL, INC.",
    expectedPt: 84.84,
  },
  {
    label: "Garamond Italic 12pt",
    className: "court-italic",
    text: "Plaintiff",
    expectedPt: 32.75,
  },
  {
    label: "Garamond Regular 12pt",
    className: "court-regular",
    text: "The quick brown fox",
    expectedPt: null,
  },
  {
    label: "Liberation Sans 12pt header",
    className: "header",
    text: "Case 0:21-cv-62079-RKA",
    expectedPt: null,
  },
  {
    label: "Arial 12pt list marker",
    className: "marker",
    text: "1. a. i.",
    expectedPt: null,
  },
] as const;

function measurePt(className: string, text: string): number | null {
  const probe = document.querySelector<HTMLElement>(`[data-sample="${className}"]`);
  if (!probe) return null;
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) return null;
  const style = getComputedStyle(probe);
  context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const pixels = context.measureText(text).width;
  return (pixels * 72) / 96;
}

export default function FontTestPage() {
  const [widths, setWidths] = useState<Record<string, number | null>>({});

  useEffect(() => {
    let cancelled = false;
    void document.fonts.ready.then(() => {
      if (cancelled) return;
      const next: Record<string, number | null> = {};
      for (const sample of SAMPLES) {
        next[sample.className] = measurePt(sample.className, sample.text);
      }
      setWidths(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <main className="specimen">
      <p className="header">Case 0:21-cv-62079-RKA Document 39 Entered on FLSD Docket 07/07/2022 Page 1 of 10</p>
      <h1>UNITED STATES DISTRICT COURT</h1>
      <h1>SOUTHERN DISTRICT OF FLORIDA</h1>
      {SAMPLES.map((sample) => {
        const measured = widths[sample.className];
        const delta =
          measured != null && sample.expectedPt != null
            ? Math.abs(measured - sample.expectedPt)
            : null;
        return (
          <p key={sample.className} data-sample={sample.className} className={sample.className}>
            {sample.label}: {sample.text}
            {measured != null ? ` — ${measured.toFixed(2)}pt` : ""}
            {delta != null ? ` (reference delta ${delta.toFixed(2)}pt)` : ""}
          </p>
        );
      })}
    </main>
  );
}

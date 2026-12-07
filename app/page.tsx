import type { Metadata } from "next";
import { PdfWordEditor } from "@/components/pdf-editor/PdfWordEditor";

export const metadata: Metadata = {
  title: "PDF word editor",
  description: "Click a word in a PDF, edit it in the same font, and reflow the paragraph.",
};

export default function Home() {
  return <PdfWordEditor />;
}

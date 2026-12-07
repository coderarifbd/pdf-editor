import fitz

PDF = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
OUT = r"F:\Velos Hub\PDF-generator\scripts\ref-lines.txt"

doc = fitz.open(PDF)
with open(OUT, "w", encoding="utf-8") as handle:
    for index, page in enumerate(doc):
        handle.write(f"\n===== PAGE {index + 1} =====\n")
        data = page.get_text("dict")
        lines = []
        for block in data["blocks"]:
            if block.get("type") != 0:
                continue
            for line in block["lines"]:
                spans = line["spans"]
                text = "".join(span["text"] for span in spans).rstrip()
                if not text.strip():
                    continue
                fonts = "+".join(
                    dict.fromkeys(
                        f"{span['font'][:1]}{int(span['flags'])}" for span in spans
                    )
                )
                # more readable font tags
                tags = []
                for span in spans:
                    piece = span["text"]
                    if not piece.strip() and piece != " ":
                        continue
                    style = []
                    if "Bold" in span["font"] or span["flags"] & 16:
                        style.append("b")
                    if "Italic" in span["font"] or span["flags"] & 2:
                        style.append("i")
                    if abs(span["size"] - 12) > 0.2:
                        style.append(f"{span['size']:.1f}")
                    if span["font"].startswith("Arial") or span["font"].startswith("Liberation"):
                        style.append(span["font"].split("-")[0][:6])
                    mark = "".join(style) or "r"
                    tags.append(f"[{mark}]{piece}")
                x0 = round(line["bbox"][0], 1)
                y0 = round(line["bbox"][1], 1)
                x1 = round(line["bbox"][2], 1)
                handle.write(f"{y0:6.1f} {x0:6.1f}-{x1:6.1f} {''.join(tags)}\n")
print("wrote", OUT)

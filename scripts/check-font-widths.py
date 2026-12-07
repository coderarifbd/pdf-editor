"""Compare installed Garamond / Liberation Sans advances to the reference PDF.

Full justified lines are wider in the PDF because Word stretches them to the
margin. This check uses short, non-justified spans, which expose the font
metrics themselves.
"""

import sys

import fitz

PDF = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
FONTS = {
    "Garamond-Bold": r"C:\Windows\Fonts\GARABD.TTF",
    "Garamond": r"C:\Windows\Fonts\GARA.TTF",
    "Garamond-Italic": r"C:\Windows\Fonts\GARAIT.TTF",
    "LiberationSans": r"F:\Velos Hub\PDF-generator\public\fonts\LiberationSans-Regular.ttf",
    "ArialMT": r"C:\Windows\Fonts\arial.ttf",
}

TARGETS = {
    ("Garamond-Bold", "CHANEL, INC."),
    ("Garamond-Bold", "FAKESCHANELSHOP.COM"),
    ("Garamond-Italic", "Plaintiff"),
    ("Garamond-Italic", "Defendants"),
    ("Garamond-Bold", "ORDER"),
}


def main() -> int:
    loaded = {name: fitz.Font(fontfile=path) for name, path in FONTS.items()}
    doc = fitz.open(PDF)
    found = set()
    worst = 0.0
    for page in doc:
        data = page.get_text("dict")
        for block in data["blocks"]:
            if block.get("type") != 0:
                continue
            for line in block["lines"]:
                for span in line["spans"]:
                    text = span["text"].strip()
                    key = (span["font"], text)
                    if key not in TARGETS or key in found:
                        continue
                    pdf_width = span["bbox"][2] - span["bbox"][0]
                    local = loaded[span["font"]].text_length(text, fontsize=span["size"])
                    delta = abs(local - pdf_width)
                    worst = max(worst, delta)
                    found.add(key)
                    status = "OK" if delta < 0.35 else "BAD"
                    print(f"{status} {span['font']:16} {text!r:28} delta={delta:.3f}pt")

    header_font = loaded["LiberationSans"]
    arial = loaded["ArialMT"]
    sample = "Case 0:21-cv-62079-RKA   Document 39"
    metric = abs(
        header_font.text_length(sample, fontsize=12) - arial.text_length(sample, fontsize=12)
    )
    print(f"Liberation Sans vs Arial metric delta={metric:.3f}pt")

    missing = TARGETS - found
    if missing:
        print("MISSING", missing)
        return 1
    if worst >= 0.35 or metric >= 0.35:
        print(f"FAIL worst={worst:.3f}")
        return 1
    print(f"PASS worst={worst:.3f}pt")
    return 0


if __name__ == "__main__":
    sys.exit(main())

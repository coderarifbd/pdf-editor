import fitz

PDF = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
doc = fitz.open(PDF)
page = doc[1]
data = page.get_text("dict")
for block in data["blocks"]:
    if block.get("type") != 0:
        continue
    for line in block["lines"]:
        text = "".join(s["text"] for s in line["spans"])
        if "FED" in text or "R. C" in text or text.strip()[:2].isdigit() and "sold" in text:
            print("---", repr(text[:80]))
            for s in line["spans"]:
                print(
                    " ",
                    round(s["bbox"][0], 1),
                    s["font"],
                    round(s["size"], 2),
                    repr(s["text"][:40]),
                )

print("\n== stray numbers page 3 and 4 ==")
for pi in (2, 3):
    page = doc[pi]
    data = page.get_text("dict")
    for block in data["blocks"]:
        if block.get("type") != 0:
            continue
        for line in block["lines"]:
            text = "".join(s["text"] for s in line["spans"])
            if any(token in text for token in ("19 sold", "unlawful", "their ")):
                if "19" in text or "20" in text or text.strip().startswith("their"):
                    print("P", pi + 1, round(line["bbox"][1], 1), repr(text[:90]))
                    for s in line["spans"]:
                        if s["text"].strip() in {"19", "20"} or "sold" in s["text"] or "unlawful" in s["text"]:
                            print("   span", round(s["bbox"][0], 1), round(s["size"], 2), repr(s["text"]))

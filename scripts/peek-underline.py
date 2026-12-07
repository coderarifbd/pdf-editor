import pymupdf

pdf = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
doc = pymupdf.open(pdf)
page = doc[2]
print("page", page.rect)
for block in page.get_text("dict")["blocks"]:
    if block.get("type") != 0:
        continue
    for line in block["lines"]:
        text = "".join(span["text"] for span in line["spans"])
        if "Permanent" in text or "Relief" in text or text.strip().startswith("a."):
            for span in line["spans"]:
                print("SPAN", span["flags"], round(span["size"], 2), span["font"], span["bbox"], repr(span["text"][:80]))
print("--- drawings near y 70-140 ---")
for drawing in page.get_drawings():
    rect = drawing.get("rect")
    if rect is None:
        continue
    if 60 < rect.y0 < 160 and rect.width > 8 and rect.height < 3:
        print(round(rect.x0, 1), round(rect.y0, 1), round(rect.x1, 1), round(rect.y1, 1), "w", round(rect.width, 2), "h", round(rect.height, 2), drawing.get("color"), drawing.get("width"))

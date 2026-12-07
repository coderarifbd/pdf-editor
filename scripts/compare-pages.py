import fitz

generated = r"F:\Velos Hub\PDF-generator\output\static-order.pdf"
reference = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"

def summary(path, label):
    doc = fitz.open(path)
    print(f"\n==== {label} pages={doc.page_count} ====")
    for index, page in enumerate(doc):
        lines = []
        for block in page.get_text("dict")["blocks"]:
            if block.get("type") != 0:
                continue
            for line in block["lines"]:
                text = "".join(span["text"] for span in line["spans"]).strip()
                if not text or text.startswith("Case "):
                    continue
                y = round(line["bbox"][1], 1)
                x = round(line["bbox"][0], 1)
                lines.append((y, x, text[:70]))
        lines.sort()
        print(f"-- page {index+1} first/last --")
        for item in lines[:3]:
            print(" ", item)
        if len(lines) > 3:
            print("  ...")
            for item in lines[-2:]:
                print(" ", item)

summary(generated, "GENERATED")
summary(reference, "REFERENCE")

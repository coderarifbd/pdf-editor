import fitz

doc = fitz.open(r"F:\Velos Hub\PDF-generator\output\static-order.pdf")
print("pages", doc.page_count)
for index, page in enumerate(doc):
    headers = []
    folios = []
    for block in page.get_text("dict")["blocks"]:
        if block.get("type") != 0:
            continue
        for line in block["lines"]:
            text = "".join(span["text"] for span in line["spans"])
            y = line["bbox"][1]
            x0 = line["bbox"][0]
            x1 = line["bbox"][2]
            if "Case " in text or "Page " in text:
                headers.append((round(y, 1), round(x0, 1), round(x1, 1), text))
            if y > 720 and text.strip().isdigit():
                folios.append((round(y, 1), text.strip()))
    print(f"page {index+1}")
    for item in headers:
        print("  H", item)
    print("  F", folios)

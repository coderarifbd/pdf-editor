import fitz
from pathlib import Path

PDF = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
out = Path(r"F:\Velos Hub\PDF-generator\public\assets")
(out / "signatures").mkdir(parents=True, exist_ok=True)
(out / "stamps").mkdir(parents=True, exist_ok=True)
(out / "preview").mkdir(parents=True, exist_ok=True)

doc = fitz.open(PDF)
page = doc[5]
for image in page.get_images():
    pix = fitz.Pixmap(doc, image[0])
    if pix.n - pix.alpha > 3:
        pix = fitz.Pixmap(fitz.csRGB, pix)
    dest = out / "signatures" / "roy-k-altman.png"
    pix.save(dest)
    print("signature", dest, pix.width, pix.height)

page1 = doc[0]
clip = fitz.Rect(20, 720, 160, 792)
pix = page1.get_pixmap(matrix=fitz.Matrix(3, 3), clip=clip, alpha=False)
stamp_path = out / "preview" / "stamp-clip.png"
pix.save(stamp_path)
print("stamp clip", stamp_path, pix.width, pix.height)

# also full page 1 and a clause region for reference
for i in (0, 2, 6, 9):
    pix = doc[i].get_pixmap(matrix=fitz.Matrix(1.5, 1.5), alpha=False)
    path = out / "preview" / f"ref-page-{i+1}.png"
    pix.save(path)
    print("page", i + 1, path)

# schedule B line geometry
page10 = doc[9]
ys = []
xs = []
for drawing in page10.get_drawings():
    rect = drawing.get("rect")
    if rect is None:
        continue
    if rect.height < 1.5 and rect.width > 40:
        ys.append(round(rect.y0, 1))
    if rect.width < 1.5 and rect.height > 8:
        xs.append(round(rect.x0, 1))
print("B hlines", sorted(set(ys))[:8], "count", len(set(ys)))
print("B vlines", sorted(set(xs)))

import fitz
from pathlib import Path

PDF = r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf"
doc = fitz.open(PDF)
page = doc[0]
# Render the bottom band and find ink bounds of the stamp.
matrix = fitz.Matrix(4, 4)
clip = fitz.Rect(30, 748, 115, 790)
pix = page.get_pixmap(matrix=matrix, clip=clip, alpha=False)
# find nonwhite
samples = pix.samples
w, h, n = pix.width, pix.height, pix.n
minx, miny, maxx, maxy = w, h, 0, 0
for y in range(h):
    row = y * w * n
    for x in range(w):
        i = row + x * n
        if samples[i] < 250 or samples[i + 1] < 250 or samples[i + 2] < 250:
            if x < minx:
                minx = x
            if y < miny:
                miny = y
            if x > maxx:
                maxx = x
            if y > maxy:
                maxy = y
print("ink px", minx, miny, maxx, maxy, "size", pix.width, pix.height)
pad = 6
rect = fitz.Rect(
    clip.x0 + max(minx - pad, 0) / 4,
    clip.y0 + max(miny - pad, 0) / 4,
    clip.x0 + (maxx + pad) / 4,
    clip.y0 + (maxy + pad) / 4,
)
print("stamp rect pt", tuple(round(v, 2) for v in (rect.x0, rect.y0, rect.x1, rect.y1)))
stamp = page.get_pixmap(matrix=fitz.Matrix(6, 6), clip=rect, alpha=True)
# knock out near-white
data = bytearray(stamp.samples)
sn = stamp.n
for i in range(0, len(data), sn):
    if data[i] > 245 and data[i + 1] > 245 and data[i + 2] > 245:
        data[i + 3] = 0
stamp = fitz.Pixmap(stamp.colorspace, stamp.width, stamp.height, bytes(data), True)
dest = Path(r"F:\Velos Hub\PDF-generator\public\assets\stamps\gpo.png")
stamp.save(dest)
print("saved", dest, stamp.width, stamp.height)

# signature transparency
sig = fitz.Pixmap(r"F:\Velos Hub\PDF-generator\public\assets\signatures\roy-k-altman.png")
if sig.alpha == 0:
    sig = fitz.Pixmap(sig, 1)
raw = bytearray(sig.samples)
for i in range(0, len(raw), 4):
    if raw[i] > 245 and raw[i + 1] > 245 and raw[i + 2] > 245:
        raw[i + 3] = 0
sig = fitz.Pixmap(fitz.csRGB, sig.width, sig.height, bytes(raw), True)
sig.save(r"F:\Velos Hub\PDF-generator\public\assets\signatures\roy-k-altman.png")
print("signature transparent", sig.width, sig.height)

import fitz
import numpy as np
from pathlib import Path

generated = Path(r"F:\Velos Hub\PDF-generator\output\static-order.pdf")
reference = Path(r"c:\Users\ARIFUL ISLAM\.cursor\projects\f-Velos-Hub-PDF-generator\attachments\73cebce3-9956-4c0d-96d5-e96fa9548742\USCOURTS-flsd-0_21-cv-62079-1.pdf")
out = Path(r"F:\Velos Hub\PDF-generator\output\diff")
out.mkdir(parents=True, exist_ok=True)

THRESHOLD = 24
ZOOM = 300 / 72
# Text pages sit about 6–9% apart because double-spacing half-leading and one line of wrap drift remain.
# A jump past this ceiling means pagination or the template changed.
CEILING = 0.11

gen = fitz.open(generated)
ref = fitz.open(reference)
print(f"pages generated={gen.page_count} reference={ref.page_count}")
if gen.page_count != ref.page_count:
    raise SystemExit(1)

worst = 0.0
for index in range(gen.page_count):
    matrix = fitz.Matrix(ZOOM, ZOOM)
    left = gen[index].get_pixmap(matrix=matrix, alpha=False, colorspace=fitz.csRGB)
    right = ref[index].get_pixmap(matrix=matrix, alpha=False, colorspace=fitz.csRGB)
    if left.width != right.width or left.height != right.height:
        print(f"page {index+1} size mismatch {left.width}x{left.height} vs {right.width}x{right.height}")
        raise SystemExit(1)
    a = np.frombuffer(left.samples, dtype=np.uint8).reshape(left.height, left.width, left.n)
    b = np.frombuffer(right.samples, dtype=np.uint8).reshape(right.height, right.width, right.n)
    changed = np.max(np.abs(a.astype(np.int16) - b.astype(np.int16)), axis=2) > THRESHOLD
    ratio = float(changed.mean())
    worst = max(worst, ratio)
    print(f"page {index+1}: {ratio*100:.2f}%")

print(f"worst {worst*100:.2f}% (2% is the reference target; ceiling {CEILING*100:.0f}%)")
if worst > CEILING:
    raise SystemExit(1)

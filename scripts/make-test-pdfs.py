"""Build the PDF fixtures used by the editor tests."""

import os
from pathlib import Path

import pymupdf as fitz
from reportlab.lib.enums import TA_CENTER, TA_JUSTIFY, TA_RIGHT
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.platypus import BaseDocTemplate, Frame, FrameBreak, PageTemplate, Paragraph

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "fixtures"
FONT = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts" / "timesbd.ttf"


def simple(path: Path) -> None:
    document = canvas.Canvas(str(path), pagesize=(612, 792))
    document.setFont("Helvetica", 12)
    document.drawString(72, 720, "The quick brown fox jumps over the lazy dog.")
    document.setFillColorRGB(0, 0, 1)
    document.drawString(72, 690, "example.com")
    document.linkURL("https://example.com", (72, 686, 150, 704), relative=0, thickness=0)
    document.save()


def mixed(path: Path) -> None:
    document = canvas.Canvas(str(path), pagesize=(612, 792))
    x = 72
    y = 700
    runs = [
        ("Mixed ", "Times-Roman", 12, (0, 0, 0)),
        ("bold", "Times-Bold", 12, (0, 0, 0)),
        (", ", "Times-Roman", 12, (0, 0, 0)),
        ("italic", "Times-Italic", 12, (0, 0, 0)),
        (", ", "Times-Roman", 12, (0, 0, 0)),
        ("bold italic", "Times-BoldItalic", 12, (0, 0, 0)),
        (", ", "Times-Roman", 12, (0, 0, 0)),
        ("red text", "Times-Roman", 12, (0.8, 0, 0)),
        (", ", "Times-Roman", 12, (0, 0, 0)),
        ("big blue", "Times-Roman", 16, (0, 0, 0.7)),
        (", ", "Times-Roman", 12, (0, 0, 0)),
        ("code", "Courier", 12, (0, 0, 0)),
        (", underlined and struck", "Times-Roman", 12, (0, 0, 0)),
    ]
    for text, font, size, color in runs:
        document.setFillColorRGB(*color)
        document.setFont(font, size)
        document.drawString(x, y, text)
        x += document.stringWidth(text, font, size)
    document.setStrokeColorRGB(0, 0, 0)
    document.setLineWidth(0.6)
    start = 72 + document.stringWidth("Mixed bold, italic, bold italic, red text, big blue, code, ", "Times-Roman", 12)
    # The underline sits under "underlined".
    underlined = document.stringWidth("underlined", "Times-Roman", 12)
    prefix = document.stringWidth("Mixed bold, italic, bold italic, red text, big blue, code, ", "Times-Roman", 12)
    document.line(72 + prefix, y - 2, 72 + prefix + underlined, y - 2)
    struck = document.stringWidth("struck", "Times-Roman", 12)
    gap = document.stringWidth("underlined and ", "Times-Roman", 12)
    document.setStrokeColorRGB(0.86, 0.2, 0.14)
    document.line(72 + prefix + gap, y + 3, 72 + prefix + gap + struck, y + 3)
    document.setFillColorRGB(0, 0, 0)
    document.setFont("Times-Roman", 12)
    document.drawString(72, 660, "Superscript x")
    document.setFont("Times-Roman", 8)
    document.drawString(72 + document.stringWidth("Superscript x", "Times-Roman", 12), 666, "2")
    document.setFont("Times-Roman", 12)
    base = 72 + document.stringWidth("Superscript x2 and subscript H", "Times-Roman", 12)
    document.drawString(72 + document.stringWidth("Superscript x2 ", "Times-Roman", 12), 660, "and subscript H")
    document.setFont("Times-Roman", 8)
    document.drawString(base, 656, "2")
    document.setFont("Times-Roman", 12)
    document.drawString(base + document.stringWidth("2", "Times-Roman", 8), 660, "O plus a link ")
    link_x = base + document.stringWidth("2O plus a link ", "Times-Roman", 8 if False else 12)
    # Recompute the link origin from the pieces actually drawn.
    link_x = 72
    for piece, font, size in (
        ("Superscript x", "Times-Roman", 12),
        ("2", "Times-Roman", 8),
        (" and subscript H", "Times-Roman", 12),
        ("2", "Times-Roman", 8),
        ("O plus a link ", "Times-Roman", 12),
    ):
        link_x += document.stringWidth(piece, font, size)
    document.setFillColorRGB(0, 0, 1)
    document.drawString(link_x, 660, "example.com.")
    document.linkURL("https://example.com", (link_x, 656, link_x + 70, 672), relative=0, thickness=0)
    document.save()


def aligned(path: Path) -> None:
    styles = {
        "justify": ParagraphStyle("j", fontName="Times-Roman", fontSize=11, leading=14, alignment=TA_JUSTIFY),
        "center": ParagraphStyle("c", fontName="Times-Roman", fontSize=11, leading=14, alignment=TA_CENTER),
        "right": ParagraphStyle("r", fontName="Times-Roman", fontSize=11, leading=14, alignment=TA_RIGHT),
    }
    body = (
        "The quick brown fox jumps over the lazy dog while the river keeps its even pace "
        "through the valley and the old bridge. A second sentence fills the measure so the "
        "last line of the paragraph can stay short."
    )
    doc = BaseDocTemplate(str(path), pagesize=(612, 792))
    frame = Frame(72, 360, 468, 360, showBoundary=0)
    doc.addPageTemplates([PageTemplate(id="page", frames=[frame])])
    story = [
        Paragraph(body, styles["justify"]),
        Paragraph("Centered heading sits in the middle of the measure.", styles["center"]),
        Paragraph("This line is pushed to the right edge.", styles["right"]),
    ]
    doc.build(story)


def columns(path: Path) -> None:
    style = ParagraphStyle("col", fontName="Times-Roman", fontSize=11, leading=14, alignment=TA_JUSTIFY)
    left = (
        "The quick brown fox jumps over the lazy dog in the left column. "
        "Words in this column have to wrap before they reach the gutter."
    )
    right = (
        "The right column starts with its own sentence and must not be covered "
        "when the left column grows a very long replacement."
    )
    doc = BaseDocTemplate(str(path), pagesize=(612, 792))
    frames = [Frame(54, 360, 240, 360, showBoundary=0), Frame(318, 360, 240, 360, showBoundary=0)]
    doc.addPageTemplates([PageTemplate(id="page", frames=frames)])
    doc.build([Paragraph(left, style), FrameBreak(), Paragraph(right, style)])


def rotate90(path: Path) -> None:
    document = fitz.open()
    page = document.new_page(width=612, height=792)
    page.insert_text(fitz.Point(72, 120), "Sideways quick word", fontsize=14, fontname="helv")
    page.set_rotation(90)
    document.save(path)


def rotate30(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    origin = fitz.Point(120, 400)
    writer = fitz.TextWriter(page.rect)
    writer.append(origin, "Tilted quick word", font=fitz.Font("helv"), fontsize=16)
    writer.write_text(page, morph=(origin, fitz.Matrix(30)))
    document.save(path)


def subset(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    page.insert_font(fontname="F0", fontfile=str(FONT))
    page.insert_text(fitz.Point(72, 700), "Acme ships the order", fontname="F0", fontsize=14, color=(0.8, 0, 0))
    document.subset_fonts()
    document.save(path)


def encrypted(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    page.insert_text(fitz.Point(72, 720), "Secret quick word", fontname="helv", fontsize=12)
    document.save(path, encryption=fitz.PDF_ENCRYPT_AES_256, user_pw="1234", owner_pw="1234")


def truncated(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    page.insert_text(fitz.Point(72, 720), "Repairable quick word", fontname="helv", fontsize=12)
    raw = document.tobytes()
    path.write_bytes(raw[:-80])


def not_pdf(path: Path) -> None:
    path.write_bytes(b"This is a plain text file that was renamed to look like a PDF.\n")


def scanned(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    pixmap = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 400, 120), 1)
    pixmap.clear_with(255)
    page.insert_image(fitz.Rect(72, 600, 472, 720), pixmap=pixmap)
    document.save(path)


def form(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    page.insert_text(fitz.Point(72, 720), "Name field follows", fontname="helv", fontsize=12)
    widget = fitz.Widget()
    widget.field_name = "name"
    widget.field_type = fitz.PDF_WIDGET_TYPE_TEXT
    widget.rect = fitz.Rect(72, 640, 280, 664)
    widget.field_value = "Ada"
    page.add_widget(widget)
    document.save(path)


def signature(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    page.insert_text(fitz.Point(300, 500), "By: /s/ Caroline Y. Barbee", fontname="helv", fontsize=12)
    page.draw_line(fitz.Point(300, 502.5), fitz.Point(540, 502.5), width=0.7)
    page.insert_text(fitz.Point(300, 518), "DENNIS L. WILSON", fontname="hebo", fontsize=11)
    document.save(path)


def doublespace(path: Path) -> None:
    document = fitz.open()
    page = document.new_page()
    rows = [
        (140, "56. Defendant also expressly targeted a California entity caused Meta to"),
        (104, "expend significant time and resources today and tomorrow"),
        (104, "goodwill among the users remained in California"),
    ]
    y = 220
    for x, text in rows:
        page.insert_text(fitz.Point(x, y), text, fontname="times-roman", fontsize=12)
        y += 24
    document.save(path)


def many(path: Path, count: int) -> None:
    document = fitz.open()
    for index in range(count):
        page = document.new_page()
        page.insert_text(fitz.Point(72, 720), f"Page {index + 1} quick alpha word beta", fontname="helv", fontsize=12)
    document.save(path, deflate=True)


def main() -> None:
    OUT.mkdir(exist_ok=True)
    simple(OUT / "01-simple.pdf")
    mixed(OUT / "02-mixed.pdf")
    aligned(OUT / "03-aligned.pdf")
    columns(OUT / "04-columns.pdf")
    rotate90(OUT / "05-rotate90.pdf")
    rotate30(OUT / "06-rotate30.pdf")
    subset(OUT / "07-subset.pdf")
    encrypted(OUT / "08-encrypted.pdf")
    truncated(OUT / "09-truncated.pdf")
    not_pdf(OUT / "10-not-a-pdf.pdf")
    scanned(OUT / "11-scanned.pdf")
    form(OUT / "12-form.pdf")
    signature(OUT / "15-signature.pdf")
    doublespace(OUT / "16-doublespace.pdf")
    many(OUT / "13-pages-100.pdf", 100)
    many(OUT / "14-pages-300.pdf", 300)
    print(f"wrote {len(list(OUT.glob('*.pdf')))} fixtures to {OUT}")


if __name__ == "__main__":
    main()

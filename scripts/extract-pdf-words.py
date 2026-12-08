"""Extract clickable words from a PDF, with the font each word was drawn in."""

import base64
import json
import math
import os
import sys
import warnings
from struct import unpack

import pymupdf as fitz

warnings.filterwarnings("ignore")


def decode_name(platform, raw):
    if not raw:
        return ""
    if platform == 3 or (len(raw) > 2 and raw[1] == 0):
        return raw.decode("utf-16-be", "ignore").replace("\x00", "").strip()
    return raw.decode("latin1", "ignore").replace("\x00", "").strip()


def font_face(buf):
    if not buf or buf[:4] not in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
        return None
    count = unpack(">H", buf[4:6])[0]
    name_off = None
    for index in range(count):
        offset = 12 + index * 16
        if buf[offset : offset + 4] == b"name":
            name_off = unpack(">I", buf[offset + 8 : offset + 12])[0]
            break
    if name_off is None:
        return None
    records = unpack(">H", buf[name_off + 2 : name_off + 4])[0]
    storage = unpack(">H", buf[name_off + 4 : name_off + 6])[0]
    found = {}
    for index in range(records):
        start = name_off + 6 + index * 12
        platform, _enc, _lang, name_id, length, rel = unpack(">HHHHHH", buf[start : start + 12])
        if name_id not in (1, 2, 16, 17):
            continue
        raw = buf[name_off + storage + rel : name_off + storage + rel + length]
        text = decode_name(platform, raw)
        if text and name_id not in found:
            found[name_id] = text
    family = found.get(16) or found.get(1) or ""
    style = found.get(17) or found.get(2) or ""
    if not family:
        return None
    return normalize_face(family, style)


def normalize_face(family_raw, style_raw=""):
    """PDF subsets rename italic Garamond to 'Garamond-Italic' and label it Regular."""
    cleaned = family_raw.split("+")[-1].strip()
    blob = f"{cleaned} {style_raw}".lower()
    italic = "italic" in blob or "oblique" in blob
    bold = any(token in blob for token in ("bold", "black", "semibold", "demi"))
    family = cleaned
    for suffix in (
        "-BoldItalic", "-BoldOblique", "PS-BoldItalicMT", "-Italic", "-Oblique",
        "PS-ItalicMT", "-Bold", "PS-BoldMT", "-Regular", "-Roman", "PSMT",
    ):
        if family.lower().endswith(suffix.lower()):
            family = family[: -len(suffix)]
            break
    compact = family.lower().replace(" ", "").replace("-", "")
    known = {
        "garamond": "Garamond",
        "timesnewroman": "Times New Roman",
        "liberationsans": "Liberation Sans",
        "arial": "Arial",
        "calibri": "Calibri",
    }
    return {
        "fontFamily": known.get(compact, family.replace("-", " ").strip() or "Times New Roman"),
        "fontWeight": 700 if bold else 400,
        "fontStyle": "italic" if italic else "normal",
    }


def fallback_face(name):
    return normalize_face(name)


def faces_for(doc, page):
    faces = {}
    xrefs = {}
    for font in page.get_fonts():
        xref = font[0]
        resource_name = font[3]
        info = doc.extract_font(xref)
        face = font_face(info[3]) if info and info[3] else None
        if face is None:
            face = fallback_face(resource_name)
        for key in {resource_name, resource_name.split("+")[-1]}:
            faces[key] = face
            xrefs[key] = xref
    return faces, xrefs


def color_of(value):
    """Span colors are packed RGB ints. Drawn rules are 0–1 gray, RGB, or CMYK tuples."""
    if isinstance(value, (list, tuple)):
        channels = list(value)
        if len(channels) == 4:
            cyan, magenta, yellow, black = channels
            channels = [
                (1 - cyan) * (1 - black),
                (1 - magenta) * (1 - black),
                (1 - yellow) * (1 - black),
            ]
        elif len(channels) == 1:
            channels = [channels[0], channels[0], channels[0]]
        red, green, blue = (max(0, min(255, int(round(channel * 255)))) for channel in channels[:3])
        return f"#{red:02x}{green:02x}{blue:02x}"
    rgb = int(value or 0)
    return f"#{rgb:06x}"


def words_on(page, faces):
    words = []
    data = page.get_text("rawdict")
    block_index = 0
    for block in data["blocks"]:
        if block.get("type") != 0:
            continue
        bounds = block["bbox"]
        line_index = 0
        for line in block["lines"]:
            direction = line.get("dir") or (1, 0)
            angle = round(math.degrees(math.atan2(direction[1], direction[0])), 2)
            line_words = []
            space_before = False
            for span in line["spans"]:
                resource = span.get("font") or ""
                face = dict(faces.get(resource) or fallback_face(resource))
                flags = span.get("flags") or 0
                if flags & 2:
                    face["fontStyle"] = "italic"
                if flags & 16:
                    face["fontWeight"] = 700
                chars = []
                for char in span.get("chars") or []:
                    glyph = char.get("c") or ""
                    if glyph.isspace():
                        push_word(line_words, chars, span, face, block_index, line_index, space_before, bounds, angle, resource)
                        chars = []
                        space_before = True
                        continue
                    chars.append(char)
                if push_word(line_words, chars, span, face, block_index, line_index, space_before, bounds, angle, resource):
                    space_before = False
            assign_rise(line_words)
            words.extend(line_words)
            line_index += 1
        block_index += 1
    return words


def assign_rise(line_words):
    if not line_words:
        return
    anchor = max(line_words, key=lambda word: word["fontSize"])
    base = anchor["y"] + anchor["baseline"]
    for word in line_words:
        word["rise"] = round((word["y"] + word["baseline"]) - base, 2)


def push_word(words, chars, span, face, block_index, line_index, space_before, bounds, angle, resource):
    if not chars:
        return False
    text = "".join(char.get("c") or "" for char in chars)
    if not text.strip():
        return False
    x0 = min(char["bbox"][0] for char in chars)
    y0 = min(char["bbox"][1] for char in chars)
    x1 = max(char["bbox"][2] for char in chars)
    y1 = max(char["bbox"][3] for char in chars)
    origins = [char.get("origin") for char in chars if char.get("origin")]
    baseline = (sum(origin[1] for origin in origins) / len(origins) - y0) if origins else span["size"] * 0.8
    words.append({
        "text": text,
        "x": round(x0, 2),
        "y": round(y0, 2),
        "width": round(x1 - x0, 2),
        "height": round(max(y1 - y0, span["size"] * 0.8), 2),
        "baseline": round(baseline, 2),
        "fontSize": round(span["size"], 2),
        "fontFamily": face["fontFamily"],
        "fontWeight": face["fontWeight"],
        "fontStyle": face["fontStyle"],
        "color": color_of(span.get("color")),
        "block": block_index,
        "line": line_index,
        "underline": False,
        "underlineOffset": 0,
        "underlineSize": 0,
        "strike": False,
        "strikeOffset": 0,
        "strikeSize": 0,
        "underlineColor": "",
        "strikeColor": "",
        "spaceBefore": bool(space_before),
        "rise": 0,
        "angle": angle,
        "fontResource": resource,
        "limitLeft": round(bounds[0], 2),
        "limitRight": round(bounds[2], 2),
        "blockBottom": round(bounds[3], 2),
    })
    return True


def mark_rules(page, words):
    """Rules are drawn on top of text. A line through the middle is a strikethrough; a line at the bottom is an underline."""
    strokes = []
    for drawing in page.get_drawings():
        rect = drawing.get("rect")
        if rect is None or rect.width < 8 or rect.height > 1.6:
            continue
        stroke_width = float(drawing.get("width") or 0)
        if rect.height >= 0.35:
            thickness = rect.height
        elif stroke_width >= 0.2:
            thickness = stroke_width
        else:
            thickness = 0.7
        paint = drawing.get("color") if drawing.get("color") else drawing.get("fill")
        strokes.append((rect, thickness, color_of(paint) if paint else "#000000"))
    for stroke, thickness, color in strokes:
        covered = []
        for word in words:
            overlap = min(stroke.x1, word["x"] + word["width"]) - max(stroke.x0, word["x"])
            if overlap < min(4, max(word["width"] * 0.45, 0.5)):
                continue
            top = word["y"]
            height = max(word["height"], 1)
            mid = (stroke.y0 + stroke.y1) / 2
            ratio = (mid - top) / height
            if 0.32 <= ratio <= 0.66 or 0.74 <= ratio <= 1.2 or top + height - 1 <= mid <= top + height + 2:
                covered.append((word, ratio, mid))
        if not covered:
            continue
        left = min(item[0]["x"] for item in covered)
        right = max(item[0]["x"] + item[0]["width"] for item in covered)
        left_overhang = left - stroke.x0
        right_overhang = stroke.x1 - right
        underline_only = all(ratio > 0.70 for _, ratio, _ in covered)
        # A signature line starts at the text and runs on past it. A table rule starts in the cell padding.
        signature_tail = underline_only and left_overhang <= 2 and right_overhang > 8
        if left_overhang > 6 or (right_overhang > 8 and not signature_tail):
            continue
        for word, ratio, mid in covered:
            kind = "strike" if ratio <= 0.70 else "underline"
            word[kind] = True
            word[kind + "Offset"] = round(mid - word["y"], 2)
            word[kind + "Size"] = round(thickness, 2)
            word[kind + "Color"] = color
            if kind == "underline":
                word["underlineLeft"] = round(stroke.x0, 2)
                word["underlineRight"] = round(stroke.x1, 2)


def mark_columns(page, words):
    """A vertical rule ends a column, so a longer word wraps inside that column."""
    rules = []
    for drawing in page.get_drawings():
        rect = drawing.get("rect")
        if rect is not None and rect.height > 40 and 0.2 < rect.width < 3:
            rules.append(rect)
    for word in words:
        mid = word["y"] + word["height"] / 2
        right = word["x"] + word["width"]
        limit = word.get("limitRight") or (page.mediabox.width - 36)
        for rect in rules:
            edge = (rect.x0 + rect.x1) / 2
            if rect.y0 - 4 <= mid <= rect.y1 + 4 and edge > right + 1:
                limit = min(limit, edge - 3)
        word["limitRight"] = round(limit, 2)


def emit_error(code, message):
    json.dump({"error": code, "message": message}, sys.stdout)
    sys.exit(2)


def classify_open_error(exc):
    text = str(exc).lower()
    if "password" in text or "encrypt" in text:
        emit_error("encrypted", "This PDF needs a password.")
    if "not a pdf" in text or "failed to open" in text or "cannot open" in text:
        emit_error("not_pdf", "That file is not a PDF.")
    emit_error("damaged", "That PDF is damaged and could not be repaired.")


def collect_fonts(document, xrefs_used, faces_by_xref):
    fonts = []
    seen = set()
    for xref, face in faces_by_xref.items():
        if xref in seen or xref not in xrefs_used:
            continue
        seen.add(xref)
        try:
            info = document.extract_font(xref)
        except Exception:
            continue
        buf = info[3] if info else None
        if not buf or len(buf) > 1_500_000 or buf[:4] not in (b"\x00\x01\x00\x00", b"OTTO", b"true"):
            continue
        fonts.append({
            "fontFamily": face["fontFamily"],
            "fontWeight": face["fontWeight"],
            "fontStyle": face["fontStyle"],
            "data": base64.b64encode(buf).decode("ascii"),
        })
    return fonts


def main():
    password = os.environ.get("PDF_PASSWORD") or ""
    try:
        document = fitz.open(sys.argv[1])
    except Exception as exc:
        classify_open_error(exc)
        return
    unlocked = False
    if document.needs_pass:
        if not password or not document.authenticate(password):
            emit_error(
                "encrypted",
                "This PDF needs a password." if not password else "That password did not open the PDF.",
            )
        unlocked = True
    repaired = bool(document.is_repaired)
    # pdf.js cannot open the original bytes when they are encrypted or still truncated.
    readable = base64.b64encode(document.tobytes()).decode("ascii") if repaired or unlocked else None
    pages = []
    xrefs_used = set()
    faces_by_xref = {}
    for page in document:
        faces, xrefs = faces_for(document, page)
        for name, xref in xrefs.items():
            if name in faces:
                faces_by_xref[xref] = faces[name]
        words = words_on(page, faces)
        for word in words:
            resource = word.get("fontResource") or ""
            xref = xrefs.get(resource) or xrefs.get(resource.split("+")[-1])
            if xref:
                xrefs_used.add(xref)
                word["fontXref"] = xref
        mark_rules(page, words)
        mark_columns(page, words)
        matrix = page.rotation_matrix
        pages.append({
            "width": page.rect.width,
            "height": page.rect.height,
            "rotation": page.rotation,
            "matrix": [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
            "words": words,
        })
    if not any(page["words"] for page in pages):
        emit_error("no_text", "This PDF has no editable text (scanned image). OCR is needed.")
    payload = {"pages": pages, "fonts": collect_fonts(document, xrefs_used, faces_by_xref)}
    if repaired:
        payload["repaired"] = True
    if readable:
        payload["pdfBase64"] = readable
    json.dump(payload, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:
        print(exc, file=sys.stderr)
        emit_error("unknown", "Could not read that PDF.")

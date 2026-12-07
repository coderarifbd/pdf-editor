"""Extract clickable words from a PDF, with the font each word was drawn in."""

import json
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
    for font in page.get_fonts():
        xref = font[0]
        resource_name = font[3]
        info = doc.extract_font(xref)
        face = font_face(info[3]) if info and info[3] else None
        if face is None:
            face = fallback_face(resource_name)
        for key in {resource_name, resource_name.split("+")[-1]}:
            faces[key] = face
    return faces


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
        line_index = 0
        for line in block["lines"]:
            for span in line["spans"]:
                face = dict(faces.get(span.get("font")) or fallback_face(span.get("font") or ""))
                flags = span.get("flags") or 0
                if flags & 2:
                    face["fontStyle"] = "italic"
                if flags & 16:
                    face["fontWeight"] = 700
                chars = []
                for char in span.get("chars") or []:
                    glyph = char.get("c") or ""
                    if glyph.isspace():
                        push_word(words, chars, span, face, block_index, line_index)
                        chars = []
                        continue
                    chars.append(char)
                push_word(words, chars, span, face, block_index, line_index)
            line_index += 1
        block_index += 1
    return words


def push_word(words, chars, span, face, block_index, line_index):
    if not chars:
        return
    text = "".join(char.get("c") or "" for char in chars)
    if not text.strip():
        return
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
    })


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
    page_right = page.rect.width - 36
    for word in words:
        mid = word["y"] + word["height"] / 2
        right = word["x"] + word["width"]
        limit = page_right
        for rect in rules:
            edge = (rect.x0 + rect.x1) / 2
            if rect.y0 - 4 <= mid <= rect.y1 + 4 and edge > right + 1:
                limit = min(limit, edge - 3)
        word["limitRight"] = round(limit, 2)


def main():
    document = fitz.open(sys.argv[1])
    pages = []
    for page in document:
        faces = faces_for(document, page)
        words = words_on(page, faces)
        mark_rules(page, words)
        mark_columns(page, words)
        pages.append({
            "width": page.rect.width,
            "height": page.rect.height,
            "words": words,
        })
    json.dump({"pages": pages}, sys.stdout, ensure_ascii=False)


if __name__ == "__main__":
    main()

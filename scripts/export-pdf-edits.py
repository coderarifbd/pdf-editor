"""Rewrite edited words inside the original PDF. Everything else stays as it was."""

import json
import os
import sys
import warnings

import pymupdf as fitz

warnings.filterwarnings("ignore")

BASE14 = {
    ("serif", False, False): "times",
    ("serif", True, False): "tibo",
    ("serif", False, True): "tiit",
    ("serif", True, True): "tibi",
    ("sans", False, False): "helv",
    ("sans", True, False): "hebo",
    ("sans", False, True): "heit",
    ("sans", True, True): "hebi",
    ("mono", False, False): "cour",
    ("mono", True, False): "cobo",
    ("mono", False, True): "coit",
    ("mono", True, True): "cobi",
}


def family_kind(name):
    lowered = (name or "").lower()
    if any(token in lowered for token in ("cour", "mono", "consol", "code", "typewriter")):
        return "mono"
    if any(token in lowered for token in ("arial", "helv", "sans", "calibri", "gothic", "verdana")):
        return "sans"
    return "serif"


def hex_to_rgb(value):
    raw = (value or "#000000").lstrip("#")
    if len(raw) != 6:
        return (0, 0, 0)
    return tuple(int(raw[index : index + 2], 16) / 255 for index in (0, 2, 4))


def covers(font, text):
    return all(char.isspace() or font.has_glyph(ord(char)) for char in text)


def windows_font(*names):
    root = os.path.join(os.environ.get("WINDIR", r"C:\Windows"), "Fonts")
    for name in names:
        path = os.path.join(root, name)
        if os.path.isfile(path):
            return path
    return None


def unicode_font(text):
    if any(ord(char) > 0xFFFF for char in text):
        found = windows_font("seguiemj.ttf", "segoeui.ttf")
        if found:
            return found
    if any("\u0980" <= char <= "\u09ff" for char in text):
        found = windows_font("Nirmala.ttc", "Nirmala.ttf", "NirmalaUI.ttf")
        if found:
            return found
    return windows_font("segoeui.ttf", "arial.ttf", "times.ttf")


def resolve_font(doc, page, item, cache, warnings):
    text = item.get("text") or ""
    resource = item.get("fontResource") or ""
    embedded_failed = False
    for font in page.get_fonts():
        name = font[3] or ""
        if resource and resource not in {name, name.split("+")[-1]} and name not in resource:
            continue
        xref = font[0]
        try:
            info = doc.extract_font(xref)
            buf = info[3] if info else None
            if not buf:
                continue
            probe = fitz.Font(fontbuffer=buf)
        except Exception:
            continue
        if covers(probe, text):
            alias = cache.get(("embed", xref))
            if not alias:
                alias = f"E{xref}"
                page.insert_font(fontname=alias, fontbuffer=buf)
                cache[("embed", xref)] = alias
            return alias, probe
        embedded_failed = True
    kind = family_kind(item.get("fontFamily"))
    base = BASE14[(kind, item.get("fontWeight", 400) >= 700, item.get("fontStyle") == "italic")]
    base_font = fitz.Font(base)
    if base14_ok(text) and covers(base_font, text):
        if embedded_failed:
            warnings.append(f"Used {base} for “{text}” because {item.get('fontFamily') or resource} is missing a character.")
        return base, base_font
    path = unicode_font(text)
    if path:
        alias = cache.get(("file", path))
        try:
            file_font = fitz.Font(fontfile=path)
        except Exception:
            file_font = None
        if file_font is None:
            warnings.append(f"Could not find every character in “{text}”.")
            return base, base_font
        if not alias:
            alias = f"U{len(cache)}"
            page.insert_font(fontname=alias, fontfile=path)
            cache[("file", path)] = alias
        if not covers(file_font, text):
            warnings.append(f"Could not find every character in “{text}”.")
        else:
            warnings.append(f"Used a fallback font for “{text}” because {item.get('fontFamily') or 'the original font'} does not contain every character.")
        return alias, file_font
    warnings.append(f"Could not find every character in “{text}”.")
    return base, base_font


def base14_ok(text):
    return all(char.isspace() or ord(char) <= 255 for char in text)


def draw_rules(page, item, color, text_width):
    if item.get("underline"):
        offset = item.get("underlineOffset") or item["fontSize"]
        rule = hex_to_rgb(item.get("underlineColor") or item.get("color"))
        y = item["y"] + offset
        page.draw_line(
            fitz.Point(item["x"], y),
            fitz.Point(item["x"] + text_width, y),
            color=rule,
            width=item.get("underlineSize") or 0.6,
        )
    if item.get("strike"):
        offset = item.get("strikeOffset") or item["fontSize"] * 0.55
        rule = hex_to_rgb(item.get("strikeColor") or item.get("color"))
        y = item["y"] + offset
        page.draw_line(
            fitz.Point(item["x"], y),
            fitz.Point(item["x"] + text_width, y),
            color=rule,
            width=item.get("strikeSize") or 0.7,
        )


def text_width(font, text, size):
    try:
        return font.text_length(text, fontsize=size)
    except Exception:
        return size * max(len(text), 1) * 0.5


def main():
    pdf_path, edits_path, out_path = sys.argv[1:4]
    edits = json.loads(open(edits_path, encoding="utf-8").read())
    password = os.environ.get("PDF_PASSWORD") or ""
    document = fitz.open(pdf_path)
    if document.needs_pass:
        document.authenticate(password)
    warnings = []
    grouped = {}
    for edit in edits:
        grouped.setdefault(int(edit["page"]), []).append(edit)
    for index, items in grouped.items():
        if index < 0 or index >= document.page_count:
            continue
        page = document[index]
        cache = {}
        for item in items:
            source = item["source"]
            size = float(item.get("fontSize") or 12)
            baseline = float(item.get("baseline") or size * 0.8)
            base_y = source["y"] + baseline
            # Use a tight strip across the word's core height so tightly spaced
            # neighbor lines (whose font boxes overlap) are never redacted.
            top = max(source["y"] + 0.5, base_y - size * 0.45)
            bottom = min(source["y"] + source["height"] - 0.5, base_y - size * 0.1)
            if bottom <= top:
                top = source["y"] + source["height"] * 0.35
                bottom = source["y"] + source["height"] * 0.65
            rect = fitz.Rect(
                source["x"] + 0.2,
                top,
                max(source["x"] + source["width"] - 0.2, source["x"] + 0.5),
                bottom,
            )
            page.add_redact_annot(rect, fill=False)
        # Remove only line art that touches the word's band: the original strike or
        # underline of an edited word goes, and the new one is drawn from the new width.
        page.apply_redactions(images=fitz.PDF_REDACT_IMAGE_NONE, graphics=fitz.PDF_REDACT_LINE_ART_REMOVE_IF_TOUCHED)
        for item in items:
            text = item.get("text") or ""
            if not text:
                continue
            fontname, font = resolve_font(document, page, item, cache, warnings)
            color = hex_to_rgb(item.get("color"))
            size = float(item["fontSize"])
            origin = fitz.Point(item["x"], item["y"] + float(item.get("baseline") or size * 0.8))
            angle = float(item.get("angle") or 0)
            if abs(angle) > 1:
                writer = fitz.TextWriter(page.rect)
                writer.append(origin, text, font=font, fontsize=size)
                writer.write_text(page, color=color, morph=(origin, fitz.Matrix(angle)))
            else:
                page.insert_text(origin, text, fontname=fontname, fontsize=size, color=color)
            draw_rules(page, item, color, text_width(font, text, size))
    document.save(out_path, garbage=0, deflate=True)
    json.dump({"warnings": warnings}, sys.stdout)


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        json.dump({"error": "unknown", "message": "The edited PDF could not be built."}, sys.stdout)
        print(exc, file=sys.stderr)
        sys.exit(2)

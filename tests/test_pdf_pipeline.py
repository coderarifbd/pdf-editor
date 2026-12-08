import json
import os
import subprocess
import sys
import time
from pathlib import Path

import pymupdf as fitz

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "fixtures"
EXTRACT = ROOT / "scripts" / "extract-pdf-words.py"
EXPORT = ROOT / "scripts" / "export-pdf-edits.py"
PYTHON = sys.executable


def run_extract(name, password=""):
    env = {**os.environ, "PDF_PASSWORD": password}
    result = subprocess.run([PYTHON, str(EXTRACT), str(FIX / name)], capture_output=True, env=env)
    stdout = result.stdout.decode("utf-8", "replace")
    stderr = result.stderr.decode("utf-8", "replace")
    assert "Traceback" not in stdout
    assert "Traceback" not in stderr
    assert "extract-pdf-words.py" not in stdout
    assert "pymupdf" not in stdout.lower()
    payload = json.loads(stdout)
    return result.returncode, payload, stderr


def export(source, edits):
    edits_path = FIX / "_edits.json"
    out_path = FIX / "_exported.pdf"
    edits_path.write_text(json.dumps(edits), encoding="utf-8")
    result = subprocess.run([PYTHON, str(EXPORT), str(source), str(edits_path), str(out_path)], capture_output=True)
    stdout = result.stdout.decode("utf-8", "replace")
    assert "Traceback" not in stdout
    payload = json.loads(stdout)
    assert result.returncode == 0, result.stderr.decode("utf-8", "replace")
    return out_path, payload


def edit_from(word, text, page=0):
    return {
        "page": page,
        "source": {"x": word["x"], "y": word["y"], "width": word["width"], "height": word["height"]},
        "x": word["x"],
        "y": word["y"],
        "text": text,
        "fontSize": word["fontSize"],
        "fontFamily": word["fontFamily"],
        "fontWeight": word["fontWeight"],
        "fontStyle": word["fontStyle"],
        "color": word["color"],
        "baseline": word["baseline"],
        "fontResource": word.get("fontResource") or "",
        "angle": word.get("angle") or 0,
        "underline": word.get("underline") or False,
        "underlineOffset": word.get("underlineOffset") or 0,
        "underlineSize": word.get("underlineSize") or 0,
        "underlineColor": word.get("underlineColor") or "",
        "strike": word.get("strike") or False,
        "strikeOffset": word.get("strikeOffset") or 0,
        "strikeSize": word.get("strikeSize") or 0,
        "strikeColor": word.get("strikeColor") or "",
    }


def test_structured_errors_hide_traces():
    code, payload, _ = run_extract("10-not-a-pdf.pdf")
    assert code == 2
    assert payload == {"error": "not_pdf", "message": "That file is not a PDF."}

    code, payload, _ = run_extract("08-encrypted.pdf")
    assert payload["error"] == "encrypted"
    assert payload["message"] == "This PDF needs a password."

    code, payload, _ = run_extract("08-encrypted.pdf", "nope")
    assert payload["message"] == "That password did not open the PDF."

    code, payload, _ = run_extract("08-encrypted.pdf", "1234")
    assert code == 0
    assert any(word["text"] == "Secret" for word in payload["pages"][0]["words"])

    code, payload, _ = run_extract("11-scanned.pdf")
    assert payload == {"error": "no_text", "message": "This PDF has no editable text (scanned image). OCR is needed."}


def test_truncated_pdf_is_repaired():
    code, payload, _ = run_extract("09-truncated.pdf")
    assert code == 0
    assert payload.get("repaired") is True
    assert payload.get("pdfBase64")
    assert any(word["text"] == "Repairable" for word in payload["pages"][0]["words"])


def test_simple_export_keeps_text_font_and_link():
    code, payload, _ = run_extract("01-simple.pdf")
    assert code == 0
    word = next(item for item in payload["pages"][0]["words"] if item["text"] == "quick")
    source = FIX / "01-simple.pdf"
    out, warnings = export(source, [edit_from(word, "quickly")])
    assert warnings["warnings"] == []
    document = fitz.open(out)
    text = document[0].get_text("text")
    assert "quickly" in text
    assert "quick" not in text.replace("quickly", "")
    assert document[0].get_fonts()
    links = document[0].get_links()
    assert any(link.get("uri") == "https://example.com" for link in links)
    assert out.stat().st_size < source.stat().st_size * 2
    placed = [
        span
        for block in document[0].get_text("dict")["blocks"]
        if block.get("type") == 0
        for line in block["lines"]
        for span in line["spans"]
        if "quickly" in span["text"]
    ]
    assert placed
    assert abs(placed[0]["bbox"][0] - word["x"]) < 2
    assert abs(placed[0]["bbox"][1] - word["y"]) < 2
    document.close()


def test_unicode_and_subset_fallback_are_extractable():
    code, payload, _ = run_extract("07-subset.pdf")
    word = next(item for item in payload["pages"][0]["words"] if item["text"] == "Acme")
    out, warnings = export(FIX / "07-subset.pdf", [edit_from(word, "Zyxwq")])
    document = fitz.open(out)
    assert "Zyxwq" in document[0].get_text("text")
    assert document[0].get_fonts()
    assert warnings["warnings"]
    document.close()

    code, payload, _ = run_extract("01-simple.pdf")
    word = next(item for item in payload["pages"][0]["words"] if item["text"] == "fox")
    out, warnings = export(FIX / "01-simple.pdf", [edit_from(word, "বাংলা€")])
    document = fitz.open(out)
    assert "বাংলা" in document[0].get_text("text")
    assert "€" in document[0].get_text("text")
    assert warnings["warnings"]
    document.close()


def test_form_survives_export():
    code, payload, _ = run_extract("12-form.pdf")
    word = next(item for item in payload["pages"][0]["words"] if item["text"] == "Name")
    out, _ = export(FIX / "12-form.pdf", [edit_from(word, "Title")])
    document = fitz.open(out)
    widgets = list(document[0].widgets())
    assert any(widget.field_name == "name" and widget.field_value == "Ada" for widget in widgets)
    assert "Title" in document[0].get_text("text")
    document.close()


def test_hundred_page_export_is_fast():
    code, payload, _ = run_extract("13-pages-100.pdf")
    assert len(payload["pages"]) == 100
    word = next(item for item in payload["pages"][0]["words"] if item["text"] == "quick")
    started = time.perf_counter()
    out, _ = export(FIX / "13-pages-100.pdf", [edit_from(word, "quickly")])
    elapsed = time.perf_counter() - started
    document = fitz.open(out)
    assert document.page_count == 100
    assert "quickly" in document[0].get_text("text")
    assert "quick" in document[50].get_text("text")
    assert out.stat().st_size < (FIX / "13-pages-100.pdf").stat().st_size * 2
    document.close()
    assert elapsed < 3, elapsed


def test_columns_have_separate_bounds():
    _, payload, _ = run_extract("04-columns.pdf")
    words = payload["pages"][0]["words"]
    left = [word for word in words if word["x"] < 300]
    right = [word for word in words if word["x"] >= 300]
    assert left and right
    assert max(word["limitRight"] for word in left) < 300
    assert min(word["x"] for word in right) > 300


def test_rotated_page_keeps_unrotated_words_and_matrix():
    _, payload, _ = run_extract("05-rotate90.pdf")
    page = payload["pages"][0]
    assert page["rotation"] == 90
    assert page["width"] == 792
    assert page["matrix"][1] == 1
    assert any(word["text"] == "quick" for word in page["words"])

    _, tilted, _ = run_extract("06-rotate30.pdf")
    angles = {word["angle"] for word in tilted["pages"][0]["words"]}
    assert any(abs(angle - 30) < 1 or abs(angle + 30) < 1 for angle in angles)

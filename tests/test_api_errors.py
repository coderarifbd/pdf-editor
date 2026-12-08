"""The running editor must return structured errors, never a Python traceback."""

import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FIX = ROOT / "fixtures"


def post(name, password=""):
    boundary = "----pdfeditor"
    file_bytes = (FIX / name).read_bytes()
    body = (
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{name}\"\r\n"
        f"Content-Type: application/pdf\r\n\r\n"
    ).encode() + file_bytes + f"\r\n--{boundary}\r\nContent-Disposition: form-data; name=\"password\"\r\n\r\n{password}\r\n--{boundary}--\r\n".encode()
    request = urllib.request.Request(
        "http://localhost:3000/api/pdf-words",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as error:
        return error.code, error.read()


def test_api_hides_python_paths():
    status, raw = post("10-not-a-pdf.pdf")
    assert status == 415
    payload = json.loads(raw)
    assert payload["error"] == "not_pdf"
    text = raw.decode()
    assert "Traceback" not in text
    assert "Users" not in text
    assert "extract-pdf-words" not in text

    status, raw = post("08-encrypted.pdf")
    assert status == 401
    assert json.loads(raw)["message"] == "This PDF needs a password."

    status, raw = post("11-scanned.pdf")
    assert status == 422
    assert json.loads(raw)["message"] == "This PDF has no editable text (scanned image). OCR is needed."

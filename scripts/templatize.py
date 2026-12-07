"""Turn the static order into a Handlebars template and a reference JSON fixture."""

import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
html_path = root / "templates" / "order.html"
html = html_path.read_text(encoding="utf-8")

body_match = re.search(r'(<div class="body">.*?</ol>\s*)', html, re.S)
if not body_match:
    raise SystemExit("body block not found")
body_html = body_match.group(1)

rows_a = []
for number, domain in re.findall(r'<tr><td class="num">([^<]+)</td><td>([^<]+)</td></tr>', html):
    rows_a.append([number, domain])
rows_b = re.findall(r"<tr><td>([^<@]+@[^<]+)</td></tr>", html)

data = {
    "metadata": {
        "casePrefix": "0",
        "caseYear": "21",
        "caseType": "cv",
        "caseNumber": "62079",
        "judgeInitials": "RKA",
        "documentNumber": "39",
        "docketCode": "FLSD",
        "docketDate": "07/07/2022",
    },
    "caseNumberFull": "21-62079",
    "caseTypeSuffix": "CIV",
    "judgeLastName": "ALTMAN",
    "magistrateLastName": "Hunt",
    "caption": {
        "plaintiffName": "CHANEL, INC.",
        "plaintiffLabel": "Plaintiff",
        "defendantName": "FAKESCHANELSHOP.COM",
        "defendantSuffix": "et al.",
        "defendantLabel": "Defendants",
    },
    "orderBody": {"paragraphs": []},
    "orderedClauses": [],
    "bodyHtml": body_html,
    "closing": {
        "city": "Fort Lauderdale",
        "state": "Florida",
        "day": "6th",
        "month": "July",
        "year": "2022",
    },
    "signature": {
        "judgeFullName": "ROY K. ALTMAN",
        "judgeTitle": "UNITED STATES DISTRICT JUDGE",
        "signatureImagePath": "/assets/signatures/roy-k-altman.png",
        "ccRecipients": ["counsel of record"],
    },
    "scheduleA": {
        "enabled": True,
        "title": 'SCHEDULE \u201cA\u201d',
        "subtitle": "DEFENDANTS BY NUMBER AND SUBJECT DOMAIN NAME",
        "columns": ["Defendant Number", "Defendant / Subject Domain Name"],
        "rows": rows_a,
    },
    "scheduleB": {
        "enabled": True,
        "title": 'SCHEDULE \u201cB\u201d',
        "subtitle": "E-MAIL ADDRESSES USED IN CONNECTION WITH THE SALE OF\nCOUNTERFEIT GOODS BEARING THE CHANEL MARKS",
        "columns": ["Email"],
        "rows": [[email] for email in rows_b],
    },
    "gpoStamp": {"enabled": True, "showOnPages": "first"},
}

out = root / "test" / "reference-data.json"
out.parent.mkdir(exist_ok=True)
out.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

html = html.replace(
    '<p class="caseno">CASE NO. 21-62079-CIV-ALTMAN/Hunt</p>',
    '<p class="caseno">CASE NO. {{caseNumberFull}}-{{caseTypeSuffix}}-{{judgeLastName}}/{{magistrateLastName}}</p>',
)
html = html.replace(
    "<p><strong>CHANEL, INC.</strong>,</p>",
    "<p><strong>{{caption.plaintiffName}}</strong>,</p>",
)
html = html.replace(
    '<p class="role">Plaintiff,</p>',
    '<p class="role">{{caption.plaintiffLabel}},</p>',
)
html = html.replace(
    "<p><strong>FAKESCHANELSHOP.COM</strong>, <em>et al.</em>,</p>",
    "<p><strong>{{caption.defendantName}}</strong>, <em>{{caption.defendantSuffix}}</em>,</p>",
)
html = html.replace(
    '<p class="role">Defendants.</p>',
    '<p class="role">{{caption.defendantLabel}}.</p>',
)
html = html.replace(body_html, "{{{bodyHtml}}}")
html = html.replace(
    '<p class="closing"><strong>DONE AND ORDERED</strong> in Fort Lauderdale, Florida this 6th day of July 2022.</p>',
    '<p class="closing"><strong>DONE AND ORDERED</strong> in {{closing.city}}, {{closing.state}} this {{closing.day}} day of {{closing.month}} {{closing.year}}.</p>',
)
html = html.replace(
    '<img src="/assets/signatures/roy-k-altman.png" alt="" />',
    '<img src="{{signature.signatureImagePath}}" alt="" />',
)
html = html.replace(
    '<p class="sig-name">ROY K. ALTMAN</p>',
    '<p class="sig-name">{{signature.judgeFullName}}</p>',
)
html = html.replace(
    '<p class="sig-title">UNITED STATES DISTRICT JUDGE</p>',
    '<p class="sig-title">{{signature.judgeTitle}}</p>',
)
html = html.replace(
    '<p class="cc"><span class="cc-label">cc:</span>counsel of record</p>',
    '<p class="cc"><span class="cc-label">cc:</span>{{#each signature.ccRecipients}}{{this}}{{#unless @last}}, {{/unless}}{{/each}}</p>',
)
html = html.replace("{{pageTotal}}", r"\{{pageTotal}}")

a_block = re.search(
    r'(<tr>\s*<th>Defendant<br />Number</th>.*?</tr>)\s*(<tr><td class="num">.*?)(\s*</tbody>)',
    html,
    re.S,
)
if not a_block:
    raise SystemExit("schedule A rows not found")
html = html[: a_block.start(2)] + (
    "{{#each scheduleA.rows}}\n"
    '<tr><td class="num">{{this.[0]}}</td><td>{{this.[1]}}</td></tr>\n'
    "{{/each}}"
) + html[a_block.end(2) :]

b_block = re.search(r'(<table class="emails">\s*<tbody>\s*)(.*?)(\s*</tbody>)', html, re.S)
if not b_block:
    raise SystemExit("schedule B rows not found")
html = html[: b_block.start(2)] + (
    "{{#each scheduleB.rows}}\n"
    "<tr><td>{{this.[0]}}</td></tr>\n"
    "{{/each}}"
) + html[b_block.end(2) :]

html_path.write_text(html, encoding="utf-8")
print("rows", len(rows_a), len(rows_b), "body", len(body_html))

from pathlib import Path

html = Path("templates/order.html").read_text(encoding="utf-8")
rows = Path("scripts/schedule-a.txt")
if not rows.exists():
    raise SystemExit("missing schedule-a.txt")

a_lines = []
for line in rows.read_text(encoding="utf-8").splitlines():
    if not line.strip():
        continue
    number, domain = line.split(" ", 1)
    a_lines.append(f'<tr><td class="num">{number}</td><td>{domain}</td></tr>')

b_lines = []
for line in Path("scripts/schedule-b.txt").read_text(encoding="utf-8").splitlines():
    if line.strip():
        b_lines.append(f"<tr><td>{line.strip()}</td></tr>")

html = html.replace("<!--ROWS_A-->", "\n".join(a_lines))
html = html.replace("<!--ROWS_B-->", "\n".join(b_lines))
Path("templates/order.html").write_text(html, encoding="utf-8")
print(len(a_lines), len(b_lines))

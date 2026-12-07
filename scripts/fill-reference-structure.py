"""Fill reference-data.json with the exact body markup plus structured paragraphs and clauses."""

import json
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMPILED = ROOT / "output" / "compiled-order.html"
FIXTURE = ROOT / "test" / "reference-data.json"
VOID = {"br", "img", "hr", "meta", "link", "input"}
LEVEL = {"l1": "1", "l2": "a", "l3": "i", "l4": "A"}


class Node:
    def __init__(self, tag, attrs):
        self.tag = tag
        self.attrs = dict(attrs)
        self.children = []

    def cls(self):
        return self.attrs.get("class", "").split()


class Parser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root", [])
        self.stack = [self.root]

    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs)
        self.stack[-1].children.append(node)
        self.stack.append(node)
        if tag in VOID:
            self.stack.pop()

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        while len(self.stack) > 1:
            node = self.stack.pop()
            if node.tag == tag:
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


def plain(node):
    if isinstance(node, str):
        return node
    if node.tag in {"ol", "sup"}:
        return ""
    if node.tag == "span" and "uh" in node.cls():
        return ""
    return "".join(plain(child) for child in node.children)


def squash(text):
    return re.sub(r"\s+", " ", text).strip()


def find_first(node, tag, class_name=None):
    if isinstance(node, str):
        return None
    classes = node.cls()
    if node.tag == tag and (class_name is None or class_name in classes):
        return node
    for child in node.children:
        found = find_first(child, tag, class_name)
        if found is not None:
            return found
    return None


def paragraph(node):
    classes = node.cls()
    if "fn" in classes:
        number = 1
        parts = []
        for child in node.children:
            if not isinstance(child, str) and child.tag == "sup":
                raw = squash(plain_all(child))
                if raw.isdigit():
                    number = int(raw)
                continue
            parts.append(child)
        content = squash("".join(plain_all(part) if not isinstance(part, str) else part for part in parts))
        return {"type": "footnote", "content": content, "footnoteNumber": number}
    content = squash(plain_all(node))
    kind = "blockquote" if "quote" in classes else "paragraph"
    return {"type": kind, "content": content}


def plain_all(node):
    if isinstance(node, str):
        return node
    return "".join(plain_all(child) for child in node.children)


def clause_from(node, list_class):
    heading = ""
    underlined = False
    for child in node.children:
        if not isinstance(child, str) and child.tag == "span" and "uh" in child.cls():
            heading = squash(plain_all(child))
            underlined = True
    content = squash(plain(node))
    children = []
    for child in node.children:
        if isinstance(child, str) or child.tag != "ol":
            continue
        child_class = next((name for name in child.cls() if name in LEVEL), "l3")
        for item in child.children:
            if not isinstance(item, str) and item.tag == "li":
                children.append(clause_from(item, child_class))
    clause = {
        "id": "",
        "level": LEVEL[list_class],
        "content": content,
        "isUnderlined": underlined,
        "children": children,
    }
    if heading:
        clause["subHeading"] = heading
    if "spread" in node.cls():
        clause["spread"] = True
    return clause


def main():
    html = COMPILED.read_text(encoding="utf-8")
    start = html.index('    <div class="body">')
    end = html.index('    <div class="executed">')
    body_html = html[start:end].rstrip() + "\n"

    parser = Parser()
    parser.feed(body_html)
    body = find_first(parser.root, "div", "body")
    paragraphs = []
    for child in body.children:
        if not isinstance(child, str) and child.tag == "p":
            paragraphs.append(paragraph(child))
    ordered = []
    root_list = find_first(parser.root, "ol", "l1")
    counter = 0

    def stamp(clause):
        nonlocal counter
        counter += 1
        clause["id"] = f"clause-{counter}"
        for child in clause["children"]:
            stamp(child)
        if not clause["children"]:
            clause.pop("children")
        return clause

    for child in root_list.children:
        if not isinstance(child, str) and child.tag == "li":
            ordered.append(stamp(clause_from(child, "l1")))

    fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
    fixture["bodyHtml"] = body_html
    fixture["orderBody"]["paragraphs"] = paragraphs
    fixture["orderedClauses"] = ordered
    fixture["scheduleA"]["columns"] = ["Defendant\nNumber", "Defendant /\nSubject Domain Name"]
    fixture["scheduleA"]["showHeader"] = True
    fixture["scheduleA"]["numericFirst"] = True
    fixture["scheduleA"]["tableClass"] = "grid"
    fixture["scheduleB"]["showHeader"] = False
    fixture["scheduleB"]["numericFirst"] = False
    fixture["scheduleB"]["tableClass"] = "emails"
    FIXTURE.write_text(json.dumps(fixture, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("paragraphs", len(paragraphs), "clauses", len(ordered), "body", len(body_html))
    print("first clause", ordered[0]["content"][:80])
    print("second heading", ordered[1]["children"][0].get("subHeading"))
    print("l3 count", len(ordered[1]["children"][0]["children"]))


if __name__ == "__main__":
    main()

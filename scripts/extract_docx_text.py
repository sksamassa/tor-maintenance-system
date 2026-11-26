"""Extract text, styles, tables and formatting facts from the assignment DOCX files."""

import sys
from docx import Document
from docx.shared import Pt


def iter_block_items(parent):
    """Yield paragraphs and tables in document order."""
    from docx.oxml.ns import qn
    from docx.table import Table
    from docx.text.paragraph import Paragraph

    body = parent.element.body
    for child in body.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, parent)
        elif child.tag == qn("w:tbl"):
            yield Table(child, parent)


def describe_run_fonts(doc):
    """Report the most common (font name, size) pairs for body text."""
    from collections import Counter

    fonts = Counter()
    for para in doc.paragraphs:
        for run in para.runs:
            if not run.text.strip():
                continue
            name = run.font.name
            size = run.font.size.pt if run.font.size else None
            fonts[(name, size)] += 1
    return fonts.most_common(8)


def section_facts(doc):
    facts = []
    for i, sec in enumerate(doc.sections, 1):
        facts.append(
            {
                "index": i,
                "page_w_cm": round(sec.page_width.cm, 2) if sec.page_width else None,
                "page_h_cm": round(sec.page_height.cm, 2) if sec.page_height else None,
                "left_cm": round(sec.left_margin.cm, 2) if sec.left_margin else None,
                "right_cm": round(sec.right_margin.cm, 2) if sec.right_margin else None,
                "top_cm": round(sec.top_margin.cm, 2) if sec.top_margin else None,
                "bottom_cm": round(sec.bottom_margin.cm, 2) if sec.bottom_margin else None,
            }
        )
    return facts


def main(path):
    doc = Document(path)

    print("=" * 78)
    print(f"FILE: {path}")
    print("=" * 78)

    cp = doc.core_properties
    print(f"[properties] title={cp.title!r} author={cp.author!r} subject={cp.subject!r}")

    print("\n[styles used]")
    used = {}
    for para in doc.paragraphs:
        if para.text.strip():
            used[para.style.name] = used.get(para.style.name, 0) + 1
    for name, count in sorted(used.items(), key=lambda kv: -kv[1]):
        print(f"  {name}: {count}")

    print("\n[normal style font]")
    try:
        normal = doc.styles["Normal"]
        print(f"  name={normal.font.name} size={normal.font.size}")
    except KeyError:
        print("  (no Normal style)")

    print("\n[common run fonts] (font, size_pt) -> count")
    for pair, count in describe_run_fonts(doc):
        print(f"  {pair}: {count}")

    print(f"\n[sections] {section_facts(doc)}")

    print("\n[body content]")
    for block in iter_block_items(doc):
        kind = type(block).__name__
        if kind == "Paragraph":
            text = block.text.strip()
            if text:
                print(f"<{block.style.name}> {text}")
        else:
            print(f"<TABLE rows={len(block.rows)} cols={len(block.columns)}>")
            for row in block.rows:
                cells = [c.text.strip().replace("\n", " / ") for c in row.cells]
                print("  | " + " | ".join(cells) + " |")

    print("\n[headers/footers]")
    for i, sec in enumerate(doc.sections, 1):
        for label, part in (("header", sec.header), ("footer", sec.footer)):
            texts = [p.text.strip() for p in part.paragraphs if p.text.strip()]
            if texts:
                print(f"  section {i} {label}: {texts}")
    print()


if __name__ == "__main__":
    for p in sys.argv[1:]:
        main(p)

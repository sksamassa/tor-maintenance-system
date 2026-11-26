"""Assemble a draft of the explanatory note from the generated report artifacts.

Writes to docs/report/draft-report.docx and never modifies the original template, so
the title page stays exactly as supplied. Formatting follows the assignment: A4, margins
30/15/20/20 mm, Times New Roman 14 pt, code listings in a smaller monospace face.

Usage:
    <python> docs/report/assemble_report.py
"""

from pathlib import Path
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Mm, Pt

ROOT = Path(__file__).resolve().parents[2]
TEMPLATE = ROOT / "2378__МОПИС_задание_3.2.docx"
OUTPUT = ROOT / "docs" / "report" / "draft-report.docx"

SECTIONS = [
    ("docs/report/stage4-description.md", "4. Модель хранения"),
    ("docs/report/section-testing.md", "5. Тестирование"),
    ("docs/report/appendix-1-metadata.md", None),
]

BODY_FONT = "Times New Roman"
BODY_SIZE = Pt(14)
CODE_FONT = "Consolas"
CODE_SIZE = Pt(9)


def configure(document: Document) -> None:
    """Apply the assignment's page and font requirements to every section."""
    for section in document.sections:
        section.page_width = Mm(210)
        section.page_height = Mm(297)
        section.left_margin = Mm(30)
        section.right_margin = Mm(15)
        section.top_margin = Mm(20)
        section.bottom_margin = Mm(20)

    normal = document.styles["Normal"]
    normal.font.name = BODY_FONT
    normal.font.size = BODY_SIZE
    normal.paragraph_format.space_after = Pt(6)
    normal.paragraph_format.line_spacing = 1.5


def add_heading(document: Document, text: str, level: int) -> None:
    paragraph = document.add_paragraph()
    run = paragraph.add_run(text)
    run.bold = True
    run.font.name = BODY_FONT
    run.font.size = Pt(16 if level == 1 else 14)
    paragraph.paragraph_format.space_before = Pt(12)
    paragraph.paragraph_format.space_after = Pt(6)


def add_body(document: Document, text: str) -> None:
    paragraph = document.add_paragraph()
    run = paragraph.add_run(text)
    run.font.name = BODY_FONT
    run.font.size = BODY_SIZE
    paragraph.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY


def add_code(document: Document, lines: list[str]) -> None:
    for line in lines:
        paragraph = document.add_paragraph()
        run = paragraph.add_run(line if line.strip() else " ")
        run.font.name = CODE_FONT
        run.font.size = CODE_SIZE
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.line_spacing = 1.0


def add_markdown(document: Document, path: Path, fallback_title: str | None) -> int:
    """Convert a generated markdown file into document content; returns lines added."""
    if not path.exists():
        return 0

    added = 0
    in_code = False
    code_buffer: list[str] = []

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.rstrip()

        if line.startswith("```"):
            if in_code:
                add_code(document, code_buffer)
                code_buffer = []
                in_code = False
            else:
                in_code = True
            continue

        if in_code:
            code_buffer.append(line)
            continue

        if not line.strip():
            continue

        if line.startswith("#"):
            level = len(line) - len(line.lstrip("#"))
            title = re.sub(r"[`*_]", "", line.lstrip("# ").strip())
            add_heading(document, title, level)
            added += 1
        elif line.startswith("|"):
            # Tables are flattened: the figures and full tables belong to the reviewed
            # document, not to a generated draft.
            continue
        else:
            add_body(document, re.sub(r"[`*_]", "", line))
            added += 1

    if in_code and code_buffer:
        add_code(document, code_buffer)

    return added


def main() -> None:
    if not TEMPLATE.exists():
        raise SystemExit(f"Template not found: {TEMPLATE}")

    document = Document(str(TEMPLATE))
    configure(document)

    add_heading(document, "АННОТАЦИЯ", 1)
    add_body(
        document,
        "В работе описываются проектные решения и фрагменты реализации системы "
        "поддержки задач управления техническим обслуживанием и ремонтом (ТОР) "
        "оборудования. Предлагаемые решения позволяют описывать нормативную базу ТОР "
        "и процессы планирования, учёта и контроля работ, а также настраивать модель "
        "ТОР под конкретную организацию работ.",
    )

    add_heading(document, "SUMMARY", 1)
    add_body(
        document,
        "This paper describes design solutions and implementation fragments for a system "
        "supporting maintenance and repair (M&R) management. The proposed solutions cover "
        "the M&R regulatory framework and the planning, recording and monitoring of M&R "
        "work, and allow the M&R model to be tailored to a specific organisation.",
    )

    total = 2
    for relative, title in SECTIONS:
        if title:
            add_heading(document, title, 1)
        total += add_markdown(document, ROOT / relative, title)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(OUTPUT))

    paragraphs = len(Document(str(OUTPUT)).paragraphs)
    print(f"written: {OUTPUT.relative_to(ROOT)}")
    print(f"paragraphs: {paragraphs}")
    print(f"sections sourced: {total}")


if __name__ == "__main__":
    main()

"""Assemble a draft of the explanatory note from the generated report artifacts.

Writes to docs/report/draft-report.docx and never modifies the original template, so
the title page stays exactly as supplied. Formatting follows the assignment: A4, margins
30/15/20/20 mm, Times New Roman 14 pt, tables in 10 pt, code listings in a smaller
monospace face.

Usage:
    <python> docs/report/assemble_report.py
"""

from pathlib import Path
import re

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt
from docx.text.paragraph import Paragraph
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
# The pristine title page, never the deliverable: publishing writes the assembled report
# into the deliverable, so reading the template from there would append the report to
# itself on every rebuild.
TEMPLATE = ROOT / "docs" / "report" / "template-title-page.backup.docx"
OUTPUT = ROOT / "docs" / "report" / "draft-report.docx"

SECTIONS = [
    ("docs/report/00-introduction.md", None),
    ("docs/report/00-abbreviations.md", None),
    ("docs/report/01-analysis.md", "1. Анализ исходных данных"),
    ("docs/report/stage2-usecases.md", "2. Функциональные требования"),
    ("docs/report/02-figure.md", None),
    ("docs/report/02-usecase-details.md", None),
    ("docs/report/stage3-class-model.md", "3. Модель классов этапа проектирования"),
    ("docs/report/03-figure.md", None),
    ("docs/report/03b-class-descriptions.md", None),
    ("docs/report/03c-system-design.md", None),
    ("docs/report/04-figure.md", None),
    ("docs/report/stage4-description.md", "4. Модель хранения"),
    ("docs/report/04b-entity-descriptions.md", None),
    ("docs/report/section-testing.md", "5. Тестирование"),
    ("docs/report/05b-testing-methodology.md", None),
    ("docs/report/06-design-decisions.md", None),
    ("docs/report/07-deployment.md", "7. Развёртывание и порядок работы"),
    ("docs/report/08-screenshots.md", "8. Скриншоты работы системы"),
    ("docs/report/06-conclusion.md", None),
    ("docs/report/appendix-1-metadata.md", None),
    ("docs/report/appendix-2-examples.md", None),
    ("docs/glossary.md", "Приложение 3. Глоссарий терминов"),
]

BODY_FONT = "Times New Roman"
BODY_SIZE = Pt(14)
TABLE_SIZE = Pt(10)
CODE_FONT = "Consolas"
CODE_SIZE = Pt(9)
# A figure must leave room for its caption inside the 257 mm text block.
MAX_FIGURE_WIDTH_MM = 165
MAX_FIGURE_HEIGHT_MM = 195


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
    """Add a heading that carries a real Word Heading style.

    The style matters beyond appearance: Word builds the «Содержание» table only from
    paragraphs styled Heading 1..3. Formatting a heading by hand (bold, 16 pt) produces
    something that looks right and is invisible to the TOC field — which is why the contents
    page stayed empty no matter how often the field was refreshed.
    """
    paragraph = document.add_paragraph()
    run = paragraph.add_run(text)
    run.bold = True
    run.font.name = BODY_FONT
    run.font.size = Pt(16 if level == 1 else 14)
    paragraph.paragraph_format.space_before = Pt(12)
    paragraph.paragraph_format.space_after = Pt(6)

    style_name = f"Heading {min(level, 3)}"
    try:
        paragraph.style = document.styles[style_name]
    except KeyError:
        # A template without the built-in style keeps the direct formatting above; the
        # heading still reads correctly, it simply will not appear in the table of contents.
        pass


def add_toc_field(document: Document) -> Paragraph:
    """Insert a real TOC field so Word can populate «Содержание» on open.

    `w:updateFields` (set in apply_page_settings) makes Word rebuild fields when the document
    opens, so the visitor sees the populated table without pressing F9.
    """
    paragraph = document.add_paragraph()
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instruction = OxmlElement("w:instrText")
    instruction.set(qn("xml:space"), "preserve")
    instruction.text = r'TOC \o "1-2" \h \z \u'
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    placeholder = OxmlElement("w:t")
    placeholder.text = "Содержание обновляется при открытии документа (F9)."
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")

    for element in (begin, instruction, separate, placeholder, end):
        run._r.append(element)
    return paragraph


def insert_toc_after_contents(document: Document) -> bool:
    """Move the TOC field onto the «Содержание» page, directly under its heading.

    The heading comes from the template, so the field is built at the end of the document and
    then relocated. Returns False when the template has no such page, which the caller can
    report rather than silently produce a document without a contents page.
    """
    field_paragraph = add_toc_field(document)
    for paragraph in document.paragraphs:
        if paragraph.text.strip().lower() == "содержание":
            paragraph._p.addnext(field_paragraph._p)
            return True
    return False


def add_body(document: Document, text: str) -> None:
    paragraph = document.add_paragraph()
    run = paragraph.add_run(text)
    run.font.name = BODY_FONT
    run.font.size = BODY_SIZE
    paragraph.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY


def add_code(document: Document, lines: list[str]) -> None:
    """Render a listing in monospace, keeping consecutive lines on one page."""
    for index, line in enumerate(lines):
        paragraph = document.add_paragraph()
        run = paragraph.add_run(line if line.strip() else " ")
        run.font.name = CODE_FONT
        run.font.size = CODE_SIZE
        paragraph.paragraph_format.space_after = Pt(0)
        paragraph.paragraph_format.space_before = Pt(0)
        paragraph.paragraph_format.line_spacing = 1.0
        paragraph.paragraph_format.keep_with_next = index < len(lines) - 1


def parse_table_row(line: str) -> list[str]:
    """Split a markdown table row into stripped cells."""
    cells = line.strip().strip("|").split("|")
    return [re.sub(r"[`*]", "", cell).strip() for cell in cells]


def is_separator(cells: list[str]) -> bool:
    """True for the `|---|:--:|` row that follows a markdown table header."""
    return bool(cells) and all(cell and set(cell) <= set("-: ") for cell in cells)


def add_table(document: Document, rows: list[list[str]]) -> None:
    """Render buffered markdown rows as a real Word table."""
    if not rows:
        return

    width = max(len(row) for row in rows)
    table = document.add_table(rows=0, cols=width)
    table.style = "Table Grid"

    for index, row in enumerate(rows):
        cells = table.add_row().cells
        for column in range(min(width, len(row))):
            paragraph = cells[column].paragraphs[0]
            run = paragraph.add_run(row[column])
            run.font.name = BODY_FONT
            run.font.size = TABLE_SIZE
            run.bold = index == 0
            paragraph.paragraph_format.space_after = Pt(0)
            paragraph.paragraph_format.line_spacing = 1.0

    document.add_paragraph()


def add_figure(document: Document, path: Path) -> bool:
    """Insert a figure at the full text width, keeping its caption with it."""
    if not path.exists():
        return False
    # Fit inside the text block while leaving room for the caption: a picture scaled only
    # by width can grow taller than the page, and then its caption is pushed to the next
    # page no matter how the paragraph properties are set.
    with Image.open(path) as source:
        pixels_w, pixels_h = source.size
    scale = min(MAX_FIGURE_WIDTH_MM / pixels_w, MAX_FIGURE_HEIGHT_MM / pixels_h)

    document.add_picture(str(path), width=Mm(pixels_w * scale))
    paragraph = document.paragraphs[-1]
    paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
    # The caption is the paragraph that follows; without this it can be pushed to the
    # next page, leaving a figure with no caption and a caption with no figure.
    paragraph.paragraph_format.keep_with_next = True
    return True

# Screenshots of the running application, in the order the assignment lists the capabilities.
SCREENSHOT_DIR = ROOT / "docs" / "report" / "screenshots"
SCREENSHOTS = [
    ("01-classifiers.png", "Классификаторы объектов ТОР: дерево узлов и добавление подкласса"),
    ("02-templates.png", "Шаблоны ТОР: состав работ, порядок и требуемые ресурсы"),
    ("03-parameters.png", "Параметры подкласса ТОР: состав, единицы и ограничения"),
    ("04-organization.png", "Модель организации ТОР: роли, ограничения и варианты работ"),
    ("05-plans.png", "Планы ТОР: сформированный план с составом работ"),
    ("06-plan-fact.png", "План и факт: сроки, отметки о выполнении и исполнители"),
    ("07-execution.png", "Учёт выполнения ТОР: отметка о выполнении работы"),
]


def add_screenshots(document: Document) -> int:
    """Insert the screenshots that exist, continuing the figure numbering.

    Missing files are skipped rather than replaced by a placeholder: a report should not
    pretend to show a screen it does not show. The caller includes the section only when at
    least one file is present.
    """
    existing = [(name, caption) for name, caption in SCREENSHOTS if (SCREENSHOT_DIR / name).exists()]
    if not existing:
        return 0

    # Continue numbering after the figures already assembled (numbered in their markdown).
    numbers = [
        int(match.group(1))
        for paragraph in document.paragraphs
        if (match := re.match(r"Рисунок (\d+) — ", paragraph.text.strip()))
    ]
    next_number = max(numbers, default=0) + 1

    for index, (name, caption) in enumerate(existing):
        add_figure(document, SCREENSHOT_DIR / name)
        add_body(document, f"Рисунок {next_number + index} — {caption}.")
        document.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
    return len(existing)
def add_markdown(document: Document, path: Path, skip_title: bool = False) -> tuple[int, int, int]:
    """Convert a generated markdown file; returns (blocks, tables, code blocks)."""
    if not path.exists():
        return (0, 0, 0)

    blocks = tables = listings = 0
    figures = [0]
    skipped_title = False
    in_code = False
    code_buffer: list[str] = []
    table_buffer: list[list[str]] = []
    text_buffer: list[str] = []
    list_item: list[str] = []

    def flush_item() -> None:
        """Emit a buffered list item.

        A markdown list item continues over following lines until a blank line or a new
        marker, so its wrapped lines must be joined rather than split into paragraphs.
        """
        nonlocal blocks
        if list_item:
            add_body(document, " ".join(list_item))
            list_item.clear()
            blocks += 1

    def flush_text() -> None:
        """Emit buffered source lines as one paragraph.

        Markdown separates paragraphs with blank lines, not line breaks. Without this,
        every wrapped source line becomes its own paragraph, so sentences break mid-thought
        and the document grows by roughly a factor of three.
        """
        nonlocal blocks
        if text_buffer:
            add_body(document, " ".join(text_buffer))
            text_buffer.clear()
            blocks += 1

    def flush_table() -> None:
        nonlocal tables
        if table_buffer:
            add_table(document, table_buffer)
            table_buffer.clear()
            tables += 1

    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.rstrip()

        if line.startswith("```"):
            flush_text()
            flush_item()
            flush_table()
            if in_code:
                add_code(document, code_buffer)
                code_buffer = []
                in_code = False
                listings += 1
            else:
                in_code = True
            continue

        if in_code:
            code_buffer.append(line)
            continue

        if line.startswith("!["):
            flush_text()
            flush_item()
            flush_table()
            match = re.match(r"!\[[^\]]*\]\(([^)]+)\)", line)
            if match and add_figure(document, path.parent / match.group(1)):
                figures[0] += 1
            continue

        if line.startswith("|"):
            flush_text()
            flush_item()
            cells = parse_table_row(line)
            if not is_separator(cells):
                table_buffer.append(cells)
            continue

        flush_table()

        if not line.strip():
            flush_text()
            flush_item()
            continue

        if line.startswith("#"):
            flush_text()
            flush_item()
            level = len(line) - len(line.lstrip("#"))
            heading_text = re.sub(r"[`*]", "", line.lstrip("# ").strip())
            # A numbered section title is already emitted by the caller, so the file's
            # own top-level heading would appear twice.
            if skip_title and level == 1 and not skipped_title:
                skipped_title = True
                continue
            add_heading(document, heading_text, level)
            blocks += 1
        else:
            content = re.sub(r"[`*]", "", line.strip())
            if re.match(r"^(\d+[.)]|[-*])\s+", content):
                # A list item is a paragraph of its own: joining it into the surrounding
                # text turns a numbered flow into an unreadable run-on sentence.
                flush_text()
                flush_item()
                list_item.append(content)
            elif list_item:
                list_item.append(content)
            else:
                text_buffer.append(content)

    flush_text()
    flush_item()
    flush_table()
    if in_code and code_buffer:
        add_code(document, code_buffer)
        listings += 1

    return (blocks, tables, listings + figures[0])


def request_field_update(document: Document) -> None:
    """Ask Word to refresh fields (the table of contents) when the file is opened.

    The template ships an unpopulated TOC field, and python-docx cannot compute page
    numbers. Setting w:updateFields makes Word rebuild the field on open instead of
    leaving an empty «Содержание» page.
    """
    settings = document.settings.element
    for existing in settings.findall(qn("w:updateFields")):
        settings.remove(existing)
    settings.append(OxmlElement("w:updateFields"))

def add_front_matter(document: Document) -> None:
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


def main() -> None:
    if not TEMPLATE.exists():
        raise SystemExit(f"Template not found: {TEMPLATE}")

    document = Document(str(TEMPLATE))
    if not insert_toc_after_contents(document):
        print("warning: страница «Содержание» не найдена; поле оглавления не вставлено")
    configure(document)
    request_field_update(document)
    add_front_matter(document)

    totals = {"blocks": 2, "tables": 0, "listings": 0}
    for relative, title in SECTIONS:
        # The screenshot section is included only when at least one screenshot exists; the
        # guard sits before the heading so an empty section cannot appear in the report.
        if relative.endswith("08-screenshots.md") and not any(
            (SCREENSHOT_DIR / name).exists() for name, _ in SCREENSHOTS
        ):
            continue

        if title:
            add_heading(document, title, 1)
        blocks, tables, listings = add_markdown(document, ROOT / relative, skip_title=bool(title))
        if relative.endswith("08-screenshots.md"):
            add_screenshots(document)
        totals["blocks"] += blocks
        totals["tables"] += tables
        totals["listings"] += listings

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    document.save(str(OUTPUT))

    reopened = Document(str(OUTPUT))
    body = sum(1 for p in reopened.paragraphs if p.text.strip())
    size_kb = OUTPUT.stat().st_size / 1024
    print(f"written: {OUTPUT.relative_to(ROOT)} ({size_kb:.0f} KB)")
    print(f"non-empty paragraphs: {body}")
    print(f"tables: {len(reopened.tables)}")
    print(f"code listings: {totals['listings']}")
    print(f"content blocks: {totals['blocks']}")


if __name__ == "__main__":
    main()

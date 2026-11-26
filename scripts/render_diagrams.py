"""Render report figures from the schema JSON produced by scripts/build-er-diagram.mjs.

Produces a real image for the explanatory note: the ER diagram grouped by bounded
context, with entity boxes and relationship lines. The layout is deterministic — column
per context, entities stacked within their column, orthogonally routed edges — so
regenerating after a migration yields a comparable picture rather than a reshuffle.

Reads docs/report/er-diagram.json, so no database driver is required.

Usage:
    <python> scripts/render_diagrams.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = ROOT / "docs" / "report" / "er-diagram.json"
OUT_DIR = ROOT / "docs" / "report" / "figures"

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\arial.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]

MARGIN = 44
COLUMN_GAP = 56
BOX_WIDTH = 292
BOX_HEADER = 32
ROW_HEIGHT = 21
PADDING = 12
MAX_ROWS = 6

CONTEXTS = [
    ("Объекты ТОР", ["tor_classifier", "equipment_instance", "equipment_component"]),
    (
        "Нормативные данные",
        [
            "work_type",
            "maintenance_template",
            "template_work",
            "template_work_resource",
            "resource_type",
            "normative_rule",
        ],
    ),
    (
        "Параметры и контроль",
        [
            "parameter_def",
            "parameter_constraint",
            "parameter_reading",
            "fault_type",
            "fault_record",
        ],
    ),
    (
        "Планирование и учёт",
        ["maintenance_plan", "plan_work", "work_execution", "resource_consumption"],
    ),
    ("Организация ТОР", ["role", "role_assignment", "app_user", "audit_log"]),
]


def load_font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in FONT_CANDIDATES:
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def build_groups(columns: dict[str, list[str]]) -> list[tuple[str, list[str]]]:
    # The migration ledger is infrastructure, not part of the domain model.
    columns = {name: cols for name, cols in columns.items() if name != "pgmigrations"}
    known = {name for _, tables in CONTEXTS for name in tables}
    groups = [(title, [t for t in tables if t in columns]) for title, tables in CONTEXTS]
    extras = sorted(t for t in columns if t not in known)
    if extras:
        groups.append(("Прочие", extras))
    return groups


def layout(groups) -> dict[str, tuple[int, int, int, int]]:
    placed: dict[str, tuple[int, int, int, int]] = {}
    x = MARGIN
    for _title, tables in groups:
        y = MARGIN + 46
        for table in tables:
            rows = min(len(columns_of(table)), MAX_ROWS)
            overflow = 1 if len(columns_of(table)) > MAX_ROWS else 0
            height = BOX_HEADER + (rows + overflow) * ROW_HEIGHT + PADDING
            placed[table] = (x, y, BOX_WIDTH, height)
            y += height + 28
        x += BOX_WIDTH + COLUMN_GAP
    return placed


SCHEMA_COLUMNS: dict[str, list[str]] = {}


def columns_of(table: str) -> list[str]:
    return SCHEMA_COLUMNS.get(table, [])


def render(columns, edges, groups, placed) -> Image.Image:
    width = max(x + w for x, _y, w, _h in placed.values()) + MARGIN
    height = max(y + h for _x, y, _w, h in placed.values()) + MARGIN

    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)

    title_font = load_font(17)
    name_font = load_font(15)
    small_font = load_font(11)

    for title, tables in groups:
        if not tables:
            continue
        x, _y, _w, _h = placed[tables[0]]
        draw.text((x, MARGIN + 6), title, font=title_font, fill="#111827")

    for source, target in edges:
        if source not in placed or target not in placed:
            continue
        sx, sy, sw, sh = placed[source]
        tx, ty, tw, th = placed[target]
        start = (sx + sw, sy + sh // 2)
        end = (tx, ty + th // 2)
        if abs(start[0] - end[0]) < 4:
            continue
        mid = (start[0] + end[0]) // 2
        draw.line([start, (mid, start[1]), (mid, end[1]), end], fill="#9ca3af", width=1)

    for table, (x, y, w, h) in placed.items():
        draw.rectangle([x, y, x + w, y + h], fill="#f9fafb", outline="#374151", width=2)
        draw.line([x, y + BOX_HEADER, x + w, y + BOX_HEADER], fill="#374151", width=2)
        draw.text((x + 10, y + 8), table, font=name_font, fill="#111827")

        rows = columns[table]
        for index, column in enumerate(rows[:MAX_ROWS]):
            draw.text(
                (x + 12, y + BOX_HEADER + 6 + index * ROW_HEIGHT),
                column,
                font=small_font,
                fill="#374151",
            )
        if len(rows) > MAX_ROWS:
            draw.text(
                (x + 12, y + BOX_HEADER + 6 + MAX_ROWS * ROW_HEIGHT),
                f"… ещё {len(rows) - MAX_ROWS}",
                font=small_font,
                fill="#6b7280",
            )

    return image


def main() -> None:
    global SCHEMA_COLUMNS

    if not SCHEMA.exists():
        raise SystemExit(f"Schema JSON not found: {SCHEMA}. Run scripts/build-er-diagram.mjs first.")

    data = json.loads(SCHEMA.read_text(encoding="utf-8"))
    # The JSON carries whole column rows; keep just the names.
    SCHEMA_COLUMNS = {
        table: [column["column_name"] if isinstance(column, dict) else column for column in cols]
        for table, cols in data["columns"].items()
    }
    edges = [tuple(edge) for edge in data["edges"]]

    groups = build_groups(SCHEMA_COLUMNS)
    placed = layout(groups)
    image = render(SCHEMA_COLUMNS, edges, groups, placed)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    target = OUT_DIR / "er-diagram.png"
    image.save(target, dpi=(200, 200))

    inside = sum(1 for s, t in edges if s in placed and t in placed)
    print(f"entities: {len(placed)}")
    print(f"relationships drawn: {inside}")
    print(f"image: {image.width}x{image.height}")
    print(f"written: {target.relative_to(ROOT)} ({target.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()

"""Render the stage-3 class diagram.

One column per bounded context; each class is a UML-style box with a name compartment and
an attribute compartment, and the context's domain operations are listed beneath as the
operations it offers. Reads docs/report/stage3-class-model.json.

Usage:
    <python> scripts/render_classdiagram.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "report" / "stage3-class-model.json"
TARGET = ROOT / "docs" / "report" / "figures" / "class-diagram.png"

FONTS = [
    r"C:\Windows\Fonts\arial.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]

MARGIN = 44
COLUMN_GAP = 52
BOX_WIDTH = 300
HEADER = 30
ROW = 20
OPERATION_ROW = 19
PADDING = 12
MAX_ATTRIBUTES = 7
MAX_OPERATIONS = 8


def font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in FONTS:
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def box_height(entry: dict, operation_count: int) -> int:
    attributes = min(len(entry["attributes"]), MAX_ATTRIBUTES)
    overflow = 1 if len(entry["attributes"]) > MAX_ATTRIBUTES else 0
    operations = min(operation_count, MAX_OPERATIONS)
    op_overflow = 1 if operation_count > MAX_OPERATIONS else 0
    return HEADER + (attributes + overflow) * ROW + 8 + (operations + op_overflow) * OPERATION_ROW + PADDING


def main() -> None:
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    contexts = data["contexts"]

    placements: list[tuple[dict, int, int, int, list[str]]] = []
    x = MARGIN
    max_bottom = 0
    for context in contexts:
        y = MARGIN + 46
        for index, entry in enumerate(context["classes"]):
            # Operations belong to the context, shown in its first class box.
            operations = list(context["operations"]) if index == 0 else []
            height = box_height(entry, len(operations))
            placements.append((entry, x, y, height, operations))
            y += height + 30
        max_bottom = max(max_bottom, y)
        x += BOX_WIDTH + COLUMN_GAP

    width = x - COLUMN_GAP + MARGIN
    height = max_bottom + MARGIN
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)

    title_font = font(17)
    name_font = font(14)
    small = font(11)

    draw.text((MARGIN, 12), "Модель классов этапа проектирования", font=title_font, fill="#111827")

    column_x = MARGIN
    for context in contexts:
        draw.text((column_x, MARGIN + 12), context["title"], font=name_font, fill="#111827")
        draw.rectangle(
            [column_x, MARGIN + 4, column_x + BOX_WIDTH, MARGIN + 34], outline="#d1d5db", width=1
        )
        column_x += BOX_WIDTH + COLUMN_GAP

    for entry, x, y, box_h, operations in placements:
        draw.rectangle([x, y, x + BOX_WIDTH, y + box_h], fill="#f9fafb", outline="#374151", width=2)
        draw.line([x, y + HEADER, x + BOX_WIDTH, y + HEADER], fill="#374151", width=2)
        draw.text((x + 10, y + 7), entry["name"], font=name_font, fill="#111827")

        attribute_y = y + HEADER + 6
        for index, attribute in enumerate(entry["attributes"][:MAX_ATTRIBUTES]):
            draw.text(
                (x + 12, attribute_y + index * ROW), attribute, font=small, fill="#374151"
            )
        if len(entry["attributes"]) > MAX_ATTRIBUTES:
            draw.text(
                (x + 12, attribute_y + MAX_ATTRIBUTES * ROW),
                f"… ещё {len(entry['attributes']) - MAX_ATTRIBUTES}",
                font=small,
                fill="#6b7280",
            )

        if operations:
            separator = attribute_y + min(len(entry["attributes"]), MAX_ATTRIBUTES + 1) * ROW + 2
            draw.line([x, separator, x + BOX_WIDTH, separator], fill="#9ca3af", width=1)
            for index, operation in enumerate(operations[:MAX_OPERATIONS]):
                draw.text(
                    (x + 12, separator + 5 + index * OPERATION_ROW),
                    operation,
                    font=small,
                    fill="#1f2937",
                )
            if len(operations) > MAX_OPERATIONS:
                draw.text(
                    (x + 12, separator + 5 + MAX_OPERATIONS * OPERATION_ROW),
                    f"… ещё {len(operations) - MAX_OPERATIONS}",
                    font=small,
                    fill="#6b7280",
                )

    image.save(TARGET, dpi=(200, 200))
    class_count = sum(len(context["classes"]) for context in contexts)
    print(f"classes: {class_count}")
    print(f"contexts: {len(contexts)}")
    print(f"image: {image.width}x{image.height}")
    print(f"written: {TARGET.relative_to(ROOT)} ({TARGET.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()

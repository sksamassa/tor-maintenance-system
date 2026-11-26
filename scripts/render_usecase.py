"""Render the stage-2 use-case diagram.

Actors on the left, use cases grouped by functional area as labelled rounded boxes on the
right, one line per actor–use case association. Reads docs/report/stage2-usecases.json,
which `scripts/build-stage2-usecases.mjs` produces from the implemented routes, so the
figure cannot show a use case the system does not have.

Usage:
    <python> scripts/render_usecase.py
"""

from __future__ import annotations

import json
import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "docs" / "report" / "stage2-usecases.json"
TARGET = ROOT / "docs" / "report" / "figures" / "usecase-diagram.png"

FONTS = [
    r"C:\Windows\Fonts\arial.ttf",
    r"C:\Windows\Fonts\segoeui.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
]

MARGIN = 44
ACTOR_W = 210
UC_W = 420
UC_H = 44
GAP = 10
GROUP_GAP = 30

# Functional areas, keyed by the first path segment after /api/v1/.
AREAS = [
    ("Классификаторы объектов", ("classifiers",)),
    ("Виды работ и шаблоны", ("work-types", "templates")),
    ("Планы и учёт выполнения", ("plans",)),
    ("Организация ТОР", ("roles", "role-constraints", "role-assignments")),
    ("Служебные", ("health", "auth")),
]


def font(size: int) -> ImageFont.FreeTypeFont:
    for candidate in FONTS:
        if os.path.exists(candidate):
            return ImageFont.truetype(candidate, size)
    return ImageFont.load_default()


def area_of(url: str) -> str:
    parts = [p for p in url.split("/") if p]
    segment = parts[2] if len(parts) > 2 else ""
    for title, prefixes in AREAS:
        if segment in prefixes:
            return title
    return "Прочие"


def render() -> Image.Image:
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    use_cases = data["useCases"]

    # A use-case diagram associates each role separately, so split the combined
    # "Администратор, Методист" labels back into individual actors.
    def roles_of(actor: str) -> list[str]:
        parts = [part.strip() for part in actor.replace(" и ", ", ").split(",")]
        return [part for part in parts if part]

    actors = sorted({role for uc in use_cases for role in roles_of(uc["actor"])})
    grouped: dict[str, list[dict]] = {}
    for uc in use_cases:
        grouped.setdefault(area_of(uc["url"]), []).append(uc)

    order = [title for title, _ in AREAS] + ["Прочие"]
    areas = [title for title in order if grouped.get(title)]

    total_uc_height = sum(
        len(grouped[title]) * (UC_H + GAP) + GROUP_GAP for title in areas
    )
    height = max(total_uc_height, len(actors) * 120) + MARGIN * 2

    width = MARGIN + ACTOR_W + 260 + UC_W + MARGIN
    image = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(image)

    title_font = font(17)
    actor_font = font(14)
    uc_font = font(13)

    draw.text((MARGIN, 12), "Варианты использования системы ТОР", font=title_font, fill="#111827")

    # Actor boxes, vertically distributed, each with its own routing lane.
    actor_pos: dict[str, tuple[int, int, int]] = {}
    step = max(120, (height - MARGIN * 2) // max(len(actors), 1))
    for index, actor in enumerate(actors):
        y = MARGIN + 40 + index * step
        draw.rectangle(
            [MARGIN, y, MARGIN + ACTOR_W, y + 64], outline="#374151", width=2, fill="#f3f4f6"
        )
        lines = [actor[i : i + 22] for i in range(0, len(actor), 22)] or [actor]
        for line_index, line in enumerate(lines):
            draw.text(
                (MARGIN + 10, y + 16 + line_index * 17),
                line,
                font=actor_font,
                fill="#111827",
            )
        lane_x = MARGIN + ACTOR_W + 60 + index * 16
        actor_pos[actor] = (MARGIN + ACTOR_W, y + 32, lane_x)

    # Use case boxes, grouped with captions.
    uc_pos: dict[tuple[str, str], tuple[int, int, int, int]] = {}
    x = MARGIN + ACTOR_W + 260
    y = MARGIN + 40
    for title in areas:
        draw.text((x, y - 22), title, font=actor_font, fill="#374151")
        for uc in grouped[title]:
            draw.rounded_rectangle(
                [x, y, x + UC_W, y + UC_H], radius=16, outline="#1f2937", width=2, fill="#ffffff"
            )
            label = f"{uc['method']} {uc['url'].replace('/api/v1/', '')}"
            draw.text((x + 14, y + 13), label[:52], font=uc_font, fill="#111827")
            uc_pos[(uc["url"], uc["method"])] = (x, y, UC_W, UC_H)
            y += UC_H + GAP
        y += GROUP_GAP

    # Associations: one line per (actor, use case), routed in the actor's own lane.
    for uc in use_cases:
        key = (uc["url"], uc["method"])
        if key not in uc_pos:
            continue
        ux, uy, _uw, uh = uc_pos[key]
        end_y = uy + uh // 2
        for role in roles_of(uc["actor"]):
            if role not in actor_pos:
                continue
            ax, ay, lane_x = actor_pos[role]
            draw.line([(ax, ay), (lane_x, ay)], fill="#9ca3af", width=1)
            draw.line([(lane_x, ay), (lane_x, end_y)], fill="#9ca3af", width=1)
            draw.line([(lane_x, end_y), (ux, end_y)], fill="#9ca3af", width=1)
            draw.ellipse([ux - 4, end_y - 4, ux + 2, end_y + 2], outline="#9ca3af")

    draw.text(
        (MARGIN, height - 26),
        "Линии показывают, какие роли допущены к варианту использования (проверка на сервере).",
        font=font(11),
        fill="#6b7280",
    )
    return image


def main() -> None:
    if not SOURCE.exists():
        raise SystemExit(f"Missing {SOURCE}; run scripts/build-stage2-usecases.mjs first.")
    image = render()
    TARGET.parent.mkdir(parents=True, exist_ok=True)
    image.save(TARGET, dpi=(200, 200))
    print(f"image: {image.width}x{image.height}")
    print(f"written: {TARGET.relative_to(ROOT)} ({TARGET.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()

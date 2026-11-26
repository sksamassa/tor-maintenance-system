"""Publish the assembled report into the assignment deliverable.

`assemble_report.py` builds `docs/report/draft-report.docx` from the template so the
title page survives. This script promotes that draft into the file the assignment asks
for, keeping a one-time backup of the original template in case the assembly has to be
undone.

The backup is written only once: after the first publish, the deliverable contains the
report, so re-copying the template over it would destroy work.

Usage:
    <python> docs/report/publish.py
"""

from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[2]
DRAFT = ROOT / "docs" / "report" / "draft-report.docx"
DELIVERABLE = ROOT / "2378__МОПИС_задание_3.2.docx"
BACKUP = ROOT / "docs" / "report" / "template-title-page.backup.docx"


def main() -> None:
    if not DRAFT.exists():
        raise SystemExit(f"Draft not found: {DRAFT}. Run assemble_report.py first.")

    if not BACKUP.exists():
        shutil.copy2(DELIVERABLE, BACKUP)
        print(f"template backed up to {BACKUP.relative_to(ROOT)}")
    else:
        print("template backup already exists; leaving it untouched")

    shutil.copy2(DRAFT, DELIVERABLE)
    size_kb = DELIVERABLE.stat().st_size / 1024
    print(f"published: {DELIVERABLE.name} ({size_kb:.0f} KB)")


if __name__ == "__main__":
    main()

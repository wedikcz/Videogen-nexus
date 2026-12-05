"""Safe lifecycle management for session outputs retained by Gradio."""

from __future__ import annotations

import os
from pathlib import Path

OUTPUT_DIR = Path(os.environ.get("VIDEOGEN_OUTPUT_DIR", "/tmp/videogen-nexus-outputs")).resolve()
OUTPUT_DIR.mkdir(parents=True, exist_ok=True)


def prune_history(history: list[dict[str, object]], limit: int = 8) -> list[dict[str, object]]:
    """Keep the newest records and remove evicted files only inside OUTPUT_DIR."""
    retained = history[-limit:]
    retained_paths = {str(item.get("video")) for item in retained}
    for item in history[:-limit]:
        value = item.get("video")
        if not isinstance(value, str):
            continue
        candidate = Path(value).resolve()
        try:
            candidate.relative_to(OUTPUT_DIR)
        except ValueError:
            continue
        if str(candidate) not in retained_paths:
            candidate.unlink(missing_ok=True)
    return retained


def clear_history(history: list[dict[str, object]] | None) -> None:
    """Delete managed session outputs while refusing arbitrary user-supplied paths."""
    for item in history or []:
        value = item.get("video")
        if not isinstance(value, str):
            continue
        candidate = Path(value).resolve()
        try:
            candidate.relative_to(OUTPUT_DIR)
        except ValueError:
            continue
        candidate.unlink(missing_ok=True)

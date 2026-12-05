from pathlib import Path

from src.storage import OUTPUT_DIR, clear_history, prune_history


def test_prune_and_clear_only_remove_owned_files(tmp_path, monkeypatch):
    # Exercise safe path checks against the configured output folder.
    managed = OUTPUT_DIR / "test-session-file.mp4"
    managed.write_bytes(b"video")
    external = tmp_path / "keep.txt"
    external.write_text("keep", encoding="utf-8")
    history = [{"video": str(managed)}, {"video": str(external)}]
    clear_history(history)
    assert not managed.exists()
    assert external.read_text(encoding="utf-8") == "keep"


def test_prune_retains_latest_records_and_removes_evicted_file():
    managed = OUTPUT_DIR / "test-prune-old.mp4"
    managed.write_bytes(b"video")
    history = [{"video": str(managed), "seed": 1}] + [{"video": f"external-{n}"} for n in range(8)]
    result = prune_history(history, limit=8)
    assert len(result) == 8
    assert not managed.exists()

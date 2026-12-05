from __future__ import annotations

import pytest

from src.pipeline import _seed_value, generate_video, preset_defaults
from src.presets import PRESETS, get_preset


def test_exactly_six_valid_presets_and_required_special_templates():
    assert len(PRESETS) == 6
    assert "viral_meme" in PRESETS
    assert PRESETS["makak"].avatar is True
    for key in PRESETS:
        assert get_preset(key).prompt
        assert get_preset(key).negative_prompt
        assert preset_defaults(key)["frames"] >= 12


def test_seed_fixed_and_random():
    assert _seed_value(42) == 42
    assert 0 <= _seed_value(-1) <= 2**31 - 1
    with pytest.raises(ValueError):
        _seed_value(-2)


def test_unknown_template_and_invalid_input_fail_clearly():
    with pytest.raises(ValueError, match="Neznámá šablona"):
        get_preset("missing")
    with pytest.raises(ValueError, match="Prompt nesmí"):
        generate_video(preset_key="makak", prompt="", negative_prompt="", aspect_ratio="9:16",
                       frames=12, fps=12, cfg=7, seed=1, narrator="makak", manual_script="")
    with pytest.raises(ValueError, match="rozsah"):
        generate_video(preset_key="makak", prompt="A", negative_prompt="", aspect_ratio="9:16",
                       frames=121, fps=12, cfg=7, seed=1, narrator="makak", manual_script="")


def test_script_manual_override():
    from src.pipeline import _script_for
    assert _script_for(PRESETS["makak"], "námět", "makak", "Můj skript") == "Můj skript"

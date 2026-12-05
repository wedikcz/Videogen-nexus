"""Curated, editable video recipes for the offline Gradio renderer."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Preset:
    key: str
    name: str
    prompt: str
    negative_prompt: str
    aspect_ratio: str
    frames: int
    fps: int
    cfg: float
    narrator: str
    script_mode: str
    avatar: bool = False


PRESETS: dict[str, Preset] = {
    "viral_meme": Preset(
        key="viral_meme", name="Virový meme klip",
        prompt="Absurdní, okamžitě srozumitelná situace s překvapivou pointou; výrazná kompozice a čitelné emoce.",
        negative_prompt="nečitelný text, přeplněná kompozice, rozmazané obličeje, blikání, watermark",
        aspect_ratio="9:16", frames=48, fps=12, cfg=7.0, narrator="voiceover", script_mode="auto",
    ),
    "makak": Preset(
        key="makak", name="Komediální vypravěč Makak",
        prompt="Přátelský komediální vypravěč Makak (ilustrovaný avatar opičky), hravá scénka s jasnou pointou.",
        negative_prompt="děsivý nebo realistický primát, násilí, nečitelný text, watermark",
        aspect_ratio="9:16", frames=60, fps=12, cfg=7.5, narrator="makak", script_mode="auto", avatar=True,
    ),
    "cinematic": Preset(
        key="cinematic", name="Filmový teaser",
        prompt="Atmosférický filmový teaser, dramatické světlo, pomalý vizuální vývoj a silný závěrečný obraz.",
        negative_prompt="trhaný pohyb, přepálená světla, deformace, náhodný text, watermark",
        aspect_ratio="16:9", frames=72, fps=12, cfg=6.5, narrator="voiceover", script_mode="auto",
    ),
    "product": Preset(
        key="product", name="Produktový spot",
        prompt="Čistá produktová prezentace, produkt v centru, elegantní světlo, jednoduché pozadí a jasná výhoda.",
        negative_prompt="nepořádek, rušivé logo, deformovaný produkt, nečitelný text, watermark",
        aspect_ratio="16:9", frames=48, fps=12, cfg=6.0, narrator="voiceover", script_mode="auto",
    ),
    "story": Preset(
        key="story", name="Mini příběh",
        prompt="Krátký příběh se začátkem, drobným konfliktem a uspokojivým rozuzlením; přívětivá nálada.",
        negative_prompt="nelogická změna scény, příliš mnoho postav, rozmazání, watermark",
        aspect_ratio="9:16", frames=72, fps=12, cfg=7.0, narrator="voiceover", script_mode="auto",
    ),
    "travel": Preset(
        key="travel", name="Cestovní pohlednice",
        prompt="Poutavá cestovní pohlednice, malebná destinace, přirozené světlo, klidný a optimistický tón.",
        negative_prompt="turistický dav, přepálené barvy, roztřesený obraz, nečitelný text, watermark",
        aspect_ratio="16:9", frames=60, fps=12, cfg=6.5, narrator="voiceover", script_mode="auto",
    ),
}


def get_preset(key: str) -> Preset:
    """Return a preset by stable key, raising a useful error for invalid values."""
    try:
        return PRESETS[key]
    except KeyError as exc:
        raise ValueError(f"Neznámá šablona: {key}") from exc

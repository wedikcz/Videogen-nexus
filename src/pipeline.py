"""CPU-only, deterministic caption-video pipeline with no model/GPU requirement.

This renderer is intentionally transparent: it creates a stylized storyboard clip,
not a claim of diffusion-based or photorealistic video generation.
"""

from __future__ import annotations

import gc
import json
import os
import random
import shutil
import subprocess
import tempfile
import time
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Callable

from PIL import Image, ImageDraw, ImageEnhance, ImageFont, ImageOps

from .presets import Preset, get_preset
from .storage import OUTPUT_DIR

ProgressCallback = Callable[[float, str], None]
ALLOWED_ASPECTS = {"9:16": (540, 960), "16:9": (960, 540), "1:1": (720, 720)}
MAX_PROMPT_CHARS = 2_000


@dataclass(frozen=True)
class GenerationResult:
    video_path: str
    script: str
    telemetry: dict[str, object]


def _clamp_int(value: object, label: str, minimum: int, maximum: int) -> int:
    try:
        parsed = int(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{label}: zadejte celé číslo.") from exc
    if not minimum <= parsed <= maximum:
        raise ValueError(f"{label}: povolený rozsah je {minimum}–{maximum}.")
    return parsed


def _seed_value(seed: object) -> int:
    try:
        parsed = int(seed)
    except (TypeError, ValueError) as exc:
        raise ValueError("Seed musí být celé číslo (−1 znamená náhodný).") from exc
    if parsed == -1:
        return random.SystemRandom().randint(0, 2**31 - 1)
    if not 0 <= parsed <= 2**31 - 1:
        raise ValueError("Seed musí být −1 nebo číslo od 0 do 2 147 483 647.")
    return parsed


def _font(size: int, bold: bool = False) -> ImageFont.ImageFont:
    candidates = (
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf",
    )
    for candidate in candidates:
        if Path(candidate).is_file():
            return ImageFont.truetype(candidate, size=size)
    return ImageFont.load_default()


def _script_for(preset: Preset, prompt: str, narrator: str, manual_script: str) -> str:
    if manual_script.strip():
        return manual_script.strip()[:2_000]
    subject = prompt.strip().split(".", 1)[0].strip(" ,;:")[:120]
    if not subject:
        subject = "Dnešní nápad"
    if narrator == "makak" or preset.avatar:
        lines = [f"Hele, Makak objevil: {subject.lower()}!", "Všechno šlo podle plánu… skoro.", "A přesně tak vznikají ty nejlepší příběhy. 🙈"]
    elif preset.key == "viral_meme":
        lines = [f"POV: {subject}", "Já: to bude rychlovka.", "O pět minut později: pořád tady. 😂"]
    elif narrator == "none":
        lines = [subject, "Malý okamžik. Velká nálada.", "Vytvořeno ve VideoGen Nexus."]
    else:
        lines = [f"Představte si: {subject}.", "Každý okamžik přináší nové překvapení.", "Tohle je příběh, který stojí za sdílení."]
    return "\n".join(lines)


def _wrap_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.ImageFont, max_width: int) -> list[str]:
    words, lines, current = text.split(), [], ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and draw.textbbox((0, 0), candidate, font=font)[2] > max_width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines or [""]


def _draw_makak(draw: ImageDraw.ImageDraw, width: int, height: int) -> None:
    """Draw a small, original cartoon monkey avatar without external assets."""
    x, y, radius = width - 82, height - 90, 37
    draw.ellipse((x-radius-20, y-radius-12, x-radius+5, y-radius+14), fill="#9a5b32", outline="#fff0c9", width=3)
    draw.ellipse((x+radius-5, y-radius-12, x+radius+20, y-radius+14), fill="#9a5b32", outline="#fff0c9", width=3)
    draw.ellipse((x-radius, y-radius, x+radius, y+radius), fill="#b87543", outline="#fff0c9", width=3)
    draw.ellipse((x-22, y-8, x+22, y+25), fill="#f2d2a4")
    draw.ellipse((x-15, y-5, x-8, y+3), fill="#20140f")
    draw.ellipse((x+8, y-5, x+15, y+3), fill="#20140f")
    draw.ellipse((x-4, y+8, x+4, y+14), fill="#20140f")
    draw.arc((x-10, y+8, x+10, y+23), 0, 180, fill="#6d2e23", width=2)


def _load_background(image_path: str | None, size: tuple[int, int]) -> Image.Image | None:
    if not image_path:
        return None
    path = Path(image_path)
    if not path.is_file():
        raise ValueError("Vstupní obrázek nebyl nalezen; nahrajte jej znovu.")
    try:
        with Image.open(path) as source:
            source = ImageOps.exif_transpose(source).convert("RGB")
            source.thumbnail((4096, 4096))
            return ImageOps.fit(source, size, method=Image.Resampling.LANCZOS)
    except (OSError, Image.DecompressionBombError) as exc:
        raise ValueError("Obrázek nelze přečíst nebo je příliš velký.") from exc


def _frame(size: tuple[int, int], background: Image.Image | None, rng: random.Random, caption: str, index: int, total: int, avatar: bool) -> Image.Image:
    width, height = size
    if background is not None:
        image = ImageEnhance.Brightness(background).enhance(0.82 + 0.08 * ((index % 12) / 11))
    else:
        top = (18 + rng.randrange(24), 34 + rng.randrange(30), 72 + rng.randrange(35))
        bottom = (116 + rng.randrange(40), 54 + rng.randrange(55), 111 + rng.randrange(55))
        image = Image.new("RGB", size)
        pixels = image.load()
        for py in range(height):
            mix = py / max(height - 1, 1)
            color = tuple(int(a * (1-mix) + b * mix) for a, b in zip(top, bottom))
            for px in range(width):
                pixels[px, py] = color
    draw = ImageDraw.Draw(image, "RGBA")
    # Subtle progress line makes the still-image storyboard feel animated.
    draw.rectangle((0, height - 9, int(width * (index + 1) / total), height), fill=(255, 206, 93, 220))
    panel_top = int(height * 0.29)
    panel_bottom = int(height * 0.72)
    draw.rounded_rectangle((int(width*.07), panel_top, int(width*.93), panel_bottom), radius=24, fill=(8, 12, 24, 160), outline=(255,255,255,80), width=2)
    font = _font(max(24, int(min(width, height) * 0.055)), bold=True)
    lines = _wrap_text(draw, caption, font, int(width * .78))
    line_height = max(font.getbbox("Ag")[3] - font.getbbox("Ag")[1] + 12, 34)
    block_height = line_height * len(lines)
    y = (panel_top + panel_bottom - block_height) // 2
    for line in lines:
        box = draw.textbbox((0, 0), line, font=font, stroke_width=2)
        x = (width - (box[2] - box[0])) // 2
        draw.text((x, y), line, font=font, fill=(255,255,255,255), stroke_width=2, stroke_fill=(0,0,0,230))
        y += line_height
    if avatar:
        _draw_makak(draw, width, height)
    return image.convert("RGB")


def generate_video(
    *, preset_key: str, prompt: str, negative_prompt: str, aspect_ratio: str,
    frames: int, fps: int, cfg: float, seed: object, narrator: str,
    manual_script: str, image_path: str | None = None,
    progress: ProgressCallback | None = None,
) -> GenerationResult:
    """Render a captioned MP4 and always clean its isolated working directory."""
    started = time.monotonic()
    preset = get_preset(preset_key)
    clean_prompt = str(prompt or "").strip()
    clean_negative = str(negative_prompt or "").strip()
    if not clean_prompt:
        raise ValueError("Prompt nesmí být prázdný.")
    if len(clean_prompt) > MAX_PROMPT_CHARS or len(clean_negative) > MAX_PROMPT_CHARS:
        raise ValueError(f"Prompt může mít nejvýše {MAX_PROMPT_CHARS} znaků.")
    if aspect_ratio not in ALLOWED_ASPECTS:
        raise ValueError("Nepodporovaný poměr stran.")
    frames = _clamp_int(frames, "Počet snímků", 12, 120)
    fps = _clamp_int(fps, "FPS", 6, 30)
    try:
        cfg = float(cfg)
    except (TypeError, ValueError) as exc:
        raise ValueError("CFG musí být číslo v rozsahu 1–20.") from exc
    if not 1 <= cfg <= 20:
        raise ValueError("CFG musí být v rozsahu 1–20.")
    if narrator not in {"none", "voiceover", "makak"}:
        raise ValueError("Neplatný režim vypravěče.")
    actual_seed = _seed_value(seed)
    script = _script_for(preset, clean_prompt, narrator, str(manual_script or ""))
    size = ALLOWED_ASPECTS[aspect_ratio]
    background = _load_background(image_path, size)
    rng = random.Random(actual_seed)
    output_path = OUTPUT_DIR / f"clip-{uuid.uuid4().hex}.mp4"
    frame_count = frames
    lines = [line.strip() for line in script.splitlines() if line.strip()] or [clean_prompt]

    if progress:
        progress(0.02, "Příprava izolovaného renderu")
    try:
        with tempfile.TemporaryDirectory(prefix="videogen-request-") as temporary:
            workdir = Path(temporary)
            for index in range(frame_count):
                sentence = lines[min(len(lines)-1, index * len(lines) // frame_count)]
                visual = _frame(size, background, rng, sentence, index, frame_count, narrator == "makak" or preset.avatar)
                visual.save(workdir / f"frame_{index:05d}.png", format="PNG", optimize=True)
                if progress and (index % max(1, frame_count // 10) == 0 or index + 1 == frame_count):
                    progress(0.05 + 0.70 * (index + 1) / frame_count, f"Tvorba snímků {index + 1}/{frame_count}")
            ffmpeg = shutil.which(os.environ.get("FFMPEG_BINARY", "ffmpeg"))
            if not ffmpeg:
                raise RuntimeError("FFmpeg není dostupný. Nainstalujte ffmpeg nebo spusťte aplikaci přes přiložený Dockerfile.")
            command = [ffmpeg, "-hide_banner", "-loglevel", "error", "-y", "-framerate", str(fps), "-i", str(workdir / "frame_%05d.png"), "-frames:v", str(frame_count), "-c:v", "libx264", "-preset", "ultrafast", "-crf", "24", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(output_path)]
            result = subprocess.run(command, capture_output=True, text=True, timeout=180, check=False)
            if result.returncode != 0:
                raise RuntimeError(f"FFmpeg selhal: {(result.stderr or 'neznámá chyba').strip()[-600:]}")
        if not output_path.is_file() or output_path.stat().st_size == 0:
            raise RuntimeError("Render nedodal žádný video soubor.")
        if progress:
            progress(0.92, "Dokončování telemetrie")
        telemetry: dict[str, object] = {
            "status": "ok", "renderer": "CPU storyboard (bez externího modelu)",
            "preset": preset.name, "seed": actual_seed,
            "parameters": {"aspect_ratio": aspect_ratio, "frames": frame_count, "fps": fps, "cfg": cfg, "negative_prompt": clean_negative},
            "duration_seconds": round(frame_count / fps, 2),
            "elapsed_seconds": round(time.monotonic() - started, 3),
            "video_bytes": output_path.stat().st_size,
            "created_at": datetime.now(timezone.utc).isoformat(),
        }
        if progress:
            progress(1.0, "Hotovo")
        return GenerationResult(str(output_path), script, telemetry)
    except Exception:
        output_path.unlink(missing_ok=True)
        raise
    finally:
        background = None
        gc.collect()
        try:
            import torch  # type: ignore[import-not-found]
            if torch.cuda.is_available():
                torch.cuda.empty_cache()
        except ImportError:
            pass
        except RuntimeError as exc:
            # GPU cache cleanup is optional; report an actual cleanup failure to logs.
            print(f"Volitelné uvolnění CUDA cache selhalo: {exc}")


def preset_defaults(key: str) -> dict[str, object]:
    """JSON-serializable UI defaults, useful to tests and integrations."""
    return asdict(get_preset(key))

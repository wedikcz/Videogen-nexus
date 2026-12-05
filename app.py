"""Gradio UI for the VideoGen Nexus offline storyboard renderer."""

from __future__ import annotations

import os
import time
from typing import Any

import gradio as gr

from src.pipeline import generate_video
from src.presets import PRESETS, get_preset
from src.storage import clear_history, prune_history

PRESET_CHOICES = [(preset.name, key) for key, preset in PRESETS.items()]


def apply_preset(key: str) -> tuple[Any, ...]:
    preset = get_preset(key)
    return (preset.prompt, preset.negative_prompt, preset.aspect_ratio, preset.frames,
            preset.fps, preset.cfg, preset.narrator, preset.script_mode)


def generate(
    preset_key: str, prompt: str, negative_prompt: str, image: str | None,
    narrator: str, script_mode: str, manual_script: str, aspect_ratio: str,
    frames: int, fps: int, cfg: float, seed: int | float,
    history: list[dict[str, object]] | None, progress: gr.Progress = gr.Progress(),
) -> tuple[str, str, dict[str, object], list[dict[str, object]], list[dict[str, object]]]:
    previous = list(history or [])
    started = time.monotonic()
    try:
        result = generate_video(
            preset_key=preset_key, prompt=prompt, negative_prompt=negative_prompt,
            aspect_ratio=aspect_ratio, frames=frames, fps=fps, cfg=cfg, seed=seed,
            narrator=narrator, manual_script=manual_script if script_mode == "manual" else "",
            image_path=image, progress=lambda value, message: progress(value, desc=message),
        )
        record = {
            "video": result.video_path, "preset": get_preset(preset_key).name,
            "seed": result.telemetry["seed"], "created_at": result.telemetry["created_at"],
            "script": result.script,
        }
        updated = prune_history(previous + [record])
        telemetry = dict(result.telemetry)
        telemetry["request_elapsed_seconds"] = round(time.monotonic() - started, 3)
        return result.video_path, result.script, telemetry, updated, updated
    except gr.Error:
        raise
    except (ValueError, RuntimeError, OSError) as exc:
        raise gr.Error(str(exc)) from exc
    except Exception as exc:
        # Do not expose stack traces or environment values in the public interface.
        print(f"Neočekávaná chyba generování: {type(exc).__name__}: {exc}")
        raise gr.Error("Generování se nezdařilo. Zkontrolujte vstupy a zkuste to znovu.") from exc


def reset(history: list[dict[str, object]] | None) -> tuple[Any, ...]:
    clear_history(history)
    return None, "", {"status": "reset"}, [], []


with gr.Blocks(title="VideoGen Nexus · Studio", theme=gr.themes.Soft()) as demo:
    gr.Markdown(
        "# 🎬 VideoGen Nexus Studio\n"
        "Vytvoř krátký klip ze šablony, textu a volitelného obrázku. "
        "Renderer funguje lokálně na CPU a nevyžaduje API klíč ani GPU. "
        "Výstup je stylizovaný storyboard s titulky, nikoli generování difuzním video modelem."
    )
    session_history = gr.State([])
    with gr.Row():
        with gr.Column(scale=1):
            preset = gr.Dropdown(choices=PRESET_CHOICES, value="viral_meme", label="Chytrá šablona")
            prompt = gr.Textbox(label="Prompt / námět", lines=3, value=PRESETS["viral_meme"].prompt, max_lines=6)
            negative_prompt = gr.Textbox(label="Negativní prompt (uložen v nastavení renderu)", lines=2, value=PRESETS["viral_meme"].negative_prompt)
            image = gr.Image(label="Referenční obrázek (volitelné)", type="filepath", height=220)
            with gr.Row():
                narrator = gr.Dropdown(choices=[("Bez vypravěče", "none"), ("Voiceover text", "voiceover"), ("Makak 🐒", "makak")], value="voiceover", label="Vypravěč")
                script_mode = gr.Radio(choices=[("Automatický", "auto"), ("Vlastní skript", "manual")], value="auto", label="Režim skriptu")
            manual_script = gr.Textbox(label="Skript / popisek (při ručním režimu)", lines=3, placeholder="Jedna věta na řádek; prázdné pole použije automatický skript.")
            with gr.Accordion("Parametry renderu", open=True):
                with gr.Row():
                    aspect_ratio = gr.Dropdown(choices=["9:16", "16:9", "1:1"], value="9:16", label="Poměr stran")
                    seed = gr.Number(value=-1, precision=0, label="Seed (−1 = náhodný)")
                with gr.Row():
                    frames = gr.Slider(12, 120, value=48, step=1, label="Počet snímků")
                    fps = gr.Slider(6, 30, value=12, step=1, label="FPS")
                cfg = gr.Slider(1, 20, value=7, step=0.5, label="CFG / guidance (uloženo v telemetrii)")
            with gr.Row():
                run_button = gr.Button("✨ Vytvořit klip", variant="primary")
                reset_button = gr.Button("Resetovat relaci")
        with gr.Column(scale=1):
            video = gr.Video(label="Výsledné video", format="mp4", autoplay=False)
            script_output = gr.Textbox(label="Vygenerovaný skript / popisek", lines=4, interactive=False)
            telemetry = gr.JSON(label="Telemetrie běhu")
            history_output = gr.JSON(label="Historie výstupů v této relaci")

    preset.change(
        apply_preset,
        inputs=[preset],
        outputs=[prompt, negative_prompt, aspect_ratio, frames, fps, cfg, narrator, script_mode],
    )
    run_button.click(
        generate,
        inputs=[preset, prompt, negative_prompt, image, narrator, script_mode, manual_script,
                aspect_ratio, frames, fps, cfg, seed, session_history],
        outputs=[video, script_output, telemetry, history_output, session_history],
        concurrency_limit=1,
    )
    reset_button.click(
        reset, inputs=[session_history],
        outputs=[video, script_output, telemetry, history_output, session_history],
        concurrency_limit=1,
    )

demo.queue(default_concurrency_limit=1, max_size=12)

if __name__ == "__main__":
    demo.launch(server_name="0.0.0.0", server_port=int(os.environ.get("PORT", "7860")))

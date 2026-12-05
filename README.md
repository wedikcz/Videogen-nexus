---
title: VideoGen Nexus Studio
description: Offline CPU storyboard video generator with six editable templates.
sdk: docker
app_port: 7860
---

# VideoGen Nexus · Studio

Česká Gradio aplikace pro tvorbu krátkých MP4 storyboardů. Šest šablon zahrnuje virální meme klip a komediálního vypravěče Makaka s originálně vykresleným avatarem opičky.

## Co aplikace skutečně dělá

Aplikace funguje bez GPU, API klíče a externího modelu. Lokální renderer vytvoří grafické snímky s titulky a spojí je do MP4 pomocí FFmpeg. **Nejde o generování videa difuzním modelem**; prompt řídí lokální skript, kontext a popisek. Parametr CFG je uchován v telemetrii pro kompatibilitu receptů, ale tento renderer jej nepoužívá k řízení modelu.

## Spuštění lokálně

Vyžaduje Python 3.11+ a FFmpeg v PATH.

```bash
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
python app.py
```

Aplikace bude dostupná na `http://localhost:7860`. Alternativně lze použít `docker build -t videogen-nexus . && docker run --rm -p 7860:7860 videogen-nexus`.

## Šablony

- Virový meme klip
- Komediální vypravěč Makak 🐒
- Filmový teaser
- Produktový spot
- Mini příběh
- Cestovní pohlednice

Prompt, negativní prompt, poměr stran, FPS, počet snímků, CFG, vypravěč i skript lze upravit. Seed `-1` zvolí náhodnou hodnotu; skutečně použitý seed je uveden v telemetrii. Generování běží v izolovaném dočasném adresáři, který se po dokončení odstraní; výsledky zůstávají dostupné v historii relace až do resetu/omezení historie.

## Hugging Face Space

Vytvořte Space s SDK **Docker** a nahrajte obsah této větve, případně přidejte remote k již vytvořenému Space:

```bash
git remote add space https://huggingface.co/spaces/<namespace>/<space_name>
git push space feat/gradio-hf-space-app:main
```

Přihlaste se pomocí Hugging Face CLI před pushnutím (`hf auth login`). Nahraďte oba zástupné údaje skutečným namespace a názvem Space. Tato aplikace žádné runtime Secrets nepotřebuje. Token nikdy nevkládejte do URL, souboru ani commitu; použijte přihlašovací nástroj Hugging Face. Build očekává dostupný Docker runtime Space.

## Testy

```bash
python -m pytest -q
```

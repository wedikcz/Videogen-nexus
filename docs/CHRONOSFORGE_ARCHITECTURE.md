# ChronosForge Engine: World-Model Driven AI Video Generation Platform

> **Nativní subsystém VideoNexus EDC**  
> Konkurenční architektura pro Runway Gen-3, Kling 1.5, Veo 3, OpenAI Sora, Pika 2.0 a Krea.

---

## 1. Executive Summary & Architektonický princip
ChronosForge řeší zásadní slabinu současných generátorů videa (Runway, Kling, Veo): **ztrátu kontextu a fyzikální halucinace mezi střihy**. 

Místo prostého generování izolovaných klipů z textových promptů staví ChronosForge na **světovém modelu (World Model)**:
1. **Persistentní Kánon:** Svět má pevně definované lokace, fyzikální gravitační pravidla, světelné spektrum a historickou osu.
2. **Konzistence Postav (Character Bible):** Postavy mají zamčené facial landmarks, seed kotvy, strukturu oblečení a voice print.
3. **Multi-Agentní Štáb (10 rolí):** Director, Producer, Storyboarder, Consistency Keeper, Camera, Voice, Editor, World Keeper, Character Keeper, Writer.
4. **Multi-Provider GPU Orchestrace:** Dynamické přepínání mezi WAN 2.2 (8K vizuál), HunyuanVideo (synchronní dabing), CogVideoX, ComfyUI a nativním ChronosModel.

---

## 2. Technologický Stack
- **Frontend:** Next.js / React 19, TypeScript, Tailwind CSS v4, Lucide Icons, WebSocket & SSE realtime gateway.
- **Backend Gateway:** Node.js Express server (`server.ts`) s WebSocket broadcastem a proxy do GPU clusteru.
- **High-Throughput Backend:** Python 3.13, FastAPI, SQLAlchemy 2.0 (asyncpg), Alembic, Pydantic v2.
- **Databáze & Vektorová paměť:** PostgreSQL 16 + `pgvector` (1536 dimenzí, HNSW kosinový index).
- **Distribuovaná fronta:** Redis 7 + Redis Streams s Consumer Groups pro GPU nody.
- **Object Storage:** MinIO / AWS S3 kompatibilní úložiště pro bezeztrátové ProRes a MP4 rendery.
- **Observabilita:** Prometheus metriky, OpenTelemetry tracing, Grafana dashboardy a Sentry error tracking.

---

## 3. Matice Video Engine Providerů

| Provider | Typické Využití | Rozlišení / FPS | VRAM Špička | Výhoda oproti konkurenci |
| :--- | :--- | :--- | :--- | :--- |
| **WAN 2.2** | Hlavní kinematografické záběry | 1080x1920 (9:16) @ 60fps | 18.4 GB | Přirozená optická difuze a kinetická ostrost |
| **HunyuanVideo** | Mluvící hlavy a dabing na rty | 1080x1920 (9:16) @ 60fps | 14.2 GB | Špičková artikulace českých replik |
| **CogVideoX** | Rychlé akční sekvence | 1080p @ 30fps | 11.5 GB | Sub-sekundový náběh první iterace |
| **ComfyUI / LoRA** | Specifické umělecké styly | Variabilní | 12.0 GB | Podpora vlastních LoRA profilů (vystřihovánky) |
| **ChronosModel** | Latentní kontinuita světa | 4K @ 60fps | 24.0 GB | 100% zachování polohy rekvizit mezi záběry |

---

## 4. Multi-Agentní Kooperace
Před odesláním úlohy do GPU inferenční fronty proběhne koordinace agentů:
1. **Writer:** Zkomprimuje dialog o 15 % pro rychlý dabing na rty v prvních 2 sekundách.
2. **Storyboarder:** Nastaví kamerovou trajektorii (např. kinetic dolly-in f/2.0).
3. **Consistency Keeper:** Zkontroluje embedding obličeje a přítomnost žluté lampičky v záběru.
4. **Director:** Schválí dramatický paradox a soulad s pravidly YouTube Partner Program (YPP) 2025–2027.
5. **Producer:** Přidělí úlohu optimálnímu uzlu v GPU clusteru (H100 SXM5 / RTX 4090).

---

## 5. Spuštění a Vývoj
### Lokální vývoj (Integrované Studio):
```bash
npm run dev
# Běží na http://localhost:3000 s okamžitým přístupem k záložce ChronosForge
```

### Produkční kontejnerizace (Docker Compose):
```bash
docker-compose up -d --build
# Spustí Postgres (pgvector), Redis, MinIO, FastAPI Backend a VideoNexus Frontend
```

### Kubernetes nasazení:
```bash
kubectl apply -f k8s/chronosforge-k8s.yaml
```

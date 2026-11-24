# ChronosForge Engine — Kompletní Uživatelský a Architektonický Manuál

Tento manuál slouží jako kompletní průvodce platformou **ChronosForge Engine** v rámci ekosystému **VideoNexus EDC** pro začínající tvůrce i pokročilé systémové architekty.

---

## 1. Úvod do ChronosForge
ChronosForge je špičková platforma pro generování a správu AI videí řízená světovými modely (World Model Driven AI Video Generation), srovnatelná s řešeními jako Runway Gen-3, Kling, Google Veo, Sora, Pika a Krea.

### Klíčové pilíře:
- **World Engine**: Sleduje kánon, lokace, lore, objekty a vztahy napříč vesmírem příběhu s využitím vektorové sémantické paměti (`pgvector` / kosinusová podobnost).
- **Character Engine**: Zajišťuje absolutní konzistenci tváří, outfitů, hlasů a traitów postav.
- **Scene & Story Engine**: Automaticky rozkládá scénář na akty, subscény, storyboardy, úhly kamery a časové osy.
- **Multi-Agent Orchestration**: 7 specializovaných AI agentů (World Keeper, Character Keeper, Writer, Storyboarder, Camera Specialist, Consistency Keeper, Producer) spolupracuje na každém záběru.
- **Reasoning Trace Inspector**: Odhaluje interní myšlenkové pochody (Chain of Thought), rationale, ověřené kotevní body (anchors) a metriky důvěry pro každý krok agentů.
- **Video Player s přepínačem zdrojů**: Plynule přepíná mezi vysoce kvalitním master videem (HQ MP4/WebM) a nízkovitratovým náhledem (Draft preview) pro bleskový střih.
- **Asynchronní Real-time API Gateway**: Zajišťuje bezpečné a robustní asynchronní zpracování úloh, circuit breakers, fallbacky modelů a WebSocket streaming.

---

## 2. Průvodce pro Začátečníky (Jak začít za 5 minut)

1. **Otevření ChronosForge v aplikaci**:
   - V horní liště VideoNexus přepněte do záložky **ChronosForge Studio**.
2. **Výběr nebo vytvoření projektu**:
   - V levém bočním panelu zvolte existující projekt (např. *Makak Prime v Neo-Prague*) nebo vytvořte nový projekt v konkrétní složce s vybranou šablonou (např. *Cinematic Sci-Fi Trailer* nebo *YouTube YPP Short*).
3. **Autonomní Pipeline (AI Agenti v akci)**:
   - Přejděte na záložku **AI Agenti / Pipeline**.
   - Do vstupního pole zadejte své zadání (např. *"Vytvoř 4sekundový úvodní záběr detektiva v neonovém dešti"*).
   - Zaškrtněte možnost **Odeslat do GPU renderovací fronty**.
   - Klikněte na **Spustit 7-stupňovou autonomní pipeline**.
   - Sledujte reálný postup a okamžitý přechod do renderovací fronty.
4. **Inspekce myšlenkových stop (Reasoning Trace)**:
   - Po dokončení pipeline přepněte na záložku **Reasoning Trace Inspector**.
   - Zde uvidíte detailní log každého agenta, jeho vnitřní myšlenku (thought), rozhodnutí, ověřená pravidla kánonu a úpravy pracovní paměti.
5. **Přehrávání a přepínání kvality videa**:
   - V záložce **Storyboard & Render** nebo **Video Player** spusťte vygenerované video.
   - Pomocí přepínače **HQ Master / Draft Preview** okamžitě přepínejte mezi plným rozlišením a bleskovým náhledem.

---

## 3. Průvodce pro Pokročilé Architekty (High-Signal & Production)

### A. Vektorová paměť a World Graph (`MemoryExplorer`)
- Využívá kosinusovou podobnost a sémantické vyhledávání nad lore, entitami a pravidly kánonu.
- Umožňuje uzlovou vizualizaci vztahů mezi postavami, lokacemi a historickými událostmi.

### B. Asynchronní API Gateway & Model Router (`/api/gateway/*`)
- Podporuje multi-model routing (Wan 2.2, HunyuanVideo, CogVideoX, Flux, LTX 2.5, Gemini 2.5 Flash / Pro).
- Obsahuje automatický Circuit Breaker (při chybách 429 / výpadku automaticky přepíná na lokální resilietní fallback modely).
- Všechny požadavky jsou idempotentní (unikátní `runId`) a běží asynchronně přes Redis Streams / lokální frontu s persistencí do `.data/chronos.json`.

### C. YPP 2025-2027 Kompliance & Bezpečnost
- Integrovaný YPP auditor automaticky skenuje výstupy na zakázaná AI tvrzení (medicínské, finanční, dezinformační).
- Zajišťuje bezpečný komerční provoz a plnou kánonovou integritu.

---

## 4. Architektonické schéma modulů
- **Frontend**: React 19 + TypeScript + Tailwind CSS + Lucide Icons + Zustand / TanStack Query.
- **Backend / Gateway**: Express API server s nativními WS / REST endpointy (`/api/chronos/*`, `/api/gateway/*`, `/ws/gateway`).
- **Storage**: Lokální sémantické úložiště s podporou S3 / MinIO a lokálních souborů.

*Tento manuál je plně platný pro aktuální produkční build ChronosForge v. 4.0.0.*

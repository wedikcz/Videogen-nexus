import type {
  BatchJobItem,
  FormatSpec,
  FocusModeId,
  LanguageCode,
  SourceItem,
  StudioProject,
  TemplateId,
  TemplateSpec,
  UsageEstimate,
  VideoFormatId,
  VisualStyleId,
  VisualStyleSpec,
  WedikczPipelineJson,
  YppComplianceReport,
} from '../types/studio';

export const LANGUAGES: Array<{ code: LanguageCode; label: string }> = [
  { code: 'cs', label: 'Čeština (výchozí)' },
  { code: 'sk', label: 'Slovenčina' },
  { code: 'en', label: 'English' },
  { code: 'de', label: 'Deutsch' },
];

export const FORMAT_SPECS: Record<VideoFormatId, FormatSpec> = {
  kratky: {
    id: 'kratky',
    label: 'Krátký',
    badge: 'Novinka!',
    durationRange: '45–60 s (nebo 18–22 s MadLipz)',
    targetDurationSec: 20,
    aspectRatio: '9:16',
    description: '9:16 · Vertikální Shorts / Reels · Okamžitý hook do 2 s a smyčkový konec',
    baseTokens: 1650,
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    durationRange: '3–5 min',
    targetDurationSec: 240,
    aspectRatio: '9:16 / 16:9',
    description: '9:16 nebo 16:9 · Dynamický příběh s pattern-interrupt střihy každých 12–15 s',
    baseTokens: 3200,
  },
  large: {
    id: 'large',
    label: 'Large',
    durationRange: '8–15+ min',
    targetDurationSec: 600,
    aspectRatio: '16:9',
    description: '16:9 · Hluboký rozbor, kapitoly, technické diagramy a retenční oblouk',
    baseTokens: 5800,
  },
  vysvetleni: {
    id: 'vysvetleni',
    label: 'Vysvětlení',
    durationRange: '6–10 min',
    targetDurationSec: 420,
    aspectRatio: '16:9',
    description: '16:9 · Strukturovaný přehled všech připojených zdrojů s citací faktů',
    baseTokens: 4400,
  },
};

export const VISUAL_STYLES: VisualStyleSpec[] = [
  {
    id: 'automaticky',
    label: 'Automatický',
    subtitle: 'Vybere optimální styl podle šablony',
    promptModifier: 'adaptive studio lighting, crisp focal depth, editorial composition',
    requiresSyntheticDisclosure: false,
    accentHex: '#3B82F6',
  },
  {
    id: 'vlastni',
    label: 'Vlastní',
    subtitle: 'Vlastní styl nebo LoRA profil',
    promptModifier: 'custom user LoRA reference aesthetic, locked palette',
    requiresSyntheticDisclosure: false,
    accentHex: '#8B5CF6',
  },
  {
    id: 'klasicky',
    label: 'Klasický',
    subtitle: 'Čistá dokumentární a studiová linka',
    promptModifier: 'clean editorial studio framing, subtle architectural depth, natural tungsten key light',
    requiresSyntheticDisclosure: false,
    accentHex: '#64748B',
  },
  {
    id: 'tabule',
    label: 'Tabule',
    subtitle: 'Schémata a kresba na tmavé tabuli',
    promptModifier: 'chalkboard and dark matte slate technical diagram, crisp hand-drawn white and amber annotations',
    requiresSyntheticDisclosure: false,
    accentHex: '#10B981',
  },
  {
    id: 'starodavny',
    label: 'Starodávný',
    subtitle: 'Rytina, pergamen a teplý sépiový tón',
    promptModifier: 'vintage 19th century copperplate etching, warm parchment grain, dramatic chiaroscuro',
    requiresSyntheticDisclosure: false,
    accentHex: '#D97706',
  },
  {
    id: 'vystrihovankovy',
    label: 'Vystřihovánkový',
    subtitle: 'Hmatatelný vrstvený papír a stíny',
    promptModifier: 'tactile layered paper cutout diorama, physical deckled edges, studio overhead shadow depth',
    requiresSyntheticDisclosure: false,
    accentHex: '#F59E0B',
  },
  {
    id: 'akvarel',
    label: 'Akvarel',
    subtitle: 'Jemný inkoust a akvarelové lazury',
    promptModifier: 'fine-liner ink and expressive watercolor wash on cold-press cotton paper',
    requiresSyntheticDisclosure: false,
    accentHex: '#0EA5E9',
  },
  {
    id: 'anime',
    label: 'Anime',
    subtitle: 'Expresivní cel-shading a akční kamera',
    promptModifier: 'high-contrast cel-shaded anime keyframe, dynamic Dutch angle, expressive speed lines',
    requiresSyntheticDisclosure: false,
    accentHex: '#EC4899',
  },
  {
    id: 'retro_tisk',
    label: 'Retro tisk',
    subtitle: 'Rizografický polotón a linoryt',
    promptModifier: 'mid-century European risograph print, tactile halftone grain, Prussian blue and ochre ink',
    requiresSyntheticDisclosure: false,
    accentHex: '#14B8A6',
  },
  {
    id: 'kawaii',
    label: 'Kawaii',
    subtitle: 'Stylizovaná maskotová animace pro Shorts',
    promptModifier: 'bold stylized mascot illustration, clean thick outlines, expressive reaction face',
    requiresSyntheticDisclosure: false,
    accentHex: '#F43F5E',
  },
];

export const TEMPLATES: TemplateSpec[] = [
  {
    id: 'komercni_makak',
    order: 1,
    title: 'Komerční Makak',
    persona: 'Stálý avatar opičky Makak: bystrý, drzý a ironický glosátor tech trendů a internetových absurdit.',
    dramaturgy: 'Hook do 2–3 s (ostrý paradox), setup → build-up → punchline, každých 12–15 s pattern interrupt (zoom, reakční grimasa).',
    recommendedFormat: 'kratky',
    recommendedStyle: 'vystrihovankovy',
    yppNote: 'Pevná Character Bible opičky + originální autorský scénář; u stylizované animace stačí disclosure v popisu.',
    characterBible: {
      id: 'cb_makak',
      name: 'Komerční Makak',
      avatarKey: 'makak',
      voicePersona: 'Suchý, sebevědomý český ironik s rychlými nástupy a mikro-pauzou před pointou.',
      props: ['kulaté brýle', 'studiová sluchátka', 'hrnek s nápisem PROD', 'laserové ukazovátko'],
      colorPalette: ['#0F172A', '#F59E0B', '#3B82F6', '#F8FAFC'],
      continuityLock: 'Makak vždy sedí za kompaktním dřevěným stolem se žlutou lampičkou a drží rekvizitu podle tématu.',
    },
    sampleTopics: [
      'Proč AI startupy slibují AGI, ale nezvládnou rozlišit mezeru v JSONu',
      'Kolik stojí provoz lokálního LLM v Termuxu oproti cloudovému předplatnému',
      'Komerční Makak hodnotí 5 nejabsurdnějších gadgetů týdne',
    ],
    efficiencyBoosters: [
      'Pevný 1,5s vizuální hook se zoomem na brýle Makaka pro +28 % retenci v prvních 3 s.',
      'Předpřipravený SFX balíček (whoosh, papírové šustění, suché ticho) bez ruční synchronizace.',
      'Epizodická paměť automaticky blokuje opakované hlášky z posledních 10 epizod.',
      'Bezpečná zóna titulků nad spodním UI YouTube Shorts (vyvýšení o 220 px).',
      'Automatický export JSON pro wedikcz/video včetně metadat a připnutého komentáře.',
    ],
    continuationPlans: [
      'Série „Makak vs. Enterprise“: týdenní 20s MadLipz dabing korporátních prezentací.',
      'Spin-off „Makakova dílna“: Medium formát (4 min) rozebírající reálné GitHub repozitáře.',
      'Interaktivní ankety v připnutém komentáři určující téma příští epizody.',
      'Sdílená Character Bible s maskotem Vidlákem pro společný crossover speciál.',
      'Automatická A/B varianta titulku a prvních 2 sekund hooku před publikací.',
    ],
  },
  {
    id: 'vidlacky_pruvodce',
    order: 2,
    title: 'Vidlácko-humoreskní průvodce zvířaty',
    persona: 'Svérázný vypravěč se selským rozumem a humorným nářečím („Proč se bát / nebát zvířete“).',
    dramaturgy: 'Kontrast lidové nadsázky s tvrdými biologickými fakty; nečekaný pointový zvrat na konci.',
    recommendedFormat: 'medium',
    recommendedStyle: 'retro_tisk',
    yppNote: 'Zábavně-edukační přínos s ověřenými fakty; přísný zákaz vydávat AI postavu za lékaře či veterináře s diagnózou.',
    characterBible: {
      id: 'cb_vidlak',
      name: 'Vidlácký průvodce',
      avatarKey: 'vidlak',
      voicePersona: 'Klidný venkovský vypravěč s jemným moravsko-českým zabarvením a deadpan pointami.',
      props: ['tvídová bekovka', 'mosazná lucerna', 'odřený polní zápisník', 'termoska'],
      colorPalette: ['#1E293B', '#14B8A6', '#D97706', '#EFECE6'],
      continuityLock: 'Styl linorytu a polotónového tisku, zvíře je vždy zobrazeno s přehnanou encyklopedickou popiskou.',
    },
    sampleTopics: [
      'Proč se nebát jezevce, dokud mu nešlápnete na optický kabel',
      'Vydra vs. bobr: Kdo vám ve skutečnosti rozebral lávku za chalupou',
      'Káně lesní očima selského rozumu a terénní biologie',
    ],
    efficiencyBoosters: [
      'Automatické spárování lidové hlášky s ověřeným biologickým faktem ze zdrojů.',
      'Rytmická pauza 0,4 s před každým zvratem pro maximální komediální načasování.',
      'Přednastavený linorytový kontrast zajišťuje vysokou čitelnost i na malém mobilu.',
      'Vestavěná kontrola proti zdravotním a veterinárním diagnózám (YPP guardrail).',
      'Jednotná struktura „Mýtus vs. Realita vs. Pointa“ zkracuje psaní scénáře o 60 %.',
    ],
    continuationPlans: [
      'Měsíční cyklus „Encyklopedie českého lesa pro přežití víkendu“.',
      'Krátké 25s výstřižky „Jedna věta o zvířeti“ do YouTube Shorts z každého Medium dílu.',
      'Série srovnávacích duelů dvou zvířat v jednom prostředí.',
      'Napojení na audio TTS profil s důrazem na přirozené nářeční kadence.',
      'Komunitní soutěž o nejkurioznější zvířecí setkání diváků.',
    ],
  },
  {
    id: 'viral_meme_factory',
    order: 3,
    title: 'Virální Meme & Short-Form Factory',
    persona: 'Rychlopalný komentátor s memovou dikcí, ostrým kontrastem obrazu a hlasu a kinetickými titulky.',
    dramaturgy: 'Okamžitá pointa v prvních 2 s (0:00–0:02 Hook), rytmický střih na slabiky (SFX whoosh/pop), smyčkový konec navazující na 0:00.',
    recommendedFormat: 'kratky',
    recommendedStyle: 'kawaii',
    yppNote: 'Originální koláž a vlastní vtip místo recyklace cizích kompilací; povinné ztišení původního audia a reframe.',
    characterBible: {
      id: 'cb_ltx',
      name: 'MadLipz CZ Dabér (LTX 2.5)',
      avatarKey: 'ltx_2_5',
      voicePersona: 'Úsporný, expresivní český dabér s nulovou vatou (text o 15 % kratší než psaná věta).',
      props: ['kinetické titulky', 'reakční zoom', 'split-screen memová vložka'],
      colorPalette: ['#0B0E14', '#F43F5E', '#38BDF8', '#FFFFFF'],
      continuityLock: 'Tvrdý střih každé 2–3 sekundy, titulky max. 2 řádky v horní-střední bezpečné zóně.',
    },
    sampleTopics: [
      'Pondělní stand-up v IT, když produkce padla v neděli v noci',
      'Když klient řekne „to je jen jedno malé tlačítko navíc“',
      'Jak vypadá boj o poslední kus pečiva v supermarketu v 18:55',
    ],
    efficiencyBoosters: [
      'Generuje 5 různých komediálních úhlů (sarkasmus, doslovnost, byrokracie, trapas, vnitřní panika) a vybere TOP 3.',
      'Přísné 2–3s bloky na rty a střihy s přesným `pause_after_sec`.',
      'Automatický výpočet smyčkového můstku (`loop_bridge`), aby konec plynule přešel do první věty.',
      'Okamžitý export JSON pro `wedikcz/video` pipeline bez ručního přepisování.',
      'Hlídání délky titulků (<= 48 znaků na blok) pro okamžitou čitelnost v Shorts.',
    ],
    continuationPlans: [
      'Denní 18s dávka „MadLipz CZ Pracovní den“ s rotací 5 komediálních úhlů.',
      'Týdenní kompilace nejlepších smyček s autorským režijním komentářem (Medium 16:9).',
      'Testování retence prvních 2 sekund mezi dvěma alternativními variantami.',
      'Rozšíření epizodické paměti o reakce diváků z připnutých komentářů.',
      'Přímé napojení na `titancore_madlipz.ts` pro dávkové renderování.',
    ],
  },
  {
    id: 'chytre_parodie',
    order: 4,
    title: 'Chytré parodie a Tech satira',
    persona: 'Karikatura korporátního manažera nebo přemotivovaného vývojáře v absurdním minidramatu.',
    dramaturgy: 'Absurdní eskalace banální IT situace, deadpan načasování pauz a kontrast vážného tónu s nesmyslem.',
    recommendedFormat: 'medium',
    recommendedStyle: 'starodavny',
    yppNote: 'Satirický autorský komentář; automatické označení syntetického obsahu, pokud jsou použity fotorealistické lidské scény.',
    characterBible: {
      id: 'cb_wan',
      name: 'Architekt Absurdna (Wan 2.2)',
      avatarKey: 'wan_2_2',
      voicePersona: 'Naprosto klidný, zdvořilý korporátní hlas popisující totální katastrofu.',
      props: ['tabule s šipkami', 'přepálený PowerPoint', 'červený alert hrnek'],
      colorPalette: ['#111827', '#D97706', '#60A5FA', '#E2E8F0'],
      continuityLock: 'Vážná kompozice kontrastuje s nesmyslnými nápisy v pozadí.',
    },
    sampleTopics: [
      'Jak jsme nasadili 14 mikroslužeb pro zobrazení jednoho PDF',
      'Krizový meeting kvůli změně odstínu šedé o 1 %',
      'Onboarding nového vývojáře do kódu z roku 2014 bez dokumentace',
    ],
    efficiencyBoosters: [
      'Automatický detektor fotorealistických scén spouštějící štítek pro květnová pravidla 2026.',
      'Deadpan pauzování v prosodické vrstvě (`[pauza 0.5s]` před pointou).',
      'Kontrastní zvuková stopa: vážná orchestrální smyčka utnutá suchým kliknutím myši.',
      'Dialogové rozlišení postav (Manažer vs. Senior Dev) pro vícehlasý dabing.',
      'Okamžitý audit proti opakování korporátních klišé.',
    ],
    continuationPlans: [
      'Minisérie „Kronika českého sprintu“ (každé úterý 3min epizoda).',
      'Shorts výstřižky s nejlepšími deadpan replikami do 20 s.',
      'Speciál „Reverzní inženýrství absurdních požadavků“ ve spolupráci s šablonou 5.',
      'Vytvoření stálého korporátního slovníku v Souborové paměti.',
      'Přímá integrace diváckých historek z komentářů do nových scénářů.',
    ],
  },
  {
    id: 'expertni_panel',
    order: 5,
    title: 'Expertní panel & Reverzní inženýrství',
    persona: 'Tři kontrastní AI diskutující (Pragmatik, Skeptik, Bezpečnostní auditor) rozebírající primární zdroj.',
    dramaturgy: 'Analytická debata nad konkrétním repozitářem (např. wedikcz/video), architekturou či daty s citací zdrojů.',
    recommendedFormat: 'vysvetleni',
    recommendedStyle: 'klasicky',
    yppNote: 'Hloubkové rozbory primárních zdrojů místo povrchního přepisování cizích článků; vysoká vzdělávací hodnota.',
    characterBible: {
      id: 'cb_panel',
      name: 'Rada tří expertů',
      avatarKey: 'ltx_2_5',
      voicePersona: 'Dynamická výměna Pragmatika (věcný), Skeptika (otázky na náklady) a Auditora (YPP a bezpečnost).',
      props: ['schéma architektury', 'zvýrazněné úryvky kódu', 'tabulka nákladů'],
      colorPalette: ['#0B0E14', '#3B82F6', '#10B981', '#F59E0B'],
      continuityLock: 'Každý mluvčí má jasný vizuální štítek role a vlastní barevnou linku grafu.',
    },
    sampleTopics: [
      'Reverzní inženýrství wedikcz/video: od skriptu k YPP-safe renderu',
      'SLM vs LLM vs LRM: Jak směrovat modely a ušetřit 80 % nákladů',
      'Třívrstvá paměť agentů v praxi: Cache, Epizodická a Souborová vrstva',
    ],
    efficiencyBoosters: [
      'Využívá 95% slevu na cache kontextu při analýze zdrojů nad 4 096 tokenů.',
      'Přímé zapojení Thinking Mode (`ThinkingLevel.HIGH`) pro hluboký architektonický audit.',
      'Automatické generování kapitol a citací přímo z připojených repozitářů.',
      'Střídání hlasů snižuje monotónnost u videí nad 8 minut.',
      'Každé tvrzení je vázáno na připojený zdroj (zero-hallucination guardrail).',
    ],
    continuationPlans: [
      'Týdenní „Code & Architecture Teardown“ oblíbených open-source nástrojů.',
      'Vydání stručného 60s shrnutí z každého 10min rozboru pro přivedení publika.',
      'Veřejný checklist ke stažení navázaný na připnutý komentář.',
      'Série srovnávacích benchmarků latence a ceny napříč modely.',
      'Návazná Q&A epizoda odpovídající na technické dotazy z komentářů.',
    ],
  },
  {
    id: 'edukacni_explainer',
    order: 6,
    title: 'Rychlý Edukační Explainer',
    persona: 'Jasný, věcný mentor vysvětlující technické postupy (GGUF, Termux, Cloudflare R2, YPP pravidla).',
    dramaturgy: 'Struktura Problém → Mentální model → Krok za krokem → Časté chyby, čisté diagramy na tabuli.',
    recommendedFormat: 'large',
    recommendedStyle: 'tabule',
    yppNote: 'Pravidlo jedné unikátní myšlenky na video s citovaným výzkumem; bez nepovolených AI poradců pro finance/právo/zdraví.',
    characterBible: {
      id: 'cb_mentor',
      name: 'Technický Mentor',
      avatarKey: 'wan_2_2',
      voicePersona: 'Srozumitelný, klidný a dobře artikulovaný český průvodce bez zbytečného balastu.',
      props: ['tmavá tabule', 'krokový diagram', 'terminálové okno'],
      colorPalette: ['#0F172A', '#10B981', '#38BDF8', '#F8FAFC'],
      continuityLock: 'Každý krok je očíslován na tabuli v pevném rozvržení bez vizuálního šumu.',
    },
    sampleTopics: [
      'Jak rozběhnout kvantizovaný GGUF model v Termuxu za 5 minut',
      'Cloudflare Workers + R2 + KV jako levný backend pro video studio',
      'Kompletní průvodce pravidly YPP 2025–2027 pro tvůrce využívající AI',
    ],
    efficiencyBoosters: [
      'Jasný mentální model v prvních 45 s zabraňuje odpadu diváků v úvodu.',
      'Automatický převod postupu na konkrétní záběry tabulových diagramů.',
      'Vědomá kontrola proti nepovoleným investičním nebo lékařským radám.',
      'Sekce „3 nejčastější chyby“ na konci přirozeně zvyšuje dobu sledování.',
      'Strukturované shrnutí usnadňuje převod do popisu videa i do newsletteru.',
    ],
    continuationPlans: [
      'Navazující praktický workshop krok za krokem pro pokročilé.',
      'Krátký 45s tip „Jedna chyba, která vás stojí výkon“ pro Shorts.',
      'Stálý rozcestník dílů v Souborové paměti studia.',
      'Měsíční aktualizace návodu při změně API nebo nástrojů.',
      'Komunitní šablona repozitáře navázaná na konkrétní tutoriál.',
    ],
  },
];

export const INITIAL_SOURCES: SourceItem[] = [
  {
    id: 'src_wedik_repo',
    title: 'GitHub: wedikcz/video (pipeline & YPP rules)',
    kind: 'repo',
    uriOrSnippet: 'https://github.com/wedikcz/video — orchestrator, render_ypp_safe.py, titancore_madlipz.ts, structuredVideoPrompt.ts',
    tokenEstimate: 2450,
    selected: true,
    addedAt: '2026-11-18',
  },
  {
    id: 'src_ypp_policy',
    title: 'YPP Zásady 2025–2027 (Inauthentic & Synthetic Disclosure)',
    kind: 'document',
    uriOrSnippet: 'Červenec 2025: Inauthentic content nahrazuje repetitious. Květen 2026: Štítek syntetických médií. Únor 2027: Průběžná aktivita kanálu.',
    tokenEstimate: 1420,
    selected: true,
    addedAt: '2026-11-19',
  },
  {
    id: 'src_avatar_bibles',
    title: 'Referenční avataři: Makak, Vidlák, LTX 2.5, Wan 2.2',
    kind: 'avatar',
    uriOrSnippet: 'Zamčené Character Bibles pro konzistenci postav, rekvizit a prozodických značek napříč epizodami.',
    tokenEstimate: 890,
    selected: true,
    addedAt: '2026-11-19',
  },
];

export function selectModelTier(params: {
  format: VideoFormatId;
  focusMode: FocusModeId;
  thinkingMode: boolean;
  sourceTokens: number;
}): {
  tier: 'slm' | 'llm' | 'lrm';
  modelId: string;
  thinkingLevel: 'LOW' | 'HIGH';
} {
  if (params.thinkingMode) {
    return {
      tier: 'lrm',
      modelId: 'gemini-4-carbon',
      thinkingLevel: 'HIGH',
    };
  }

  if (
    params.format === 'large' ||
    params.format === 'vysvetleni' ||
    params.focusMode === 'expertni_panel' ||
    params.focusMode === 'reverzni_inzenyrstvi' ||
    params.sourceTokens > 6000
  ) {
    return {
      tier: 'llm',
      modelId: 'gemini-4-hydrogen',
      thinkingLevel: 'HIGH',
    };
  }

  if (params.format === 'kratky' && params.sourceTokens < 1200) {
    return {
      tier: 'slm',
      modelId: 'gemini-3.1-flash-lite',
      thinkingLevel: 'LOW',
    };
  }

  return {
    tier: 'llm',
    modelId: 'gemini-4-hydrogen',
    thinkingLevel: 'LOW',
  };
}

export function estimateAiUsage(params: {
  format: VideoFormatId;
  focusMode: FocusModeId;
  thinkingMode: boolean;
  sources: SourceItem[];
  usedTodayTokens: number;
  dailyQuotaTokens?: number;
}): UsageEstimate {
  const formatSpec = FORMAT_SPECS[params.format];
  const selectedSources = params.sources.filter((s) => s.selected);
  const sourceTokens = selectedSources.reduce((acc, item) => acc + item.tokenEstimate, 0);
  const routing = selectModelTier({
    format: params.format,
    focusMode: params.focusMode,
    thinkingMode: params.thinkingMode,
    sourceTokens,
  });

  const thinkingMultiplier = routing.thinkingLevel === 'HIGH' ? 1.45 : 1.0;
  const cacheDiscountEligible = sourceTokens >= 4096;
  const effectiveSourceTokens = cacheDiscountEligible
    ? Math.round(sourceTokens * 0.2)
    : sourceTokens;

  const expectedTokens = Math.round(
    (formatSpec.baseTokens + effectiveSourceTokens) * thinkingMultiplier
  );

  // Realistic cost heuristic in CZK (illustrative studio budget telemetry)
  const czkPer1k =
    routing.modelId === 'gemini-4-carbon'
      ? 0.24
      : routing.modelId === 'gemini-4-hydrogen'
        ? 0.045
        : 0.015;
  const estimatedCostCzk = Number(((expectedTokens / 1000) * czkPer1k).toFixed(2));

  return {
    tier: routing.tier,
    modelId: routing.modelId,
    thinkingLevel: routing.thinkingLevel,
    expectedTokens,
    sourceTokens,
    cacheDiscountEligible,
    estimatedCostCzk,
    usedTodayTokens: params.usedTodayTokens,
    dailyQuotaTokens: params.dailyQuotaTokens ?? 250000,
  };
}

const BANNED_EXPERT_PATTERNS = [
  /lékařsk[áéý]\s+diagnóz/i,
  /zaručen[áéý]\s+investiční/i,
  /kryptoměn[auy]\s+garantovan/i,
  /právní\s+zastoupení\s+ai/i,
  /diagnose\s+your\s+illness/i,
  /guaranteed\s+financial\s+return/i,
];

export function auditYppCompliance(input: {
  pipelineJson: WedikczPipelineJson;
  style: VisualStyleId;
  topicPrompt: string;
}): YppComplianceReport {
  const { pipelineJson, style, topicPrompt } = input;
  const blocks = pipelineJson.selected_variant.blocks;
  const styleSpec = VISUAL_STYLES.find((s) => s.id === style) ?? VISUAL_STYLES[0];

  const firstBlock = blocks[0];
  const hasFastHook = Boolean(firstBlock && firstBlock.start_sec <= 0.5 && firstBlock.end_sec <= 3.0);
  const hasLoopBridge = pipelineJson.selected_variant.loop_bridge.trim().length >= 8;

  const combinedText = [
    topicPrompt,
    pipelineJson.youtube_metadata.title,
    pipelineJson.youtube_metadata.description,
    ...blocks.map((b) => b.text),
  ].join(' ');

  const bannedExpertClaimDetected = BANNED_EXPERT_PATTERNS.some((rx) => rx.test(combinedText));

  // Check repetitiousness inside blocks (repeated identical text)
  const normalizedTexts = blocks.map((b) => b.text.trim().toLowerCase()).filter(Boolean);
  const uniqueTexts = new Set(normalizedTexts);
  const hasDuplicateBlocks = uniqueTexts.size < normalizedTexts.length;

  const isHumanDubbing =
    pipelineJson.ypp_compliance.voice_transformation_mode === 'original_human_dubbing' ||
    pipelineJson.ypp_compliance.voice_transformation_mode === 'directed_prosody_mix';

  const hasVisualTransformation =
    pipelineJson.ypp_compliance.visual_transformation_required.length >= 2;

  let score = 100;
  const recommendations: string[] = [];

  if (!hasFastHook) {
    score -= 12;
    recommendations.push('Zrychlete úvodní hook do prvních 2 sekund (0:00–0:02 s) bez pozdravu nebo intra.');
  }
  if (!hasLoopBridge) {
    score -= 8;
    recommendations.push('Doplňte smyčkový můstek (`loop_bridge`), aby poslední věta plynule navázala na 0:00 s.');
  }
  if (!isHumanDubbing) {
    score -= 15;
    recommendations.push('Přepněte hlasovou vrstvu na autorský dabing nebo režírovanou prosodii (nikoli čistý TTS bez režie).');
  }
  if (!hasVisualTransformation) {
    score -= 12;
    recommendations.push('Zapněte minimálně dvě vizuální transformace (`crop_and_reframe`, `custom_subtitles_safe_zone`).');
  }
  if (hasDuplicateBlocks) {
    score -= 20;
    recommendations.push('Odstraňte duplicitní repliky mezi bloky — riziko označení za repetitivní / neautentický obsah.');
  }
  if (bannedExpertClaimDetected) {
    score -= 40;
    recommendations.push('KRITICKÉ: Odstraňte pasáže simulující AI lékařskou diagnózu, finanční záruku nebo právní radu.');
  }

  score = Math.max(0, Math.min(100, score));

  const syntheticDisclosureRequired = styleSpec.requiresSyntheticDisclosure;
  const repetitiousRisk: 'low' | 'medium' | 'high' =
    score >= 85 ? 'low' : score >= 65 ? 'medium' : 'high';

  return {
    score,
    voice_transformation_mode: isHumanDubbing ? 'original_human_dubbing' : 'tts_hybrid',
    visual_transformation_required: pipelineJson.ypp_compliance.visual_transformation_required,
    repetitious_risk: repetitiousRisk,
    synthetic_disclosure_required: syntheticDisclosureRequired,
    synthetic_disclosure_reason: syntheticDisclosureRequired
      ? 'Fotorealistické scény vyžadují aktivní YouTube štítek syntetického obsahu (květen 2026).'
      : `Styl „${styleSpec.label}“ je zjevně stylizovaná animace/ilustrace — postačí standardní autorské označení v popisu.`,
    policy_2025_inauthentic_check:
      bannedExpertClaimDetected || hasDuplicateBlocks ? 'fail' : score >= 82 ? 'pass' : 'warning',
    policy_2026_synthetic_check: syntheticDisclosureRequired ? 'warning' : 'pass',
    policy_2027_activity_readiness: hasFastHook && hasLoopBridge ? 'pass' : 'warning',
    banned_expert_claim_detected: bannedExpertClaimDetected,
    notes: pipelineJson.ypp_compliance.notes || 'Autorsky transformovaný výstup připravený pro YPP kontrolu.',
    recommendations,
  };
}

export function validateWedikczJson(payload: WedikczPipelineJson): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (payload.pipeline_target !== 'wedikcz/video') {
    errors.push('Pole `pipeline_target` musí být přesně `"wedikcz/video"`.');
  }
  if (!payload.series_name.trim()) {
    errors.push('Chybí název série (`series_name`).');
  }
  if (!payload.selected_variant?.blocks?.length) {
    errors.push('Vybraná varianta musí obsahovat alespoň jeden časový blok.');
  }

  let prevEnd = 0;
  for (const block of payload.selected_variant.blocks) {
    if (block.start_sec < prevEnd - 0.01) {
      errors.push(`Blok #${block.block_id} se časově překrývá s předchozím blokem.`);
    }
    if (block.end_sec <= block.start_sec) {
      errors.push(`Blok #${block.block_id} má neplatnou stopáž (${block.start_sec}–${block.end_sec}).`);
    }
    if (block.subtitle_text.length > 75) {
      errors.push(`Titulek v bloku #${block.block_id} přesahuje bezpečnou délku 75 znaků.`);
    }
    prevEnd = block.end_sec;
  }

  if (!payload.youtube_metadata?.title?.trim()) {
    errors.push('Chybí YouTube titulek (`youtube_metadata.title`).');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function getTemplateById(id: TemplateId): TemplateSpec {
  return TEMPLATES.find((t) => t.id === id) ?? TEMPLATES[0];
}

export function filterProjects(
  projects: StudioProject[],
  query: string,
  templateFilter: TemplateId | 'all'
): StudioProject[] {
  const q = query.trim().toLowerCase();
  return projects.filter((project) => {
    const matchesTemplate = templateFilter === 'all' || project.templateId === templateFilter;
    if (!matchesTemplate) return false;
    if (!q) return true;
    return (
      project.title.toLowerCase().includes(q) ||
      project.topicPrompt.toLowerCase().includes(q) ||
      project.pipelineJson.series_name.toLowerCase().includes(q)
    );
  });
}

export function estimateTraceCostCzk(modelUsed: string, totalTokens: number): number {
  const czkPer1k =
    modelUsed === 'gemini-4-carbon'
      ? 0.24
      : modelUsed === 'gemini-4-hydrogen'
        ? 0.045
        : 0.015;
  return Number(((Math.max(0, totalTokens) / 1000) * czkPer1k).toFixed(3));
}

export function aggregateTraceMetrics(
  traces: Array<{
    modelTier: 'slm' | 'llm' | 'lrm';
    totalTokens: number;
    estimatedCostCzk: number;
    latencyMs: number;
    yppScore: number;
    status: 'success' | 'error';
  }>
) {
  const tierBreakdown = {
    slm: { runs: 0, tokens: 0, costCzk: 0 },
    llm: { runs: 0, tokens: 0, costCzk: 0 },
    lrm: { runs: 0, tokens: 0, costCzk: 0 },
  };

  if (traces.length === 0) {
    return {
      totalRuns: 0,
      successfulRuns: 0,
      totalTokens: 0,
      totalCostCzk: 0,
      avgYppScore: 0,
      avgLatencyMs: 0,
      tierBreakdown,
    };
  }

  let totalTokens = 0;
  let totalCostCzk = 0;
  let totalLatency = 0;
  let totalYpp = 0;
  let successfulRuns = 0;

  for (const t of traces) {
    totalTokens += t.totalTokens;
    totalCostCzk += t.estimatedCostCzk;
    totalLatency += t.latencyMs;
    if (t.status === 'success') {
      successfulRuns += 1;
      totalYpp += t.yppScore;
    }
    const bucket = tierBreakdown[t.modelTier];
    bucket.runs += 1;
    bucket.tokens += t.totalTokens;
    bucket.costCzk = Number((bucket.costCzk + t.estimatedCostCzk).toFixed(3));
  }

  return {
    totalRuns: traces.length,
    successfulRuns,
    totalTokens,
    totalCostCzk: Number(totalCostCzk.toFixed(2)),
    avgYppScore: successfulRuns > 0 ? Math.round(totalYpp / successfulRuns) : 0,
    avgLatencyMs: Math.round(totalLatency / traces.length),
    tierBreakdown,
  };
}

export function parseBatchTopicLines(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length >= 3);
}

export function resolveEffectiveTheme(
  preference: 'system' | 'dark' | 'light',
  systemPrefersDark: boolean
): 'dark' | 'light' {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function createStableId(prefix = 'id'): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return `${safePrefix}_${globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${safePrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function estimateBatchTotals(params: {
  count: number;
  format: VideoFormatId;
  focusMode: FocusModeId;
  thinkingMode: boolean;
  sources: SourceItem[];
  usedTodayTokens: number;
}): {
  itemCount: number;
  totalExpectedTokens: number;
  totalEstimatedCostCzk: number;
  modelId: string;
  tier: 'slm' | 'llm' | 'lrm';
} {
  const safeCount = Math.max(0, Math.floor(params.count));
  const perItem = estimateAiUsage({
    format: params.format,
    focusMode: params.focusMode,
    thinkingMode: params.thinkingMode,
    sources: params.sources,
    usedTodayTokens: params.usedTodayTokens,
  });

  return {
    itemCount: safeCount,
    totalExpectedTokens: perItem.expectedTokens * safeCount,
    totalEstimatedCostCzk: Number((perItem.estimatedCostCzk * safeCount).toFixed(2)),
    modelId: perItem.modelId,
    tier: perItem.tier,
  };
}

export function reorderBatchQueueItem(
  jobs: BatchJobItem[],
  id: string,
  direction: 'up' | 'down'
): BatchJobItem[] {
  const idx = jobs.findIndex((j) => j.id === id);
  if (idx === -1 || jobs[idx].status !== 'queued') {
    return jobs;
  }

  const step = direction === 'up' ? -1 : 1;
  let swapIdx = idx + step;
  while (swapIdx >= 0 && swapIdx < jobs.length) {
    if (jobs[swapIdx].status === 'queued') {
      const copy = [...jobs];
      const temp = copy[idx];
      copy[idx] = copy[swapIdx];
      copy[swapIdx] = temp;
      return copy;
    }
    swapIdx += step;
  }

  return jobs;
}

export function filterBatchJobs(
  jobs: BatchJobItem[],
  filter: 'all' | 'active' | 'completed' | 'failed'
): BatchJobItem[] {
  switch (filter) {
    case 'active':
      return jobs.filter((j) => j.status === 'queued' || j.status === 'running');
    case 'completed':
      return jobs.filter((j) => j.status === 'completed');
    case 'failed':
      return jobs.filter((j) => j.status === 'failed');
    default:
      return jobs;
  }
}

export function recoverStaleRunningJobs(
  jobs: BatchJobItem[],
  nowIso = new Date().toISOString()
): BatchJobItem[] {
  return jobs.map((job) =>
    job.status === 'running'
      ? {
          ...job,
          status: 'queued',
          updatedAt: nowIso,
        }
      : job
  );
}


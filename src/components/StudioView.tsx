import { useRef, useState } from 'react';
import {
  Brain,
  Check,
  FolderOpen,
  ListPlus,
  Pencil,
  Rocket,
  RotateCcw,
  Sparkles,
  Upload,
  Wand2,
  AlertCircle,
} from 'lucide-react';
import type {
  FocusModeId,
  GatewayRun,
  LanguageCode,
  SmartInputKind,
  SmartIngestResult,
  SourceItem,
  TemplateId,
  UsageEstimate,
  VideoFormatId,
  VisualStyleId,
} from '../types/studio';
import {
  FORMAT_SPECS,
  LANGUAGES,
  TEMPLATES,
  VISUAL_STYLES,
  getTemplateById,
} from '../utils/studioEngine';
import { classifySmartInput } from '../utils/hardcoreEngines';
import { formatGatewayStatusLabel } from '../utils/gatewayEngine';
import { StyleArtwork } from './StyleArtwork';

interface StudioViewProps {
  language: LanguageCode;
  onChangeLanguage: (lang: LanguageCode) => void;
  format: VideoFormatId;
  onChangeFormat: (fmt: VideoFormatId) => void;
  style: VisualStyleId;
  onChangeStyle: (style: VisualStyleId) => void;
  customStylePrompt: string;
  onOpenCustomStyle: () => void;
  templateId: TemplateId;
  onSelectTemplate: (id: TemplateId) => void;
  focusMode: FocusModeId;
  onChangeFocusMode: (mode: FocusModeId) => void;
  topicPrompt: string;
  onChangeTopicPrompt: (value: string) => void;
  thinkingMode: boolean;
  onToggleThinkingMode: () => void;
  sources: SourceItem[];
  onOpenSources: () => void;
  usage: UsageEstimate;
  generatingMode: 'draft' | 'full' | null;
  ingestingSmart?: boolean;
  autoShipping?: boolean;
  activeGatewayRun?: GatewayRun | null;
  smartIngestResult?: SmartIngestResult | null;
  queuingCurrent?: boolean;
  queueSuccessMessage?: string | null;
  errorMessage: string | null;
  onClearError: () => void;
  onResetDefaults: () => void;
  onGenerate: (mode: 'draft' | 'full') => void;
  onIngestSmartInput: (rawInput: string, fileName?: string) => void;
  onAutoShip: (rawInput: string, fileName?: string) => void;
  onQueueCurrent: () => void;
  onOpenBatchQueue: () => void;
}

const INPUT_KIND_LABELS: Record<SmartInputKind, string> = {
  github_repo: 'GitHub repozitář',
  youtube_url: 'YouTube odkaz',
  web_url: 'Webová stránka / článek',
  srt_or_transcript: 'SRT / VTT titulky nebo přepis',
  code_or_data: 'Zdrojový kód nebo JSON/CSV data',
  raw_idea: 'Textový námět / poznámky',
};

const FOCUS_MODES: Array<{ id: FocusModeId; label: string; description: string }> = [
  {
    id: 'sablony',
    label: '6 Šablon',
    description: 'Výběr ze šesti monetizovatelných formátů s pevnou Character Bible',
  },
  {
    id: 'madlipz_cz',
    label: 'MadLipz CZ DNA',
    description: '18–22s komediální dabing do smyčky pro pipeline wedikcz/video',
  },
  {
    id: 'expertni_panel',
    label: 'Expertní panel',
    description: 'Tři kontrastní AI diskutující nad připojenými zdroji',
  },
  {
    id: 'reverzni_inzenyrstvi',
    label: 'Reverzní inženýrství',
    description: 'Hloubkový rozbor repozitáře, architektury a nákladů',
  },
];

export function StudioView({
  language,
  onChangeLanguage,
  format,
  onChangeFormat,
  style,
  onChangeStyle,
  customStylePrompt,
  onOpenCustomStyle,
  templateId,
  onSelectTemplate,
  focusMode,
  onChangeFocusMode,
  topicPrompt,
  onChangeTopicPrompt,
  thinkingMode,
  onToggleThinkingMode,
  sources,
  onOpenSources,
  usage,
  generatingMode,
  ingestingSmart,
  autoShipping,
  activeGatewayRun,
  smartIngestResult,
  queuingCurrent,
  queueSuccessMessage,
  errorMessage,
  onClearError,
  onResetDefaults,
  onGenerate,
  onIngestSmartInput,
  onAutoShip,
  onQueueCurrent,
  onOpenBatchQueue,
}: StudioViewProps) {
  const [smartInput, setSmartInput] = useState('');
  const [smartFileName, setSmartFileName] = useState<string | undefined>(undefined);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeFormat = FORMAT_SPECS[format];
  const activeTemplate = getTemplateById(templateId);
  const activeStyle = VISUAL_STYLES.find((s) => s.id === style) ?? VISUAL_STYLES[0];
  const selectedSources = sources.filter((s) => s.selected);
  const usedRatio = Math.min(100, Math.round((usage.usedTodayTokens / usage.dailyQuotaTokens) * 100));
  const projectedRatio = Math.min(
    100,
    Math.round(((usage.usedTodayTokens + usage.expectedTokens) / usage.dailyQuotaTokens) * 100)
  );
  const detectedKind = smartInput.trim()
    ? classifySmartInput(smartInput, smartFileName)
    : null;
  const busy = generatingMode !== null || Boolean(ingestingSmart) || Boolean(autoShipping);

  async function handleSmartFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setSmartFileName(file.name);
      setSmartInput(text.slice(0, 14000));
    } catch {
      // Ignore file read failures
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="mx-auto max-w-[1120px] px-4 py-6 sm:px-6 lg:py-8">
      {/* Main NotebookLM-inspired customization panel */}
      <section
        aria-labelledby="studio-heading"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 sm:p-7 space-y-7"
      >
        {/* Zone 1: Hlavička a jazyk */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
          <div>
            <h1 id="studio-heading" className="font-display text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Přizpůsobení videopřehledu
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Denní EDC produkce obrazu, scénáře a dabingu s kontrolou YPP 2025–2027
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <label htmlFor="studio-language" className="sr-only">
              Jazyk výstupu
            </label>
            <select
              id="studio-language"
              value={language}
              onChange={(e) => onChangeLanguage(e.target.value as LanguageCode)}
              className="rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onResetDefaults}
              title="Obnovit výchozí nastavení studia"
              aria-label="Obnovit výchozí nastavení"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:border-slate-400 dark:hover:border-white/20 transition-colors"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Smart-All-to-Video Omni-Input & 1-Click Auto-Ship */}
        <div className="space-y-3 border-b border-slate-200 dark:border-white/[0.08] pb-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Smart-All-to-Video Omni-Vstup
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Vložte GitHub repozitář, web/YouTube URL, SRT titulky, kód nebo nahrajte soubor — agent vstup roztřídí a spustí kompletní pipeline
              </p>
            </div>

            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.json,.csv,.srt,.vtt,.ts,.tsx,.js,.py"
                onChange={(e) => void handleSmartFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>{smartFileName ? `Soubor: ${smartFileName}` : 'Nahrát soubor'}</span>
              </button>
            </div>
          </div>

          <label htmlFor="smart-omni-input" className="sr-only">
            Smart-All-to-Video vstup (URL, GitHub repozitář, SRT, kód nebo text)
          </label>
          <textarea
            id="smart-omni-input"
            rows={2}
            value={smartInput}
            onChange={(e) => {
              setSmartInput(e.target.value);
              if (!e.target.value.trim()) setSmartFileName(undefined);
            }}
            placeholder="https://github.com/wedikcz/video nebo vložte SRT přepis, kód či článek…"
            className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              {detectedKind ? (
                <span>
                  Rozpoznáno: <strong className="text-slate-800 dark:text-slate-200">{INPUT_KIND_LABELS[detectedKind]}</strong>
                </span>
              ) : (
                <>
                  <span>Rychlá ukázka:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSmartFileName(undefined);
                      setSmartInput('https://github.com/wedikcz/video');
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    GitHub repo
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSmartFileName('dabing_ukazka.srt');
                      setSmartInput(
                        '1\n00:00:00,000 --> 00:00:02,200\nKdyž agent přepíše databázi v pátek v 16:59\n\n2\n00:00:02,200 --> 00:00:05,500\nJezevec z Vysočiny už balí zálohu na disketu'
                      );
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    SRT přepis
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSmartFileName('router.ts');
                      setSmartInput(
                        'export function selectModelTier(tokens: number) {\n  return tokens > 4096 ? "gemini-4-carbon" : "gemini-4-hydrogen";\n}'
                      );
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    TypeScript kód
                  </button>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy || smartInput.trim().length < 3}
                onClick={() => onIngestSmartInput(smartInput, smartFileName)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500/50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                <Wand2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>{ingestingSmart ? 'Analyzuji…' : 'Analyzovat a napojit'}</span>
              </button>

              <button
                type="button"
                disabled={busy || (smartInput.trim().length < 3 && topicPrompt.trim().length < 3)}
                onClick={() => onAutoShip(smartInput, smartFileName)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity whitespace-nowrap shrink-0"
              >
                <Rocket className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{autoShipping ? 'Auto-Ship běží…' : 'All-in-One Auto-Ship'}</span>
              </button>
            </div>
          </div>

          {smartIngestResult && (
            <div
              data-testid="smart-ingest-summary"
              className="rounded-xl border border-blue-500/30 bg-blue-600/5 dark:bg-blue-600/10 p-3.5 text-xs space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {smartIngestResult.title} · {INPUT_KIND_LABELS[smartIngestResult.inputKind]}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  Směrováno na: {FORMAT_SPECS[smartIngestResult.recommendedFormat].label} ·{' '}
                  {getTemplateById(smartIngestResult.recommendedTemplate).title}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300">{smartIngestResult.summary}</p>
              {smartIngestResult.keyPoints.length > 0 && (
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Klíčové body: {smartIngestResult.keyPoints.join(' · ')}
                </div>
              )}
              {smartIngestResult.warning && (
                <div className="text-[11px] text-amber-700 dark:text-amber-300">
                  Poznámka: {smartIngestResult.warning}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Zone 2: Výběr formátu a délky */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Formát a délka videa</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Cílová stopáž: {activeFormat.durationRange}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label="Formát videa">
            {(Object.keys(FORMAT_SPECS) as VideoFormatId[]).map((fmtId) => {
              const spec = FORMAT_SPECS[fmtId];
              const isSelected = format === fmtId;
              return (
                <button
                  key={fmtId}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  onClick={() => onChangeFormat(fmtId)}
                  className={`flex flex-col items-start justify-between rounded-xl border px-3.5 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600/10 dark:bg-blue-600/15 text-slate-900 dark:text-slate-50'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/70 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-sm font-semibold whitespace-nowrap">{spec.label}</span>
                    {spec.badge && (
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 whitespace-nowrap">
                        {spec.badge}
                      </span>
                    )}
                  </div>
                  <span className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">{spec.aspectRatio}</span>
                </button>
              );
            })}
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">{activeFormat.description}</p>
        </div>

        {/* Zone 3: Vyberte zdroje */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Vyberte zdroje</h2>
            <button
              type="button"
              onClick={onOpenSources}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-blue-500/50 transition-colors whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span className="tabular-nums">
                Připojené zdroje ({selectedSources.length})
              </span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
            {selectedSources.length === 0 ? (
              <span>Žádné aktivní zdroje — agent vygeneruje obsah čistě ze zadání a Character Bible.</span>
            ) : (
              selectedSources.map((src, idx) => (
                <span key={src.id} className="inline-flex items-center gap-3">
                  {idx > 0 && (
                    <span aria-hidden="true" className="hidden sm:inline text-slate-400 dark:text-slate-600">
                      ·
                    </span>
                  )}
                  <span className="text-slate-700 dark:text-slate-300">{src.title}</span>
                </span>
              ))
            )}
          </div>
        </div>

        {/* Zone 4: Vyberte vizuální styl (10 cards horizontal strip) */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Vyberte vizuální styl</h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Aktivní styl: <span className="text-slate-900 dark:text-slate-200 font-medium">{activeStyle.label}</span>
              {style === 'vlastni' && customStylePrompt ? ' (upraveno)' : ''}
            </span>
          </div>

          <div
            className="flex gap-3 overflow-x-auto pb-2 studio-scroll"
            role="radiogroup"
            aria-label="Vizuální styl videa"
          >
            {VISUAL_STYLES.map((item) => {
              const isSelected = style === item.id;
              return (
                <div
                  key={item.id}
                  className={`group relative flex w-[132px] shrink-0 flex-col overflow-hidden rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/80 hover:border-slate-300 dark:hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => onChangeStyle(item.id)}
                    className="flex flex-1 flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  >
                    <div className="relative h-[82px] w-full overflow-hidden border-b border-slate-200 dark:border-white/[0.06]">
                      <StyleArtwork styleId={item.id} />
                      {isSelected && (
                        <span
                          aria-hidden="true"
                          className="absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white"
                        >
                          <Check className="h-3 w-3" />
                        </span>
                      )}
                    </div>
                    <div className="p-2.5">
                      <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                        {item.subtitle}
                      </div>
                    </div>
                  </button>

                  {item.id === 'vlastni' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onChangeStyle('vlastni');
                        onOpenCustomStyle();
                      }}
                      aria-label="Upravit vlastní vizuální styl"
                      className="absolute left-2 top-2 rounded-md bg-black/70 p-1.5 text-slate-100 hover:bg-blue-600 transition-colors"
                    >
                      <Pencil className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Zone 5: Zaměření obsahu + 6 monetizovatelných šablon + Vlastní téma */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-200">Zaměření obsahu a šablona</h2>

            <div className="flex flex-wrap items-center gap-1 rounded-xl bg-slate-100 dark:bg-[#0B0E14] p-1 border border-slate-200 dark:border-white/[0.08]">
              {FOCUS_MODES.map((fm) => {
                const active = focusMode === fm.id;
                return (
                  <button
                    key={fm.id}
                    type="button"
                    onClick={() => onChangeFocusMode(fm.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {fm.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6 YouTube-monetizable templates */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {TEMPLATES.map((tpl) => {
              const isSelected = templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => onSelectTemplate(tpl.id)}
                  aria-pressed={isSelected}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
                    isSelected
                      ? 'border-blue-500 bg-blue-600/10 dark:bg-blue-600/12'
                      : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/65 hover:border-slate-300 dark:hover:border-white/20'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {tpl.order}. {tpl.title}
                      </span>
                      {isSelected && <Check className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2 leading-relaxed">
                      {tpl.persona}
                    </p>
                  </div>
                  <div className="mt-2.5 text-[11px] text-slate-500">
                    {FORMAT_SPECS[tpl.recommendedFormat].label} ·{' '}
                    {VISUAL_STYLES.find((s) => s.id === tpl.recommendedStyle)?.label}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Expandable Vlastní téma */}
          <div className="border-t border-slate-200 dark:border-white/[0.08] pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="topic-prompt-input" className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Vlastní téma — Popište své vlastní
              </label>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Character Bible: <strong className="text-slate-800 dark:text-slate-200 font-medium">{activeTemplate.characterBible.name}</strong>
              </span>
            </div>

            <textarea
              id="topic-prompt-input"
              rows={3}
              value={topicPrompt}
              onChange={(e) => onChangeTopicPrompt(e.target.value)}
              placeholder="Popište konkrétní úhel pohledu, problém ze zdrojů nebo komediální situaci…"
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Návrhy k vyzkoušení:</span>
              {activeTemplate.sampleTopics.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onChangeTopicPrompt(sample)}
                  className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1 text-left text-[11px] text-slate-700 dark:text-slate-300 hover:border-blue-500/40 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Zone 6: Využití AI a akce */}
        <div className="border-t border-slate-200 dark:border-white/[0.08] pt-5 space-y-4">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
            {/* Usage meter */}
            <div className="lg:col-span-6 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-800 dark:text-slate-200">Využití AI</span>
                <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  Již použito: {usage.usedTodayTokens.toLocaleString('cs-CZ')} tok. · Očekávané použití:{' '}
                  <span className="text-slate-900 dark:text-slate-100 font-semibold">
                    +{usage.expectedTokens.toLocaleString('cs-CZ')} tok.
                  </span>{' '}
                  (~{usage.estimatedCostCzk.toFixed(2)} Kč)
                </span>
              </div>

              <div
                className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B0E14]"
                aria-label="Metr denního využití AI tokenů"
              >
                <div
                  className="absolute inset-y-0 left-0 bg-blue-500/35 transition-all"
                  style={{ width: `${projectedRatio}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-blue-600 dark:bg-blue-500 transition-all"
                  style={{ width: `${usedRatio}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  Router: <strong className="text-slate-800 dark:text-slate-200">{usage.tier.toUpperCase()}</strong> ({usage.modelId})
                </span>
                <span aria-hidden="true">·</span>
                <span>Thinking: {usage.thinkingLevel}</span>
                {usage.cacheDiscountEligible && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      95% cache sleva aktivní ({usage.sourceTokens.toLocaleString('cs-CZ')} tok. zdrojů)
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Thinking mode toggle & Action buttons */}
            <div className="lg:col-span-6 flex flex-wrap items-center gap-2 lg:justify-end">
              <button
                type="button"
                role="switch"
                aria-checked={thinkingMode}
                onClick={onToggleThinkingMode}
                className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  thinkingMode
                    ? 'border-blue-500 bg-blue-600/15 text-blue-700 dark:text-blue-200'
                    : 'border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-300 hover:border-slate-400 dark:hover:border-white/20'
                }`}
              >
                <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Thinking Mode</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || Boolean(queuingCurrent)}
                  onClick={onQueueCurrent}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500/50 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <ListPlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>{queuingCurrent ? 'Zařazuji…' : 'Do fronty'}</span>
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGenerate('draft')}
                  className="rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-slate-400 dark:hover:border-white/30 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  {generatingMode === 'draft' ? 'Připravuji…' : 'Vygenerovat…'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onGenerate('full')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{generatingMode === 'full' ? 'Generuji…' : 'Vygenerovat'}</span>
                </button>
              </div>
            </div>
          </div>

          {activeGatewayRun &&
            (activeGatewayRun.status === 'queued' ||
              activeGatewayRun.status === 'running' ||
              activeGatewayRun.status === 'retrying' ||
              activeGatewayRun.status === 'healing') && (
              <div
                data-testid="studio-gateway-progress"
                className="rounded-xl border border-blue-500/35 bg-blue-600/5 dark:bg-blue-600/10 p-3.5 text-xs space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {formatGatewayStatusLabel(activeGatewayRun.status)} · {activeGatewayRun.currentStage}
                  </span>
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-300 tabular-nums">
                    {activeGatewayRun.progressPct} % ·{' '}
                    {activeGatewayRun.effectiveModel ?? activeGatewayRun.requestedModel}
                    {activeGatewayRun.attempt > 1
                      ? ` · Pokus ${activeGatewayRun.attempt}/${activeGatewayRun.maxAttempts}`
                      : ''}
                    {activeGatewayRun.healCount > 0
                      ? ` · Heal ${activeGatewayRun.healCount}×`
                      : ''}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B0E14]">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                    style={{ width: `${Math.max(4, activeGatewayRun.progressPct)}%` }}
                  />
                </div>
                {activeGatewayRun.streamPreview && (
                  <pre className="max-h-20 overflow-y-auto studio-scroll rounded-lg bg-slate-950/90 dark:bg-[#0B0E14] p-2 font-mono text-[11px] text-slate-200 whitespace-pre-wrap break-words">
                    {activeGatewayRun.streamPreview}
                  </pre>
                )}
              </div>
            )}

          {queueSuccessMessage && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
              <span>{queueSuccessMessage}</span>
              <button
                type="button"
                onClick={onOpenBatchQueue}
                className="font-semibold text-emerald-700 dark:text-emerald-300 underline shrink-0"
              >
                Otevřít frontu
              </button>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400 mt-0.5" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
              <button
                type="button"
                onClick={onClearError}
                className="text-rose-700 dark:text-rose-300 hover:underline shrink-0"
              >
                Skrýt
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

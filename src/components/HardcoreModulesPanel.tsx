import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  HardDriveUpload,
  Loader2,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { GatewayRun, StudioProject, VisualEngineTarget } from '../types/studio';
import type { GatewayDispatchOptions } from '../hooks/useGatewayRealtime';
import {
  autoHealProject,
  compileVisualPrompts,
  generateSrtSubtitles,
  generateVttSubtitles,
  generateWedikczRenderScript,
  runCriticAudit,
} from '../utils/hardcoreEngines';

export type HardcoreSubView = 'visual_prompts' | 'critic' | 'export_pack';

interface HardcoreModulesPanelProps {
  project: StudioProject;
  mode: HardcoreSubView;
  onUpdateProject: (updated: StudioProject) => void;
  onDispatchAndWait?: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
}

type ExportArtifactId = 'srt' | 'vtt' | 'bash' | 'json';

export function HardcoreModulesPanel({
  project,
  mode,
  onUpdateProject,
  onDispatchAndWait,
}: HardcoreModulesPanelProps) {
  const [engine, setEngine] = useState<VisualEngineTarget>(
    project.characterBible.avatarKey === 'wan_2_2' ? 'wan_2_2' : 'ltx_2_5'
  );
  const [seed, setSeed] = useState<number>(420815);
  const [cfgScale, setCfgScale] = useState<number>(3.5);
  const [fps, setFps] = useState<number>(24);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportArtifact, setExportArtifact] = useState<ExportArtifactId>('srt');
  const [healMessage, setHealMessage] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [vaultSavedMsg, setVaultSavedMsg] = useState<string | null>(null);

  const compiledPrompts = useMemo(
    () => compileVisualPrompts(project, { engine, seed, cfgScale, fps }),
    [project, engine, seed, cfgScale, fps]
  );

  const criticReport = useMemo(() => runCriticAudit(project), [project]);

  const exportFiles = useMemo(() => {
    return {
      srt: {
        filename: `${project.id}_subtitles.srt`,
        mime: 'text/plain;charset=utf-8',
        label: 'Titulky (.srt)',
        content: generateSrtSubtitles(project.pipelineJson.selected_variant.blocks),
      },
      vtt: {
        filename: `${project.id}_subtitles.vtt`,
        mime: 'text/vtt;charset=utf-8',
        label: 'WebVTT (.vtt)',
        content: generateVttSubtitles(project.pipelineJson.selected_variant.blocks),
      },
      bash: {
        filename: `${project.id}_render_ypp_safe.sh`,
        mime: 'text/x-shellscript;charset=utf-8',
        label: 'wedikcz/video + FFmpeg (.sh)',
        content: generateWedikczRenderScript(project),
      },
      json: {
        filename: `${project.id}_wedikcz_video.json`,
        mime: 'application/json;charset=utf-8',
        label: 'Pipeline JSON',
        content: JSON.stringify(project.pipelineJson, null, 2),
      },
    };
  }, [project]);

  async function handleCopyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      setCopiedId(null);
    }
  }

  function handleDownloadFile(filename: string, content: string, mime: string) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleRunAutoHeal() {
    const healed = autoHealProject(project);
    onUpdateProject(healed);
    const postAudit = runCriticAudit(healed);
    setHealMessage(
      `Auto-Heal dokončen: skóre Critic ${postAudit.score}/100 (${postAudit.checksPassed}/${postAudit.checksTotal} kontrol), YPP ${healed.yppAudit.score}/100.`
    );
  }

  async function handleEnhanceVisualPromptsAI() {
    if (!onDispatchAndWait) return;
    setAiBusy(true);
    setAiError(null);
    setHealMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'enhance_visual_prompts',
        label: `AI Vylepšení promptů (${engine})`,
        projectId: project.id,
        payload: { projectId: project.id, engine },
      });
      const updated = completed.result?.project as StudioProject | undefined;
      if (updated) onUpdateProject(updated);
      setHealMessage(
        (completed.result?.note as string) ||
          `Vizuální prompty byly obohaceny AI (${completed.effectiveModel}).`
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI obohacení promptů selhalo.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleRunSemanticCriticHeal() {
    if (!onDispatchAndWait) return;
    setAiBusy(true);
    setAiError(null);
    setHealMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'critic_ai_heal',
        label: `AI Sémantická oprava: ${project.title.slice(0, 40)}`,
        projectId: project.id,
        payload: { projectId: project.id },
      });
      const updated = completed.result?.project as StudioProject | undefined;
      if (updated) onUpdateProject(updated);
      setHealMessage(
        (completed.result?.note as string) || 'AI sémantická oprava byla úspěšně dokončena.'
      );
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI sémantická oprava selhala.');
    } finally {
      setAiBusy(false);
    }
  }

  async function handleSaveToFileVault() {
    setAiBusy(true);
    setAiError(null);
    setVaultSavedMsg(null);
    try {
      const res = await fetch('/api/memory/file-vault/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Uložení snímku selhalo.');
      setVaultSavedMsg('Balíček wedikcz/video byl uložen do Souborové paměti (R2 Vault).');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Uložení do R2 Vault selhalo.');
    } finally {
      setAiBusy(false);
    }
  }

  if (mode === 'visual_prompts') {
    const compiledJson = JSON.stringify(compiledPrompts, null, 2);
    return (
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Visual Prompt Compiler (LTX 2.5 / Wan 2.2 / Flux Pro)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Kompilátor pozitivních/negativních promptů se zámkem postavy ({project.characterBible.name}) + AI obohacení kamery
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onDispatchAndWait && (
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleEnhanceVisualPromptsAI()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-600/10 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 disabled:opacity-50 transition-colors"
              >
                {aiBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{aiBusy ? 'Obohacuji AI…' : 'AI Vylepšit prompty'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleCopyText('prompts', compiledJson)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              {copiedId === 'prompts' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Zkopírováno</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kopírovat prompts JSON</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                handleDownloadFile(
                  `${project.id}_${engine}_prompts.json`,
                  compiledJson,
                  'application/json;charset=utf-8'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stáhnout JSON</span>
            </button>
          </div>
        </div>

        {healMessage && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            {healMessage}
          </div>
        )}
        {aiError && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
            {aiError}
          </div>
        )}

        {/* Engine parameters */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <label
              htmlFor="vp-engine"
              className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
            >
              Video / Image Engine
            </label>
            <select
              id="vp-engine"
              value={engine}
              onChange={(e) => setEngine(e.target.value as VisualEngineTarget)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value="ltx_2_5">LTX 2.5 (rychlý I2V/T2V)</option>
              <option value="wan_2_2">Wan 2.2 (konzistence scény)</option>
              <option value="flux_pro">Flux Pro (klíčové snímky)</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="vp-seed"
              className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
            >
              Zámek Seed
            </label>
            <input
              id="vp-seed"
              type="number"
              value={seed}
              onChange={(e) => setSeed(Number(e.target.value) || 0)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="vp-cfg"
              className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
            >
              CFG Scale
            </label>
            <input
              id="vp-cfg"
              type="number"
              step="0.5"
              min="1"
              max="12"
              value={cfgScale}
              onChange={(e) => setCfgScale(Number(e.target.value) || 3.5)}
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="vp-fps"
              className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
            >
              FPS
            </label>
            <select
              id="vp-fps"
              value={fps}
              onChange={(e) => setFps(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              <option value={24}>24 fps (filmový)</option>
              <option value={30}>30 fps (Shorts/Reels)</option>
            </select>
          </div>
        </div>

        {/* Compiled Shot Prompts */}
        <div className="divide-y divide-slate-200 dark:divide-white/[0.08]">
          {compiledPrompts.map((item) => (
            <div key={item.shotNumber} className="py-4 first:pt-1 last:pb-1 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    Záběr #{item.shotNumber}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono text-blue-600 dark:text-blue-400 tabular-nums">
                    {item.timecode}
                  </span>
                  <span aria-hidden="true" className="text-slate-400">·</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    {item.resolution} @ {item.fps}fps · seed {item.seed} · CFG {item.cfgScale}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyText(`shot-${item.shotNumber}`, item.positivePrompt)}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                >
                  {copiedId === `shot-${item.shotNumber}` ? 'Zkopírováno' : 'Kopírovat prompt'}
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0E14] p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
                {item.positivePrompt}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                <strong>Negativní prompt:</strong> {item.negativePrompt}
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (mode === 'critic') {
    return (
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Critic QC & Auto-Heal Engine (8-bodová kontrola)
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Kontrola hooku do 3,2 s, kontinuity osy, bezpečných titulků, smyčky a transformací YPP 2025–2027
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`font-mono text-sm font-bold tabular-nums ${
                criticReport.passed
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {criticReport.score}/100 ({criticReport.checksPassed}/{criticReport.checksTotal} OK)
            </span>

            {onDispatchAndWait && (
              <button
                type="button"
                disabled={aiBusy}
                onClick={() => void handleRunSemanticCriticHeal()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-500/40 bg-blue-600/10 px-3.5 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                {aiBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{aiBusy ? 'Opravuji AI…' : 'AI Sémantická oprava'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleRunAutoHeal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
            >
              <Wrench className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Auto-Heal: Opravit vše</span>
            </button>
          </div>
        </div>

        {healMessage && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            {healMessage}
          </div>
        )}
        {aiError && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
            {aiError}
          </div>
        )}

        {criticReport.issues.length === 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold">Všech 8 bodů Critic QC prošlo bez závad</div>
              <p className="mt-1 text-xs opacity-90">
                Časová osa navazuje beze švů, úvodní hook udeří v limitu, titulky nepřesahují 48 znaků a YPP transformace jsou aktivní.
              </p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
            {criticReport.issues.map((issue) => (
              <div key={issue.code} className="py-3.5 first:pt-1 last:pb-1 flex items-start gap-3">
                {issue.severity === 'error' ? (
                  <XCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {issue.title}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {issue.autoFixable ? 'Automaticky opravitelné' : 'Vyžaduje ruční úpravu textu'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{issue.detail}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    );
  }

  // Export & Render Pack + 7-step Agentic Blueprint status
  const activeExport = exportFiles[exportArtifact];
  const blueprintSteps = [
    { step: '01', label: 'Smart Ingest & Context', done: true },
    { step: '02', label: `Router (${project.modelTier.toUpperCase()})`, done: true },
    { step: '03', label: 'Scénář & MadLipz CZ', done: project.pipelineJson.selected_variant.blocks.length > 0 },
    { step: '04', label: 'Visual Compiler (LTX/Wan)', done: compiledPrompts.length > 0 },
    { step: '05', label: `Critic QC (${criticReport.score}/100)`, done: criticReport.passed },
    { step: '06', label: `YPP Guardrail (${project.yppAudit.score}/100)`, done: project.yppAudit.score >= 80 },
    { step: '07', label: 'Export Pack (JSON/SRT/SH)', done: true },
  ];

  return (
    <div className="space-y-6">
      {/* 7-Step Blueprint Status */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            7-krokový autonomní blueprint projektu
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {blueprintSteps.map((s) => (
            <div
              key={s.step}
              className={`rounded-xl border p-2.5 text-xs ${
                s.done
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-100'
                  : 'border-amber-500/30 bg-amber-500/10 text-amber-900 dark:text-amber-100'
              }`}
            >
              <div className="font-mono text-[11px] opacity-75">{s.step}</div>
              <div className="mt-0.5 font-medium leading-snug">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Export Artifact Viewer & Downloader */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B0E14] p-1">
            {(Object.keys(exportFiles) as ExportArtifactId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setExportArtifact(id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  exportArtifact === id
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {exportFiles[id].label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => void handleSaveToFileVault()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
            >
              <HardDriveUpload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Uložit snímek do R2 Vault</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopyText(exportArtifact, activeExport.content)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              {copiedId === exportArtifact ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span>Zkopírováno</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kopírovat</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                handleDownloadFile(activeExport.filename, activeExport.content, activeExport.mime)
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stáhnout {activeExport.filename.split('.').pop()?.toUpperCase()}</span>
            </button>
          </div>
        </div>

        {vaultSavedMsg && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            {vaultSavedMsg}
          </div>
        )}
        {aiError && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
            {aiError}
          </div>
        )}

        <pre
          data-testid="export-pack-preview"
          className="max-h-96 overflow-auto rounded-xl border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0E14] p-4 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200 studio-scroll"
        >
          {activeExport.content}
        </pre>
      </section>
    </div>
  );
}

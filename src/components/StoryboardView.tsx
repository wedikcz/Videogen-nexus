import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  Check,
  Download,
  Film,
  MessageSquare,
  Volume2,
  ShieldCheck,
  Sparkles,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import type {
  GeneratedVideoAsset,
  StudioProject,
  GatewayRun,
  VideoExportFormat,
  VideoQualityTier,
} from '../types/studio';
import type { GatewayDispatchOptions } from '../hooks/useGatewayRealtime';
import { auditYppCompliance, createStableId, FORMAT_SPECS, validateWedikczJson } from '../utils/studioEngine';
import { runCriticAudit } from '../utils/hardcoreEngines';
import { createDefaultVeoWanSpec } from '../utils/videoDirectorEngine';
import { renderClientMotionWebm } from '../utils/clientVideoCompositor';
import { formatBytesCompact } from '../utils/videoFormatHelpers';
import { AvatarPortrait } from './StyleArtwork';
import { StoryboardPreviewPlayer } from './StoryboardPreviewPlayer';
import { HardcoreModulesPanel, type HardcoreSubView } from './HardcoreModulesPanel';
import { VeoWanVideoStudio } from './VeoWanVideoStudio';
import { VideoPlayer } from './VideoPlayer';

export type StoryboardSubTab = 'rezie' | 'veo_wan_studio' | 'preview' | HardcoreSubView;

interface StoryboardViewProps {
  project: StudioProject;
  requestedSubTab?: { tab: StoryboardSubTab; key: number };
  onUpdateProject: (updated: StudioProject) => void;
  onGoToYpp: () => void;
  onGoToChat?: () => void;
  onDispatchAndWait?: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
}

export function StoryboardView({
  project,
  requestedSubTab,
  onUpdateProject,
  onGoToYpp,
  onGoToChat,
  onDispatchAndWait,
}: StoryboardViewProps) {
  const [copiedJson, setCopiedJson] = useState(false);
  const [subTab, setSubTab] = useState<StoryboardSubTab>(requestedSubTab?.tab ?? 'rezie');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [quickRenderPct, setQuickRenderPct] = useState<number>(0);
  const [transcodingKey, setTranscodingKey] = useState<string | null>(null);
  const [actionStatus, setActionStatus] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (requestedSubTab) {
      setSubTab(requestedSubTab.tab);
    }
  }, [requestedSubTab]);

  const jsonValidation = validateWedikczJson(project.pipelineJson);
  const formattedJson = JSON.stringify(project.pipelineJson, null, 2);
  const criticReport = useMemo(() => runCriticAudit(project), [project]);

  function handleBlockTextChange(blockId: number, field: 'text' | 'subtitle_text', value: string) {
    const nextPipeline = {
      ...project.pipelineJson,
      selected_variant: {
        ...project.pipelineJson.selected_variant,
        blocks: project.pipelineJson.selected_variant.blocks.map((b) =>
          b.block_id === blockId ? { ...b, [field]: value } : b
        ),
      },
    };
    const updated: StudioProject = {
      ...project,
      pipelineJson: nextPipeline,
      yppAudit: auditYppCompliance({
        pipelineJson: nextPipeline,
        style: project.style,
        topicPrompt: project.topicPrompt,
      }),
    };
    onUpdateProject(updated);
  }

  function handleSelectAngle(angle: string) {
    const updated: StudioProject = {
      ...project,
      pipelineJson: {
        ...project.pipelineJson,
        selected_variant: {
          ...project.pipelineJson.selected_variant,
          humor_angle: angle,
        },
      },
    };
    onUpdateProject(updated);
  }

  async function runGatewayRegeneration(
    key: string,
    opts: GatewayDispatchOptions
  ) {
    if (!onDispatchAndWait) return;
    setBusyKey(key);
    setActionError(null);
    setActionStatus(null);
    try {
      const completed = await onDispatchAndWait(opts);
      const updatedProj = completed.result?.project as StudioProject | undefined;
      if (updatedProj) {
        onUpdateProject(updatedProj);
      }
      const note =
        typeof completed.result?.note === 'string'
          ? completed.result.note
          : `${opts.label || 'Regenerace'} dokončena (${completed.effectiveModel || completed.requestedModel}).`;
      setActionStatus(note);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Regenerace přes API Gateway selhala.');
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCopyJson() {
    try {
      await navigator.clipboard.writeText(formattedJson);
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setCopiedJson(false);
    }
  }

  function handleDownloadJson() {
    const blob = new Blob([formattedJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.id}_wedikcz_video.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleQuickRenderMp4() {
    setBusyKey('quick-mp4');
    setQuickRenderPct(5);
    setActionError(null);
    setActionStatus(null);
    try {
      const spec = createDefaultVeoWanSpec(project);
      const rendered = await renderClientMotionWebm({
        spec,
        project,
        onProgress: setQuickRenderPct,
      });

      const assetId = createStableId('vid');
      const assetDraft: GeneratedVideoAsset = {
        id: assetId,
        projectId: project.id,
        mode: spec.mode,
        engine: 'client_webm_compositor',
        modelUsed: 'FFmpeg MP4 + Motion Compositor',
        prompt: spec.prompt,
        compiledPrompt: spec.prompt,
        aspectRatio: spec.aspectRatio,
        durationSec: rendered.durationSec,
        resolution: `${rendered.width}x${rendered.height}`,
        fps: Math.min(30, Math.max(24, spec.fps)),
        seed: spec.seed,
        cameraMotion: spec.cameraMotion,
        physicsPreset: spec.physicsPreset,
        mediaUrl: `/api/media/${assetId}.webm`,
        mimeType: rendered.mimeType,
        hasNativeAudio: spec.enableNativeAudio,
        createdAt: new Date().toISOString(),
        sizeBytes: rendered.blob.size,
      };

      const res = await fetch('/api/studio/video-assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          asset: assetDraft,
          mediaBase64: rendered.base64,
          fileExt: 'webm',
          autoTranscodeMp4: true,
        }),
      });
      const json = (await res.json()) as {
        asset?: GeneratedVideoAsset;
        project?: StudioProject;
        error?: string;
      };
      if (!res.ok || !json.asset) {
        throw new Error(json.error || 'Render MP4 videa selhal.');
      }
      if (json.project) {
        onUpdateProject(json.project);
      } else {
        onUpdateProject({
          ...project,
          videoAssets: [json.asset, ...(project.videoAssets ?? [])].slice(0, 20),
        });
      }
      setActionStatus(
        `Video vyrenderováno do MP4 (${formatBytesCompact(json.asset.sizeBytes)}, ${rendered.durationSec} s) a připraveno ke stažení.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Render MP4 selhal.');
    } finally {
      setBusyKey(null);
      setQuickRenderPct(0);
    }
  }

  async function handleQuickTranscode(
    assetId: string,
    format: VideoExportFormat,
    quality: VideoQualityTier = 'hq'
  ) {
    setTranscodingKey(`${format}:${quality}`);
    setActionError(null);
    try {
      const res = await fetch(`/api/studio/video-assets/${assetId}/transcode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id, format, quality }),
      });
      const json = (await res.json()) as {
        asset?: GeneratedVideoAsset;
        project?: StudioProject;
        error?: string;
      };
      if (!res.ok || !json.asset) {
        throw new Error(json.error || `Převod do ${format.toUpperCase()} selhal.`);
      }
      if (json.project) {
        onUpdateProject(json.project);
      }
      setActionStatus(
        quality === 'draft'
          ? `Nízkodatový Draft náhled (${format.toUpperCase()}) byl vygenerován.`
          : `Klip převeden do ${format.toUpperCase()} (HQ).`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : `Převod do ${format.toUpperCase()} selhal.`);
    } finally {
      setTranscodingKey(null);
    }
  }

  const subTabs: Array<{ id: StoryboardSubTab; label: string }> = [
    { id: 'rezie', label: 'Režie & MadLipz' },
    { id: 'veo_wan_studio', label: 'Veo 3 / Wan 2.2 Studio' },
    { id: 'preview', label: 'Náhled & Dabing' },
    { id: 'visual_prompts', label: 'Visual Prompt (LTX/Wan)' },
    {
      id: 'critic',
      label:
        criticReport.issues.length > 0
          ? `Critic & Auto-Heal (${criticReport.checksPassed}/${criticReport.checksTotal})`
          : `Critic & Auto-Heal (${criticReport.checksTotal}/${criticReport.checksTotal})`,
    },
    { id: 'export_pack', label: 'Export & Render Pack' },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8 space-y-6">
      {/* Header summary */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            {project.pipelineJson.series_name} · {FORMAT_SPECS[project.format]?.label ?? project.format} ·{' '}
            <span className="font-mono tabular-nums">{project.pipelineJson.target_duration_sec} s</span>
          </div>
          <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            {project.title}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onGoToChat && (
            <button
              type="button"
              onClick={onGoToChat}
              data-testid="storyboard-open-chat-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <MessageSquare className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>ChatOS Režie</span>
            </button>
          )}

          <button
            type="button"
            onClick={onGoToYpp}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span className="tabular-nums">YPP skóre: {project.yppAudit.score}/100</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadJson}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>JSON Pipeline</span>
          </button>

          <button
            type="button"
            disabled={busyKey !== null}
            onClick={() => void handleQuickRenderMp4()}
            data-testid="storyboard-quick-mp4-btn"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            {busyKey === 'quick-mp4' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>
              {busyKey === 'quick-mp4'
                ? `Renderuji MP4 (${quickRenderPct}%)…`
                : 'Vyrenderovat MP4 video'}
            </span>
          </button>
        </div>
      </div>

      {/* Native MP4/WebM VideoPlayer with HQ vs Draft Low-Bitrate Source Switcher */}
      <VideoPlayer
        assets={project.videoAssets ?? []}
        onTranscode={handleQuickTranscode}
        onQuickRender={handleQuickRenderMp4}
        onOpenVeoStudio={() => setSubTab('veo_wan_studio')}
        quickRendering={busyKey === 'quick-mp4'}
        quickRenderPct={quickRenderPct}
        transcodingKey={transcodingKey}
      />

      {/* Hardcore Hub Segmented Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Hardcore produkční moduly"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-1.5"
      >
        {subTabs.map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {actionStatus && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
          {actionStatus}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
          <span>{actionError}</span>
        </div>
      )}

      {subTab === 'preview' && <StoryboardPreviewPlayer project={project} />}

      {subTab === 'veo_wan_studio' && (
        <VeoWanVideoStudio
          project={project}
          onUpdateProject={onUpdateProject}
          onDispatchAndWait={onDispatchAndWait}
        />
      )}

      {(subTab === 'visual_prompts' || subTab === 'critic' || subTab === 'export_pack') && (
        <HardcoreModulesPanel
          project={project}
          mode={subTab}
          onUpdateProject={onUpdateProject}
          onDispatchAndWait={onDispatchAndWait}
        />
      )}

      {subTab === 'rezie' && (
        <>
          {/* Layer 1: Character & Style Bible */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex items-start gap-4">
              <AvatarPortrait avatarKey={project.characterBible.avatarKey} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                    1. Character & Style Bible — {project.characterBible.name}
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                    Model: {project.modelUsed} · QC průchody: {project.qcIterations}
                  </span>
                </div>
                <p className="text-sm text-slate-700 dark:text-slate-300">{project.characterBible.voicePersona}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-800 dark:text-slate-300">Kontinuita:</strong> {project.characterBible.continuityLock}
                </p>
                <div className="pt-1 text-xs text-slate-500 dark:text-slate-400">
                  Rekvizity: {project.characterBible.props.join(' · ')}
                </div>
              </div>
            </div>
          </section>

      {/* Layer 2 & 3: MadLipz CZ Timeline Blocks & Shot List */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Editable Dubbing / Timeline Blocks */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              2. MadLipz CZ Časová osa a dabing (2–3 s bloky)
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Úhel: <strong className="text-slate-800 dark:text-slate-200">{project.pipelineJson.selected_variant.humor_angle}</strong>
            </span>
          </div>

          {project.pipelineJson.alternative_variants.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Alternativní úhly:</span>
              {project.pipelineJson.alternative_variants.map((alt) => {
                const variantKey = `variant-${alt.variant_id}`;
                const isRegenerating = busyKey === variantKey;
                return (
                  <div key={alt.variant_id} className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => handleSelectAngle(alt.humor_angle)}
                      className="px-2.5 py-1 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100"
                    >
                      {alt.humor_angle}
                    </button>
                    {onDispatchAndWait && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        title={`Přegenerovat celý scénář pro úhel „${alt.humor_angle}“`}
                        onClick={() =>
                          void runGatewayRegeneration(variantKey, {
                            taskType: 'regenerate_variant',
                            label: `Varianta: ${alt.humor_angle}`,
                            projectId: project.id,
                            payload: {
                              projectId: project.id,
                              humorAngle: alt.humor_angle,
                              instruction: alt.hook_summary,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 border-l border-slate-200 dark:border-white/10 px-2 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-600/10 disabled:opacity-50"
                      >
                        {isRegenerating ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>AI přepsat</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="divide-y divide-slate-200 dark:divide-white/[0.08]">
            {project.pipelineJson.selected_variant.blocks.map((block) => {
              const blockKey = `block-${block.block_id}`;
              const isBusy = busyKey === blockKey;
              return (
              <div
                key={block.block_id}
                className="py-4 first:pt-1 last:pb-1 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                      {block.start_sec.toFixed(1)}–{block.end_sec.toFixed(1)} s
                    </span>
                    <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200 uppercase text-[11px] tracking-wider">
                      {block.role}
                    </span>
                    <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                    <span className="text-slate-600 dark:text-slate-400">{block.speaker}</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      pauza {block.delivery.pause_after_sec}s · {block.sfx_cue ?? '[clean]'}
                    </span>
                    {onDispatchAndWait && (
                      <button
                        type="button"
                        disabled={busyKey !== null}
                        onClick={() =>
                          void runGatewayRegeneration(blockKey, {
                            taskType: 'regenerate_block',
                            label: `Regenerovat blok #${block.block_id}`,
                            projectId: project.id,
                            payload: {
                              projectId: project.id,
                              blockId: block.block_id,
                            },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
                      >
                        {isBusy ? (
                          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                        ) : (
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{isBusy ? 'Regeneruji…' : 'AI Regenerovat'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label
                    htmlFor={`block-text-${block.block_id}`}
                    className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                  >
                    Dabingová replika
                  </label>
                  <textarea
                    id={`block-text-${block.block_id}`}
                    rows={2}
                    value={block.text}
                    onChange={(e) => handleBlockTextChange(block.block_id, 'text', e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`block-sub-${block.block_id}`}
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1"
                    >
                      Titulek v bezpečné zóně
                    </label>
                    <input
                      id={`block-sub-${block.block_id}`}
                      type="text"
                      value={block.subtitle_text}
                      onChange={(e) =>
                        handleBlockTextChange(block.block_id, 'subtitle_text', e.target.value)
                      }
                      className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-col justify-end">
                    <span>
                      <strong className="text-slate-800 dark:text-slate-300">Tón:</strong> {block.delivery.tone} ({block.delivery.pace})
                    </span>
                    <span className="truncate" title={block.delivery.visual_cue}>
                      <strong className="text-slate-800 dark:text-slate-300">Střih/rty:</strong> {block.delivery.visual_cue}
                    </span>
                  </div>
                </div>
              </div>
              );
            })}
          </div>

          <div className="border-t border-slate-200 dark:border-white/[0.08] pt-3 text-xs text-slate-700 dark:text-slate-300">
            <strong className="text-slate-900 dark:text-slate-100">Smyčkový můstek (Loop Bridge):</strong>{' '}
            {project.pipelineJson.selected_variant.loop_bridge}
          </div>
        </section>

        {/* Shot List & Camera Director + Prosody + JSON */}
        <div className="lg:col-span-5 space-y-6">
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Film className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  3. Storyboard, Kamera & Prosodie
                </h2>
              </div>
              {onDispatchAndWait && (
                <button
                  type="button"
                  disabled={busyKey !== null}
                  onClick={() =>
                    void runGatewayRegeneration('shots', {
                      taskType: 'regenerate_shots',
                      label: 'Přerežírovat záběry a kameru',
                      projectId: project.id,
                      payload: { projectId: project.id },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
                >
                  {busyKey === 'shots' ? (
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>{busyKey === 'shots' ? 'Režíruji…' : 'AI Přerežírovat'}</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-200 dark:divide-white/[0.08]">
              {project.shots.map((shot) => (
                <div
                  key={shot.shotNumber}
                  className="py-3.5 first:pt-1 last:pb-1 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Záběr #{shot.shotNumber} · {shot.framing}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                      {shot.timecode} · {shot.aspectRatio}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{shot.cameraMovement}</p>
                  <p className="text-slate-600 dark:text-slate-400">{shot.visualPrompt}</p>
                  <div className="flex items-center gap-2 pt-1 text-[11px] text-blue-700 dark:text-blue-300">
                    <Volume2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{shot.sfxLayer}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                  4. Výstup pro wedikcz/video
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {jsonValidation.valid
                    ? 'Schéma validní · připraveno pro render_ypp_safe.py'
                    : `Nalezeny chyby: ${jsonValidation.errors.join(' ')}`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-slate-400 dark:hover:border-white/25"
              >
                {copiedJson ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span>Zkopírováno</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Kopírovat JSON</span>
                  </>
                )}
              </button>
            </div>

            <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0E14] p-3.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-300 studio-scroll">
              {formattedJson}
            </pre>
          </section>
        </div>
      </div>
        </>
      )}
    </div>
  );
}

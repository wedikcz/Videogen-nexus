import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Download,
  Film,
  ImagePlus,
  Layers,
  Loader2,
  RefreshCw,
  Sliders,
  Sparkles,
  Upload,
  Video,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CameraRigMotion,
  GatewayRun,
  GeneratedVideoAsset,
  LightingPresetId,
  PhysicsPresetId,
  StudioProject,
  VeoWanVideoSpec,
  VideoExportFormat,
  VideoGenerationMode,
  VideoStudioEngine,
} from '../types/studio';
import type { GatewayDispatchOptions } from '../hooks/useGatewayRealtime';
import { createStableId } from '../utils/studioEngine';
import {
  CAMERA_RIG_MOTIONS,
  LIGHTING_PRESETS,
  PHYSICS_PRESETS,
  VEO_VOICE_OPTIONS,
  VIDEO_ENGINE_SPECS,
  VIDEO_GENERATION_MODES,
  buildUnifiedVideoPrompt,
  compileLtx25PipelinePayload,
  compileWan22ComfyWorkflow,
  createDefaultVeoWanSpec,
  validateVeoOmniConstraints,
} from '../utils/videoDirectorEngine';
import {
  formatBytesCompact,
  getAvailableAssetFormats,
  pickPreferredPlayableUrl,
} from '../utils/videoFormatHelpers';
import { renderClientMotionWebm } from '../utils/clientVideoCompositor';

interface VeoWanVideoStudioProps {
  project: StudioProject;
  onUpdateProject: (updated: StudioProject) => void;
  onDispatchAndWait?: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Soubor „${file.name}“ se nepodařilo načíst.`));
    reader.readAsDataURL(file);
  });
}

function downloadJsonFile(filename: string, obj: Record<string, unknown>) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function VeoWanVideoStudio({
  project,
  onUpdateProject,
  onDispatchAndWait,
}: VeoWanVideoStudioProps) {
  const [spec, setSpec] = useState<VeoWanVideoSpec>(() => createDefaultVeoWanSpec(project));
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(
    () => project.videoAssets?.[0]?.id ?? null
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [transcodingFmt, setTranscodingFmt] = useState<VideoExportFormat | null>(null);
  const [renderPct, setRenderPct] = useState<number>(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [ttsAudioUrl, setTtsAudioUrl] = useState<string | null>(null);
  const [showCompiledPrompt, setShowCompiledPrompt] = useState(false);

  // Sync defaults cleanly when user switches active project
  useEffect(() => {
    setSpec(createDefaultVeoWanSpec(project));
    setSelectedAssetId(project.videoAssets?.[0]?.id ?? null);
    setStatusMessage(null);
    setErrorMessage(null);
  }, [project.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const assets = project.videoAssets ?? [];
  const activeAsset = assets.find((a) => a.id === selectedAssetId) ?? assets[0] ?? null;

  const compiledPrompt = useMemo(
    () => buildUnifiedVideoPrompt(spec, project),
    [spec, project]
  );

  const constraintCheck = useMemo(() => validateVeoOmniConstraints(spec), [spec]);

  function patchSpec(partial: Partial<VeoWanVideoSpec>) {
    setSpec((prev) => ({ ...prev, ...partial }));
  }

  async function handleFileUpload(
    files: FileList | null,
    target: 'start' | 'end' | 'ingredient' | 'video'
  ) {
    if (!files || files.length === 0) return;
    setErrorMessage(null);
    try {
      if (target === 'start') {
        const dataUrl = await readFileAsDataUrl(files[0]);
        patchSpec({ startKeyframeDataUrl: dataUrl });
      } else if (target === 'end') {
        const dataUrl = await readFileAsDataUrl(files[0]);
        patchSpec({ endKeyframeDataUrl: dataUrl });
      } else if (target === 'video') {
        const dataUrl = await readFileAsDataUrl(files[0]);
        patchSpec({ sourceVideoDataUrl: dataUrl });
      } else {
        const current = spec.referenceImageDataUrls ?? [];
        const added: string[] = [];
        for (const f of Array.from(files).slice(0, 6 - current.length)) {
          added.push(await readFileAsDataUrl(f));
        }
        patchSpec({ referenceImageDataUrls: [...current, ...added].slice(0, 6) });
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Nahrání souboru selhalo.');
    }
  }

  async function handleAiDirectorBlueprint() {
    if (!onDispatchAndWait) return;
    setBusyAction('blueprint');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'veo_director_blueprint',
        label: `Veo 3 / Wan 2.2 AI Režie: ${project.title.slice(0, 36)}`,
        projectId: project.id,
        payload: { projectId: project.id, spec },
        requestedModel: 'gemini-4-hydrogen',
        allowModelFallback: true,
        maxAttempts: 3,
      });

      const bp = completed.result?.blueprint as
        | {
            enhancedPrompt?: string;
            negativePrompt?: string;
            foleySfxPrompt?: string;
            ambiencePrompt?: string;
            musicCuePrompt?: string;
            dialogueText?: string;
            directorNotes?: string;
            modelUsed?: string;
          }
        | undefined;

      if (!bp) {
        throw new Error('Gateway nevrátila režijní blueprint.');
      }

      patchSpec({
        prompt: bp.enhancedPrompt || spec.prompt,
        negativePrompt: bp.negativePrompt || spec.negativePrompt,
        foleySfxPrompt: bp.foleySfxPrompt || spec.foleySfxPrompt,
        ambiencePrompt: bp.ambiencePrompt || spec.ambiencePrompt,
        musicCuePrompt: bp.musicCuePrompt || spec.musicCuePrompt,
        dialogueText: bp.dialogueText || spec.dialogueText,
      });
      setStatusMessage(
        `AI Režie (${bp.modelUsed ?? completed.effectiveModel ?? 'gemini-4-hydrogen'}): ${bp.directorNotes || 'Scéna, fyzika a zvukové vrstvy byly povýšeny.'}`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI Režie selhala.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateAiKeyframe(slot: 'start' | 'end') {
    if (!onDispatchAndWait) return;
    setBusyAction(`keyframe-${slot}`);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'veo_keyframe_image',
        label: `AI Keyframe (${slot === 'start' ? 'Start' : 'Konec'})`,
        projectId: project.id,
        payload: {
          prompt: compiledPrompt.slice(0, 900),
          aspectRatio: spec.aspectRatio,
        },
        requestedModel: 'gemini-3.1-flash-lite-image',
        allowModelFallback: false,
        maxAttempts: 1,
      });

      const kf = completed.result?.keyframe as
        | { dataUrl?: string; mediaUrl?: string; modelUsed?: string }
        | undefined;
      if (!kf?.dataUrl) {
        throw new Error('Server nevrátil keyframe snímek.');
      }

      if (slot === 'start') {
        patchSpec({ startKeyframeDataUrl: kf.dataUrl });
      } else {
        patchSpec({ endKeyframeDataUrl: kf.dataUrl });
      }
      setStatusMessage(`AI Keyframe (${slot}) vygenerován přes ${kf.modelUsed ?? 'gemini-3.1-flash-lite-image'}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Generování AI Keyframu selhalo.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateTtsAudio() {
    if (!onDispatchAndWait) return;
    setBusyAction('tts');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'veo_tts_audio',
        label: `Veo 3 TTS Dabing (${spec.voiceName})`,
        projectId: project.id,
        payload: {
          dialogueText: spec.dialogueText,
          voiceName: spec.voiceName,
          actingStyle: spec.voiceActingStyle,
          backchannelTags: spec.backchannelTags,
        },
        requestedModel: 'gemini-3.8-flash-lite-tts',
        allowModelFallback: false,
        maxAttempts: 1,
      });
      const tts = completed.result?.tts as { audioUrl?: string; modelUsed?: string } | undefined;
      if (!tts?.audioUrl) {
        throw new Error('Server nevrátil WAV audio stopu.');
      }
      setTtsAudioUrl(tts.audioUrl);
      setStatusMessage(`WAV dabing vygenerován přes ${tts.modelUsed ?? 'gemini-3.8-flash-lite-tts'}.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Generování TTS dabingu selhalo.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleGenerateOmniServerVideo() {
    if (!onDispatchAndWait) return;
    if (!constraintCheck.valid) {
      setErrorMessage(constraintCheck.errors[0]);
      return;
    }
    setBusyAction('omni');
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const taskType = spec.mode === 'extend_video' ? 'veo_video_extend' : 'veo_video_generate';
      const completed = await onDispatchAndWait({
        taskType,
        label: `Veo Omni Flash (${spec.mode}, ${constraintCheck.clampedDurationSec}s)`,
        projectId: project.id,
        payload: {
          projectId: project.id,
          spec,
          parentAssetId: activeAsset?.id,
        },
        requestedModel: 'gemini-omni-1.2-flash',
        allowModelFallback: false,
        maxAttempts: 1,
      });

      const updatedProj = completed.result?.project as StudioProject | undefined;
      const createdAsset = completed.result?.asset as GeneratedVideoAsset | undefined;
      if (updatedProj) {
        onUpdateProject(updatedProj);
      } else if (createdAsset) {
        onUpdateProject({
          ...project,
          videoAssets: [createdAsset, ...(project.videoAssets ?? [])].slice(0, 20),
        });
      }
      if (createdAsset) {
        setSelectedAssetId(createdAsset.id);
      }
      setStatusMessage(
        `Veo Omni Flash dokončil render videa (${createdAsset?.durationSec ?? spec.durationSec}s @ ${spec.resolution}).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Serverový render přes Veo Omni Flash selhal.'
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRenderClientMotionWebm() {
    setBusyAction('webm');
    setRenderPct(2);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const rendered = await renderClientMotionWebm({
        spec,
        project,
        onProgress: setRenderPct,
      });

      const assetId = createStableId('webm');
      const assetDraft: GeneratedVideoAsset = {
        id: assetId,
        projectId: project.id,
        mode: spec.mode,
        engine: 'client_webm_compositor',
        modelUsed: 'Client Motion Compositor (WebM + WebAudio)',
        prompt: spec.prompt,
        compiledPrompt,
        aspectRatio: spec.aspectRatio,
        durationSec: rendered.durationSec,
        resolution: `${rendered.width}x${rendered.height}`,
        fps: Math.min(30, Math.max(24, spec.fps)),
        seed: spec.seed,
        cameraMotion: spec.cameraMotion,
        physicsPreset: spec.physicsPreset,
        mediaUrl: `/api/media/${assetId}.webm`,
        mimeType: rendered.mimeType,
        audioUrl: ttsAudioUrl ?? undefined,
        parentAssetId:
          spec.mode === 'extend_video' || spec.mode === 'video_to_video'
            ? activeAsset?.id
            : undefined,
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
        }),
      });
      const json = (await res.json()) as {
        asset?: GeneratedVideoAsset;
        project?: StudioProject;
        error?: string;
      };
      if (!res.ok || !json.asset) {
        throw new Error(json.error || 'Uložení vyrenderovaného WebM videa selhalo.');
      }

      if (json.project) {
        onUpdateProject(json.project);
      } else {
        onUpdateProject({
          ...project,
          videoAssets: [json.asset, ...(project.videoAssets ?? [])].slice(0, 20),
        });
      }
      setSelectedAssetId(json.asset.id);
      const readyExts = (json.asset.variants ?? []).map((v) => v.format.toUpperCase()).join(' + ') || 'MP4';
      setStatusMessage(
        `Vyrenderován skutečný klip (${readyExts} · ${formatBytesCompact(json.asset.sizeBytes)}, ${rendered.durationSec} s) a uložen do trezoru projektu.`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Lokální WebM/MP4 render videa selhal.'
      );
    } finally {
      setBusyAction(null);
      setRenderPct(0);
    }
  }

  async function handleTranscodeAsset(assetId: string, format: VideoExportFormat) {
    setTranscodingFmt(format);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await fetch(`/api/studio/video-assets/${assetId}/transcode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: project.id, format }),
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
      } else {
        onUpdateProject({
          ...project,
          videoAssets: (project.videoAssets ?? []).map((a) =>
            a.id === assetId ? json.asset! : a
          ),
        });
      }
      setStatusMessage(
        `Klip převeden přes FFmpeg do formátu ${format.toUpperCase()} (${formatBytesCompact(
          json.asset.variants?.find((v) => v.format === format)?.sizeBytes
        )}).`
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : `Transkódování do ${format.toUpperCase()} selhalo.`
      );
    } finally {
      setTranscodingFmt(null);
    }
  }

  function handleUseAssetForAction(asset: GeneratedVideoAsset, mode: 'video_to_video' | 'extend_video') {
    patchSpec({
      mode,
      aspectRatio: asset.aspectRatio,
      sourceVideoMediaUrl: asset.mediaUrl,
      previousInteractionId: asset.interactionId,
      prompt:
        mode === 'extend_video'
          ? `Plynulé navázání dalších ${spec.durationSec}s po záběru „${asset.prompt.slice(0, 60)}“ s gradací pohybu.`
          : `Přestylování a relight klipu: ${asset.prompt}`,
    });
    setStatusMessage(
      mode === 'extend_video'
        ? `Klip ${asset.id} připraven pro návazné prodloužení (${asset.interactionId ? 'včetně interactionId' : 'přes zdrojové video'}).`
        : `Klip ${asset.id} načten do Video → Video editoru.`
    );
  }

  return (
    <div className="space-y-6" data-testid="veo-wan-video-studio">
      {/* Studio Sub-Header & Generation Mode Tabs */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>VEO 3 · WAN 2.2 14B MoE · LTX 2.5 · OMNI FLASH VIDEO STUDIO</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-slate-50">
              Kompletní video generace, keyframe interpolace, fyzika & synchronní zvuk
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Plná parita funkcí Veo 3 a Wan 2.2: Text/Obrázek/Start+Konec/6× Reference/V2V/Extension + reálný prohlížečový WebM Motion Render i export ComfyUI grafů.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                downloadJsonFile(
                  `${project.id}_wan22_comfyui.json`,
                  compileWan22ComfyWorkflow(spec, project)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Wan 2.2 ComfyUI JSON</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadJsonFile(
                  `${project.id}_ltx25_pipeline.json`,
                  compileLtx25PipelinePayload(spec, project)
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>LTX 2.5 JSON</span>
            </button>
          </div>
        </div>

        {/* 6 Video Generation Modes */}
        <div
          role="tablist"
          aria-label="Režim generování videa"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {VIDEO_GENERATION_MODES.map((m) => {
            const active = spec.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`video-mode-${m.id}`}
                onClick={() => patchSpec({ mode: m.id as VideoGenerationMode })}
                className={`rounded-xl border px-3 py-2.5 text-left transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/60 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-white/20'
                }`}
              >
                <div className="text-xs font-semibold truncate">{m.label}</div>
                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {m.shortDesc}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {statusMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          data-testid="veo-studio-error"
          className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Main 12-Column Workbench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left 7 Cols: Prompt, Visual Inputs, Camera/Physics Rig & Native Audio */}
        <div className="lg:col-span-7 space-y-6">
          {/* Block 1: Prompt & Engine Target */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                1. Scéna, režijní prompt & výběr enginu
              </h3>
              {onDispatchAndWait && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleAiDirectorBlueprint()}
                  data-testid="veo-ai-director-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
                >
                  {busyAction === 'blueprint' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === 'blueprint' ? 'Navrhuji režii…' : 'AI Režie (Veo 3 + Wan 2.2)'}
                  </span>
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="veo-engine-select"
                  className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1"
                >
                  Cílový generativní engine
                </label>
                <select
                  id="veo-engine-select"
                  value={spec.engine}
                  onChange={(e) => patchSpec({ engine: e.target.value as VideoStudioEngine })}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {VIDEO_ENGINE_SPECS.map((eng) => (
                    <option key={eng.id} value={eng.id}>
                      {eng.label} — {eng.subtitle}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div>
                  <label htmlFor="veo-aspect" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    Poměr stran
                  </label>
                  <select
                    id="veo-aspect"
                    value={spec.aspectRatio}
                    onChange={(e) =>
                      patchSpec({ aspectRatio: e.target.value as '16:9' | '9:16' })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    <option value="9:16">9:16</option>
                    <option value="16:9">16:9</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="veo-duration" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    Stopáž
                  </label>
                  <select
                    id="veo-duration"
                    value={spec.durationSec}
                    onChange={(e) => patchSpec({ durationSec: Number(e.target.value) })}
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    {[3, 5, 8, 10, 12, 15].map((sec) => (
                      <option key={sec} value={sec}>
                        {sec}s
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="veo-res" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    Rozlišení
                  </label>
                  <select
                    id="veo-res"
                    value={spec.resolution}
                    onChange={(e) =>
                      patchSpec({
                        resolution: e.target.value as VeoWanVideoSpec['resolution'],
                      })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    <option value="360p">360p</option>
                    <option value="720p">720p</option>
                    <option value="1080p">1080p</option>
                    <option value="4k">4K</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="veo-fps" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    FPS
                  </label>
                  <select
                    id="veo-fps"
                    value={spec.fps}
                    onChange={(e) =>
                      patchSpec({ fps: Number(e.target.value) as 24 | 30 | 60 })
                    }
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                  >
                    <option value={24}>24</option>
                    <option value={30}>30</option>
                    <option value={60}>60</option>
                  </select>
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="veo-prompt" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Hlavní vizuální & akční prompt
              </label>
              <textarea
                id="veo-prompt"
                rows={3}
                value={spec.prompt}
                onChange={(e) => patchSpec({ prompt: e.target.value })}
                placeholder="Popište objekt, akci, prostředí, materiály a emoci v záběru…"
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="veo-negative" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Negativní zábrany (Anti-Morphing / Anti-Watermark)
              </label>
              <input
                id="veo-negative"
                type="text"
                value={spec.negativePrompt}
                onChange={(e) => patchSpec({ negativePrompt: e.target.value })}
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 font-mono text-xs text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Keyframe / Reference / Video Uploaders based on selected mode */}
            {(spec.mode === 'image_to_video' || spec.mode === 'first_last_frame') && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-200 dark:border-white/[0.06] pt-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      Startovní Keyframe
                    </span>
                    {onDispatchAndWait && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleGenerateAiKeyframe('start')}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                      >
                        <Sparkles className="h-3 w-3" aria-hidden="true" />
                        <span>AI Keyframe</span>
                      </button>
                    )}
                  </div>
                  <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3 py-3 text-xs text-slate-600 dark:text-slate-300 hover:border-blue-500/50">
                    <ImagePlus className="h-4 w-4" aria-hidden="true" />
                    <span>{spec.startKeyframeDataUrl ? 'Nahradit startovní snímek' : 'Nahrát startovní obrázek'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="sr-only"
                      onChange={(e) => void handleFileUpload(e.target.files, 'start')}
                    />
                  </label>
                  {spec.startKeyframeDataUrl && (
                    <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
                      <img
                        src={spec.startKeyframeDataUrl}
                        alt="Startovní keyframe"
                        className="h-28 w-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => patchSpec({ startKeyframeDataUrl: undefined })}
                        aria-label="Odebrat startovní keyframe"
                        className="absolute right-1.5 top-1.5 rounded-md bg-slate-900/80 p-1 text-white"
                      >
                        <X className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>

                {spec.mode === 'first_last_frame' && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        Koncový Keyframe (Cíl morfu)
                      </span>
                      {onDispatchAndWait && (
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() => void handleGenerateAiKeyframe('end')}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          <span>AI Keyframe</span>
                        </button>
                      )}
                    </div>
                    <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3 py-3 text-xs text-slate-600 dark:text-slate-300 hover:border-blue-500/50">
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      <span>{spec.endKeyframeDataUrl ? 'Nahradit koncový snímek' : 'Nahrát koncový obrázek'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => void handleFileUpload(e.target.files, 'end')}
                      />
                    </label>
                    {spec.endKeyframeDataUrl && (
                      <div className="relative overflow-hidden rounded-xl border border-slate-200 dark:border-white/10">
                        <img
                          src={spec.endKeyframeDataUrl}
                          alt="Koncový keyframe"
                          className="h-28 w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => patchSpec({ endKeyframeDataUrl: undefined })}
                          aria-label="Odebrat koncový keyframe"
                          className="absolute right-1.5 top-1.5 rounded-md bg-slate-900/80 p-1 text-white"
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {spec.mode === 'ingredients' && (
              <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.06] pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Reference Ingredients ({spec.referenceImageDataUrls?.length ?? 0}/6 obrázků)
                  </span>
                  <label className="cursor-pointer font-medium text-blue-600 dark:text-blue-400 hover:underline">
                    + Přidat obrázky
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      className="sr-only"
                      onChange={(e) => void handleFileUpload(e.target.files, 'ingredient')}
                    />
                  </label>
                </div>
                {(spec.referenceImageDataUrls?.length ?? 0) > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                    {spec.referenceImageDataUrls?.map((url, idx) => (
                      <div key={idx} className="relative overflow-hidden rounded-lg border border-slate-200 dark:border-white/10">
                        <img src={url} alt={`Reference #${idx + 1}`} className="h-16 w-full object-cover" />
                        <button
                          type="button"
                          aria-label={`Odebrat referenci ${idx + 1}`}
                          onClick={() =>
                            patchSpec({
                              referenceImageDataUrls: (spec.referenceImageDataUrls ?? []).filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="absolute right-1 top-1 rounded bg-slate-900/80 p-0.5 text-white"
                        >
                          <X className="h-2.5 w-2.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {(spec.mode === 'video_to_video' || spec.mode === 'extend_video') && (
              <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.06] pt-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    Zdrojový klip ({spec.previousInteractionId ? `Interaction ${spec.previousInteractionId.slice(0, 12)}…` : spec.sourceVideoMediaUrl || (spec.sourceVideoDataUrl ? 'Nahrané video' : 'Nevybráno')})
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Nahrát .mp4/.webm klip</span>
                    <input
                      type="file"
                      accept="video/*"
                      className="sr-only"
                      onChange={(e) => void handleFileUpload(e.target.files, 'video')}
                    />
                  </label>
                </div>
              </div>
            )}
          </section>

          {/* Block 2: Wan 2.2 / Veo 3 Camera Rig, Optics, Lighting & Physics */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Camera className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  2. Kamera, optika, Motion Brush & Wan 2.2 Fyzika
                </h3>
              </div>
              <button
                type="button"
                onClick={() => patchSpec({ seed: Math.floor(100000 + Math.random() * 899999) })}
                className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                <span className="tabular-nums">Seed #{spec.seed}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label htmlFor="veo-cam-path" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Pohyb kamery (Camera Rig)
                </label>
                <select
                  id="veo-cam-path"
                  value={spec.cameraMotion}
                  onChange={(e) => patchSpec({ cameraMotion: e.target.value as CameraRigMotion })}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(CAMERA_RIG_MOTIONS) as CameraRigMotion[]).map((k) => (
                    <option key={k} value={k}>
                      {CAMERA_RIG_MOTIONS[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="veo-physics" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Fyzikální model (Wan 2.2)
                </label>
                <select
                  id="veo-physics"
                  value={spec.physicsPreset}
                  onChange={(e) => patchSpec({ physicsPreset: e.target.value as PhysicsPresetId })}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(PHYSICS_PRESETS) as PhysicsPresetId[]).map((k) => (
                    <option key={k} value={k}>
                      {PHYSICS_PRESETS[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="veo-lighting" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Světelná atmosféra
                </label>
                <select
                  id="veo-lighting"
                  value={spec.lighting}
                  onChange={(e) => patchSpec({ lighting: e.target.value as LightingPresetId })}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {(Object.keys(LIGHTING_PRESETS) as LightingPresetId[]).map((k) => (
                    <option key={k} value={k}>
                      {LIGHTING_PRESETS[k].label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="veo-lens" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Ohnisko objektivu
                </label>
                <select
                  id="veo-lens"
                  value={spec.lensFocalMm}
                  onChange={(e) =>
                    patchSpec({
                      lensFocalMm: Number(e.target.value) as VeoWanVideoSpec['lensFocalMm'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  {[14, 24, 35, 50, 85, 135].map((mm) => (
                    <option key={mm} value={mm}>
                      {mm} mm
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="veo-brush" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Motion Brush (Zóna pohybu)
                </label>
                <select
                  id="veo-brush"
                  value={spec.motionBrushZone}
                  onChange={(e) =>
                    patchSpec({
                      motionBrushZone: e.target.value as VeoWanVideoSpec['motionBrushZone'],
                    })
                  }
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="full_frame">Celý záběr (Full Frame)</option>
                  <option value="subject_foreground">Postava & mimika (Popředí)</option>
                  <option value="camera_background">Parallax & Pozadí</option>
                  <option value="hands_props">Ruce & Rekvizity (Artikulace)</option>
                </select>
              </div>

              <div>
                <label htmlFor="veo-cfg" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  CFG Guidance ({spec.cfgScale.toFixed(1)})
                </label>
                <input
                  id="veo-cfg"
                  type="range"
                  min={3.5}
                  max={12}
                  step={0.5}
                  value={spec.cfgScale}
                  onChange={(e) => patchSpec({ cfgScale: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 dark:border-white/[0.06] pt-3">
              <div className="flex-1 min-w-[200px]">
                <label htmlFor="veo-intensity" className="flex justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  <span>Intenzita pohybu kamery & akce</span>
                  <span className="font-mono tabular-nums">{spec.motionIntensity} / 10</span>
                </label>
                <input
                  id="veo-intensity"
                  type="range"
                  min={1}
                  max={10}
                  value={spec.motionIntensity}
                  onChange={(e) => patchSpec({ motionIntensity: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={spec.temporalAntiFlicker}
                  onChange={(e) => patchSpec({ temporalAntiFlicker: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span>Temporální Anti-Flicker & Texture Lock</span>
              </label>
            </div>
          </section>

          {/* Block 3: Veo 3 Native Audio, Lip-Sync & Foley */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  3. Veo 3 Nativní Zvuk, Lip-Sync & Foley Desk
                </h3>
              </div>

              <div className="flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={spec.enableNativeAudio}
                    onChange={(e) => patchSpec({ enableNativeAudio: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-blue-600"
                  />
                  <span>Generovat zvuk</span>
                </label>

                {onDispatchAndWait && (
                  <button
                    type="button"
                    disabled={!spec.enableNativeAudio || busyAction !== null}
                    onClick={() => void handleGenerateTtsAudio()}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50"
                  >
                    {busyAction === 'tts' ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Volume2 className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>TTS Dabing (WAV)</span>
                  </button>
                )}
              </div>
            </div>

            {spec.enableNativeAudio && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="veo-voice" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      Hlasová persona (Lip-Sync / 3.8 TTS)
                    </label>
                    <select
                      id="veo-voice"
                      value={spec.voiceName}
                      onChange={(e) =>
                        patchSpec({
                          voiceName: e.target.value as VeoWanVideoSpec['voiceName'],
                        })
                      }
                      className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                    >
                      {VEO_VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="veo-acting" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      Herecká dikce (Speech Style)
                    </label>
                    <input
                      id="veo-acting"
                      type="text"
                      value={spec.voiceActingStyle}
                      onChange={(e) => patchSpec({ voiceActingStyle: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="veo-dialogue" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                    Synchronizovaný dialog & titulky v bezpečné zóně
                  </label>
                  <input
                    id="veo-dialogue"
                    type="text"
                    value={spec.dialogueText}
                    onChange={(e) => patchSpec({ dialogueText: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="veo-foley" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      Foley SFX vrstva
                    </label>
                    <input
                      id="veo-foley"
                      type="text"
                      value={spec.foleySfxPrompt}
                      onChange={(e) => patchSpec({ foleySfxPrompt: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label htmlFor="veo-music" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                      Hudba / Lyria Cue & Atmosféra
                    </label>
                    <input
                      id="veo-music"
                      type="text"
                      value={spec.musicCuePrompt}
                      onChange={(e) => patchSpec({ musicCuePrompt: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>

                {ttsAudioUrl && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-2.5 flex items-center justify-between gap-3">
                    <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                      WAV Dabing připraven:
                    </span>
                    <audio controls src={ttsAudioUrl} className="h-8 flex-1" />
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Execute Actions, Live Video Player & Clip Vault */}
        <div className="lg:col-span-5 space-y-6">
          {/* Render & Execution Controls */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                4. Render & Publikace klipu
              </h3>
              <button
                type="button"
                onClick={() => setShowCompiledPrompt((v) => !v)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
              >
                <Sliders className="h-3 w-3" aria-hidden="true" />
                <span>{showCompiledPrompt ? 'Skrýt kompilovaný prompt' : 'Kompilovaný prompt'}</span>
              </button>
            </div>

            {showCompiledPrompt && (
              <pre className="max-h-40 overflow-auto studio-scroll rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 whitespace-pre-wrap break-words">
                {compiledPrompt}
              </pre>
            )}

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleRenderClientMotionWebm()}
                data-testid="render-client-webm-btn"
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                {busyAction === 'webm' ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Film className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {busyAction === 'webm'
                    ? `Renderuji MP4 + WebM video (${renderPct}%)…`
                    : 'Renderovat Motion Video (MP4 + WebM)'}
                </span>
              </button>

              {onDispatchAndWait && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleGenerateOmniServerVideo()}
                  data-testid="render-veo-omni-btn"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-4 py-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 hover:border-blue-500/50 disabled:opacity-50 transition-colors"
                >
                  {busyAction === 'omni' ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  )}
                  <span>
                    {busyAction === 'omni'
                      ? 'Volám Veo / Omni Flash…'
                      : spec.mode === 'extend_video'
                        ? 'Prodloužit přes Veo Omni Flash (Server)'
                        : 'Generovat přes Veo Omni Flash (Server)'}
                  </span>
                </button>
              )}
            </div>

            {!constraintCheck.valid && (
              <div className="rounded-lg bg-amber-500/10 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
                {constraintCheck.errors.join(' ')}
              </div>
            )}
          </section>

          {/* Active Video Preview & Clip Vault */}
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Náhled & Video Trezor klipu ({assets.length})
                </h3>
              </div>
            </div>

            {activeAsset ? (
              (() => {
                const playable = pickPreferredPlayableUrl(activeAsset);
                const formatCatalog = getAvailableAssetFormats(activeAsset);
                return (
                  <div className="space-y-3" data-testid="video-asset-player">
                    <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950">
                      <video
                        key={playable.mediaUrl}
                        src={playable.mediaUrl}
                        controls
                        playsInline
                        className={`w-full ${
                          activeAsset.aspectRatio === '9:16' ? 'max-h-[420px] mx-auto' : 'aspect-video'
                        }`}
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                      <span>
                        {playable.format.toUpperCase()} · {activeAsset.resolution} · {activeAsset.durationSec}s @{' '}
                        {activeAsset.fps}fps
                      </span>
                      <span>
                        {formatBytesCompact(activeAsset.sizeBytes)}
                      </span>
                    </div>

                    {/* Multi-Format Export & Transcoding Bar */}
                    <div
                      className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-3 space-y-2"
                      data-testid="video-format-export-grid"
                    >
                      <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        Exportní formáty videa (FFmpeg Multi-Format)
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {formatCatalog.map((entry) => (
                          <div
                            key={entry.format}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] px-2.5 py-2"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                {entry.label}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                                {entry.variant
                                  ? `${entry.variant.codecLabel} · ${formatBytesCompact(entry.variant.sizeBytes)}`
                                  : 'Připraveno k převodu'}
                              </div>
                            </div>
                            {entry.variant ? (
                              <a
                                href={entry.variant.mediaUrl}
                                download={`${activeAsset.id}.${entry.format}`}
                                data-testid={`download-${entry.format}-link`}
                                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500 shrink-0"
                              >
                                <Download className="h-3 w-3" aria-hidden="true" />
                                <span>{entry.shortTag}</span>
                              </a>
                            ) : (
                              <button
                                type="button"
                                disabled={transcodingFmt !== null}
                                onClick={() => void handleTranscodeAsset(activeAsset.id, entry.format)}
                                data-testid={`transcode-${entry.format}-btn`}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 shrink-0"
                              >
                                {transcodingFmt === entry.format && (
                                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                                )}
                                <span>Převést</span>
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={playable.mediaUrl}
                        download={`${activeAsset.id}.${playable.format}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold hover:opacity-90"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Stáhnout {playable.format.toUpperCase()}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleUseAssetForAction(activeAsset, 'extend_video')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40"
                      >
                        <span>Prodloužit (+s)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUseAssetForAction(activeAsset, 'video_to_video')}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40"
                      >
                        <span>Edit (V2V)</span>
                      </button>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Zatím zde není žádný vyrenderovaný videoklip. Spusťte{' '}
                <strong>Renderovat Motion Video (MP4 + WebM)</strong> nebo{' '}
                <strong>Veo Omni Flash (Server)</strong>.
              </div>
            )}

            {assets.length > 1 && (
              <div className="divide-y divide-slate-200 dark:divide-white/[0.06] border-t border-slate-200 dark:border-white/[0.08] pt-2">
                {assets.map((asset) => {
                  const selected = activeAsset?.id === asset.id;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      onClick={() => setSelectedAssetId(asset.id)}
                      className={`w-full flex items-center justify-between gap-2 py-2 px-2 text-left text-xs rounded-lg transition-colors ${
                        selected
                          ? 'bg-blue-600/10 text-blue-700 dark:text-blue-300'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="truncate font-medium">
                        {asset.mode} · {asset.prompt.slice(0, 38)}
                      </span>
                      <span className="font-mono text-[11px] shrink-0 tabular-nums">
                        {asset.durationSec}s · {asset.aspectRatio}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Camera,
  CheckCircle2,
  Download,
  Film,
  Image as ImageIcon,
  Lock,
  Play,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Sliders,
  Sparkles,
  Video,
} from 'lucide-react';
import type {
  ChronosCharacter,
  GenerationJob,
  GenerationTaskType,
  PromptScoreBreakdown,
  ShotCameraMotion,
  VideoProviderType,
  WorldModel,
} from '../types/chronos';
import type { ChronosClusterSettings } from '../services/chronosApi';

export interface ChronosGeneratorDispatchPayload {
  prompt: string;
  negativePrompt: string;
  provider: VideoProviderType;
  taskType: GenerationTaskType;
  worldId?: string;
  locationId?: string;
  characterIds?: string[];
  referenceImageUrl?: string;
  aspectRatio: '9:16' | '16:9' | '1:1' | '21:9';
  fps: number;
  durationSeconds: number;
  cameraMotion: ShotCameraMotion['type'];
  seed: number;
  steps: number;
  cfgScale: number;
  denoiseStrength: number;
  motionBucketId: number;
}

export interface CompiledPreviewState {
  compiledPrompt: string;
  compiledNegativePrompt: string;
  injectedAnchors: string[];
  resolvedSeed: number;
  score: PromptScoreBreakdown;
  consistency?: {
    score: number;
    warnings: string[];
    passed: boolean;
  };
}

interface ChronosGeneratorStudioProps {
  worlds: WorldModel[];
  characters: ChronosCharacter[];
  clusterSettings: ChronosClusterSettings | null;
  selectedProvider: VideoProviderType;
  onSelectProvider: (provider: VideoProviderType) => void;
  prompt: string;
  onChangePrompt: (value: string) => void;
  negativePrompt: string;
  onChangeNegativePrompt: (value: string) => void;
  taskType: GenerationTaskType;
  onChangeTaskType: (task: GenerationTaskType) => void;
  selectedWorldId: string;
  onChangeWorldId: (worldId: string) => void;
  selectedLocationId: string;
  onChangeLocationId: (locationId: string) => void;
  selectedCharacterIds: string[];
  onToggleCharacterId: (characterId: string) => void;
  referenceImageUrl: string;
  onChangeReferenceImageUrl: (url: string) => void;
  isDispatching: boolean;
  jobs: GenerationJob[];
  activeArtifactVideo: string | null;
  activeArtifactDraftVideo: string | null;
  activeArtifactThumb: string | null;
  activeArtifactMeta?: GenerationJob['artifact'] | null;
  focusRequestKey: number;
  onDispatch: (payload: ChronosGeneratorDispatchPayload) => Promise<void> | void;
  onCompilePreview: (payload: {
    prompt: string;
    negativePrompt: string;
    provider: VideoProviderType;
    worldId?: string;
    locationId?: string;
    characterIds?: string[];
    cameraMotion: ShotCameraMotion['type'];
    aspectRatio: '9:16' | '16:9' | '1:1' | '21:9';
    seed: number;
  }) => Promise<CompiledPreviewState | null>;
  onSyncToStoryboard?: (videoUrl: string, draftUrl?: string, promptUsed?: string) => void;
}

const PROVIDERS: Array<{ id: VideoProviderType; label: string; spec: string }> = [
  { id: 'wan2.2', label: 'WAN 2.2', spec: '8K Fyzika & Filmový Pohyb' },
  { id: 'hunyuan', label: 'HunyuanVideo', spec: 'Lip-Sync & 60fps Výrazy' },
  { id: 'cogvideox', label: 'CogVideoX', spec: 'Rychlé Trajektorie' },
  { id: 'comfyui', label: 'ComfyUI', spec: 'ControlNet & LoRA Node' },
  { id: 'flux', label: 'Flux Video', spec: 'Materiály & Světelné Odlesky' },
  { id: 'chronos_model', label: 'ChronosModel', spec: 'World-State Latent Lock' },
];

const TASK_MODES: Array<{ id: GenerationTaskType; label: string }> = [
  { id: 'generate', label: 'Text / World-to-Video' },
  { id: 'upscale', label: 'Upscale 4K / 8K' },
  { id: 'edit', label: 'Edit / Stylizace' },
  { id: 'extend', label: 'Extend (+2.5 s)' },
  { id: 'inpaint', label: 'Inpaint Oblasti' },
  { id: 'outpaint', label: 'Outpaint Formátu' },
  { id: 'consistency_check', label: 'Consistency Keypoint Audit' },
];

const CAMERA_MOTIONS: Array<{ id: ShotCameraMotion['type']; label: string }> = [
  { id: 'dolly_in', label: 'Dolly In (Přiblížení)' },
  { id: 'dolly_out', label: 'Dolly Out (Oddálení)' },
  { id: 'arc_orbit', label: 'Arc Orbit (Obkroužení)' },
  { id: 'pan_left', label: 'Pan Vlevo' },
  { id: 'pan_right', label: 'Pan Vpravo' },
  { id: 'tilt_up', label: 'Tilt Vzhůru' },
  { id: 'whip_pan', label: 'Whip Pan (Rychlý střih)' },
  { id: 'drone_flythrough', label: 'Drone Flythrough' },
  { id: 'static', label: 'Static (Zafixovaný stativ)' },
];

export function ChronosGeneratorStudio({
  worlds,
  characters,
  clusterSettings,
  selectedProvider,
  onSelectProvider,
  prompt,
  onChangePrompt,
  negativePrompt,
  onChangeNegativePrompt,
  taskType,
  onChangeTaskType,
  selectedWorldId,
  onChangeWorldId,
  selectedLocationId,
  onChangeLocationId,
  selectedCharacterIds,
  onToggleCharacterId,
  referenceImageUrl,
  onChangeReferenceImageUrl,
  isDispatching,
  jobs,
  activeArtifactVideo,
  activeArtifactDraftVideo,
  activeArtifactThumb,
  activeArtifactMeta,
  focusRequestKey,
  onDispatch,
  onCompilePreview,
  onSyncToStoryboard,
}: ChronosGeneratorStudioProps) {
  const sectionRef = useRef<HTMLDivElement | null>(null);
  const promptInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9' | '1:1' | '21:9'>('9:16');
  const [cameraMotion, setCameraMotion] = useState<ShotCameraMotion['type']>('dolly_in');
  const [fps, setFps] = useState<number>(24);
  const [durationSeconds, setDurationSeconds] = useState<number>(2.4);
  const [steps, setSteps] = useState<number>(36);
  const [cfgScale, setCfgScale] = useState<number>(7.2);
  const [seed, setSeed] = useState<number>(9481726);
  const [denoiseStrength, setDenoiseStrength] = useState<number>(0.68);
  const [motionBucketId, setMotionBucketId] = useState<number>(127);

  const [compiledPreview, setCompiledPreview] = useState<CompiledPreviewState | null>(null);
  const [isCompiling, setIsCompiling] = useState(false);
  const [videoQuality, setVideoQuality] = useState<'hq' | 'draft'>('hq');
  const [isHighlighted, setIsHighlighted] = useState(false);

  const activeWorld = worlds.find((w) => w.id === selectedWorldId) ?? worlds[0];
  const worldLocations = activeWorld?.locations ?? [];
  const activeJobs = jobs.filter((j) => j.status === 'processing' || j.status === 'queued');
  const latestRunningJob = activeJobs[0];

  useEffect(() => {
    if (focusRequestKey > 0) {
      sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      const focusTimer = setTimeout(() => {
        promptInputRef.current?.focus();
      }, 180);
      setIsHighlighted(true);
      const clearTimer = setTimeout(() => {
        setIsHighlighted(false);
      }, 1500);
      return () => {
        clearTimeout(focusTimer);
        clearTimeout(clearTimer);
      };
    }
  }, [focusRequestKey]);

  useEffect(() => {
    if (!activeArtifactDraftVideo && videoQuality === 'draft') {
      setVideoQuality('hq');
    }
  }, [activeArtifactDraftVideo, videoQuality]);

  const currentVideoSrc =
    videoQuality === 'draft' && activeArtifactDraftVideo
      ? activeArtifactDraftVideo
      : activeArtifactVideo;

  async function handleRunCompile() {
    setIsCompiling(true);
    try {
      const res = await onCompilePreview({
        prompt,
        negativePrompt,
        provider: selectedProvider,
        worldId: selectedWorldId || activeWorld?.id,
        locationId: selectedLocationId || worldLocations[0]?.id,
        characterIds: selectedCharacterIds,
        cameraMotion,
        aspectRatio,
        seed,
      });
      if (res) {
        setCompiledPreview(res);
      }
    } finally {
      setIsCompiling(false);
    }
  }

  function handleLockPrimaryCharacterSeed() {
    const primaryChar =
      characters.find((c) => selectedCharacterIds.includes(c.id)) ?? characters[0];
    if (primaryChar) {
      setSeed(primaryChar.appearance.seedAnchor);
    }
  }

  function handleSubmitDispatch() {
    void onDispatch({
      prompt,
      negativePrompt,
      provider: selectedProvider,
      taskType,
      worldId: selectedWorldId || activeWorld?.id,
      locationId: selectedLocationId || worldLocations[0]?.id,
      characterIds: selectedCharacterIds,
      referenceImageUrl: referenceImageUrl.trim() || undefined,
      aspectRatio,
      fps,
      durationSeconds,
      cameraMotion,
      seed,
      steps,
      cfgScale,
      denoiseStrength,
      motionBucketId,
    });
  }

  const requiresReferenceInput =
    taskType === 'upscale' ||
    taskType === 'edit' ||
    taskType === 'extend' ||
    taskType === 'inpaint' ||
    taskType === 'outpaint';

  return (
    <div
      ref={sectionRef}
      data-testid="chronos-generator-studio"
      tabIndex={-1}
      className={`scroll-mt-28 rounded-xl border bg-white dark:bg-[#121622] p-6 shadow-xs transition-all focus:outline-none ${
        isHighlighted
          ? 'border-indigo-500 ring-2 ring-indigo-500/35'
          : 'border-slate-200 dark:border-white/10'
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Video className="h-5 w-5 text-indigo-500" aria-hidden="true" />
            <span>Generační Studio: World-Model Video Engine</span>
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Přímé spojení World kánonů, Character Seed kotev a multi-provider GPU orchestrace (WAN 2.2, HunyuanVideo, CogVideoX, ComfyUI, Flux, ChronosModel).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span>Engine: {selectedProvider.toUpperCase()}</span>
          <span aria-hidden="true">·</span>
          <span>Formát: {aspectRatio}</span>
          <span aria-hidden="true">·</span>
          <span>{fps} fps</span>
          <span aria-hidden="true">·</span>
          <span>Seed {seed}</span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: ENGINE, WORLD BINDING, PROMPT & PARAMETERS */}
        <div className="space-y-5 lg:col-span-7">
          {/* 1. Provider Selection Grid */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                1. Video Engine Provider
              </span>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                Automatický OSS failover: {clusterSettings?.autoFailoverToOss ? 'aktivní' : 'vypnutý'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 font-mono text-xs">
              {PROVIDERS.map((prov) => {
                const isSelected = selectedProvider === prov.id;
                const isEnabled = clusterSettings?.providersEnabled[prov.id] ?? true;
                return (
                  <button
                    key={prov.id}
                    type="button"
                    data-testid={`provider-btn-${prov.id}`}
                    onClick={() => onSelectProvider(prov.id)}
                    className={`rounded-lg border p-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-500/10 text-indigo-800 dark:text-indigo-200 font-semibold'
                        : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-slate-400'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="uppercase">{prov.label}</span>
                      {!isEnabled && (
                        <span className="text-[10px] text-amber-600 dark:text-amber-400">failover</span>
                      )}
                    </div>
                    <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400 font-sans truncate">
                      {prov.spec}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. World Model, Location & Character Seed Anchors */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0E121B] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                2. Ukotvení Světa & Postav (World & Character Memory)
              </span>
              <button
                type="button"
                data-testid="chronos-compile-prompt-btn"
                onClick={() => void handleRunCompile()}
                disabled={isCompiling}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 whitespace-nowrap shrink-0"
              >
                {isCompiling ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Kompilovat World-Prompt</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="cf-gen-world"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Světový Model
                </label>
                <select
                  id="cf-gen-world"
                  value={selectedWorldId || activeWorld?.id || ''}
                  onChange={(e) => onChangeWorldId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {worlds.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.genre})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="cf-gen-location"
                  className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Lokace ve světě
                </label>
                <select
                  id="cf-gen-location"
                  value={selectedLocationId || worldLocations[0]?.id || ''}
                  onChange={(e) => onChangeLocationId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {worldLocations.length === 0 ? (
                    <option value="">Výchozí scéna světa</option>
                  ) : (
                    worldLocations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Aktivní postavy se zámkem podoby (Character Seed Lock)
              </span>
              <div className="flex flex-wrap gap-2">
                {characters.map((char) => {
                  const active = selectedCharacterIds.includes(char.id);
                  return (
                    <button
                      key={char.id}
                      type="button"
                      onClick={() => onToggleCharacterId(char.id)}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'border-indigo-500 bg-indigo-600 text-white font-semibold'
                          : 'border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300 hover:border-slate-400'
                      }`}
                    >
                      <Lock className="h-3 w-3" aria-hidden="true" />
                      <span>{char.name}</span>
                      <span className="font-mono text-[10px] opacity-80 tabular-nums">
                        ({char.appearance.seedAnchor})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Prompt & Negative Prompt */}
          <div className="space-y-3">
            <div>
              <label
                htmlFor="chronos-gen-prompt"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                3. Režijní & Scénický Prompt
              </label>
              <textarea
                ref={promptInputRef}
                id="chronos-gen-prompt"
                data-testid="chronos-gen-prompt-input"
                rows={3}
                value={prompt}
                onChange={(e) => onChangePrompt(e.target.value)}
                placeholder="Popište akci, postavu, osvětlení a kameru…"
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] p-3 text-xs text-slate-900 dark:text-slate-100 font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label
                htmlFor="chronos-gen-neg"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Záporný Prompt (Negative Guardrails)
              </label>
              <input
                id="chronos-gen-neg"
                type="text"
                value={negativePrompt}
                onChange={(e) => onChangeNegativePrompt(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 font-mono"
              />
            </div>
          </div>

          {/* 4. Task Mode & Optional Reference Frame */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="cf-gen-task"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                4. Režim Operace (7 Pipeline Módů)
              </label>
              <select
                id="cf-gen-task"
                value={taskType}
                onChange={(e) => onChangeTaskType(e.target.value as GenerationTaskType)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
              >
                {TASK_MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="cf-gen-ref"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Referenční snímek / Video URL {requiresReferenceInput ? '(vyžadováno pro úpravu)' : '(volitelné)'}
              </label>
              <div className="relative flex items-center">
                <ImageIcon className="h-3.5 w-3.5 text-slate-400 absolute left-3" aria-hidden="true" />
                <input
                  id="cf-gen-ref"
                  type="text"
                  value={referenceImageUrl}
                  onChange={(e) => onChangeReferenceImageUrl(e.target.value)}
                  placeholder="https://… nebo /api/media/…"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] pl-8 pr-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {/* 5. Cinematography & Diffusion Parameters */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0E121B] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Sliders className="h-3.5 w-3.5 text-indigo-500" aria-hidden="true" />
              <span>5. Kamera, Formát & Difuzní Hyperparametry</span>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <label htmlFor="cf-aspect" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Poměr stran
                </label>
                <select
                  id="cf-aspect"
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5 font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value="9:16">9:16 Shorts</option>
                  <option value="16:9">16:9 Cinema</option>
                  <option value="1:1">1:1 Square</option>
                  <option value="21:9">21:9 Anamorphic</option>
                </select>
              </div>

              <div>
                <label htmlFor="cf-camera" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Pohyb kamery
                </label>
                <select
                  id="cf-camera"
                  value={cameraMotion}
                  onChange={(e) => setCameraMotion(e.target.value as ShotCameraMotion['type'])}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5 font-mono text-slate-900 dark:text-slate-100"
                >
                  {CAMERA_MOTIONS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="cf-fps" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Snímková frekvence
                </label>
                <select
                  id="cf-fps"
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                >
                  <option value={24}>24 fps (Film)</option>
                  <option value={30}>30 fps (Broadcast)</option>
                  <option value={60}>60 fps (Fluid)</option>
                </select>
              </div>

              <div>
                <label htmlFor="cf-duration" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Délka klipu (s)
                </label>
                <input
                  id="cf-duration"
                  type="number"
                  min={1.5}
                  max={10}
                  step={0.2}
                  value={durationSeconds}
                  onChange={(e) => setDurationSeconds(Number(e.target.value) || 2.4)}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1.5 font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div>
                <label htmlFor="cf-steps" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Steps ({steps})
                </label>
                <input
                  id="cf-steps"
                  type="range"
                  min={16}
                  max={60}
                  value={steps}
                  onChange={(e) => setSteps(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="cf-cfg" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  CFG Scale ({cfgScale})
                </label>
                <input
                  id="cf-cfg"
                  type="range"
                  min={1}
                  max={15}
                  step={0.2}
                  value={cfgScale}
                  onChange={(e) => setCfgScale(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="cf-denoise" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Denoise ({denoiseStrength.toFixed(2)})
                </label>
                <input
                  id="cf-denoise"
                  type="range"
                  min={0.15}
                  max={1}
                  step={0.05}
                  value={denoiseStrength}
                  onChange={(e) => setDenoiseStrength(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>

              <div>
                <label htmlFor="cf-motion" className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                  Motion Bucket ({motionBucketId})
                </label>
                <input
                  id="cf-motion"
                  type="range"
                  min={20}
                  max={255}
                  value={motionBucketId}
                  onChange={(e) => setMotionBucketId(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2">
                <label htmlFor="cf-seed" className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                  Seed:
                </label>
                <input
                  id="cf-seed"
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value) || 1)}
                  className="w-28 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={() => setSeed(Math.floor(100000 + Math.random() * 8999999))}
                  title="Náhodný seed"
                  aria-label="Vygenerovat náhodný seed"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-400"
                >
                  <Shuffle className="h-3 w-3" aria-hidden="true" />
                  <span>Náhodný</span>
                </button>
                <button
                  type="button"
                  onClick={handleLockPrimaryCharacterSeed}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-2.5 py-1 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-400"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  <span>Zamknout Seed Postavy</span>
                </button>
              </div>

              <button
                type="button"
                data-testid="chronos-generate-submit-btn"
                onClick={handleSubmitDispatch}
                disabled={isDispatching || !prompt.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isDispatching ? (
                  <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Vygenerovat Záběr</span>
              </button>
            </div>
          </div>

          {/* Compiled Prompt & Audit Preview */}
          {compiledPreview && (
            <div
              data-testid="chronos-compiled-preview"
              className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 p-4 text-xs space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-indigo-700 dark:text-indigo-300">
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                  <span>Zkompilovaný World-Model Prompt & Kontinuita</span>
                </div>
                <div className="font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                  Kvalita promptu: {compiledPreview.score.overallScore} %
                  {compiledPreview.consistency && (
                    <> · Shoda kánonu: {compiledPreview.consistency.score} %</>
                  )}
                </div>
              </div>

              <p className="rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-2.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 leading-relaxed">
                {compiledPreview.compiledPrompt}
              </p>

              {compiledPreview.injectedAnchors.length > 0 && (
                <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                  Vložené kotvy: {compiledPreview.injectedAnchors.join(' · ')}
                </div>
              )}

              {compiledPreview.consistency && compiledPreview.consistency.warnings.length > 0 && (
                <div className="space-y-1">
                  {compiledPreview.consistency.warnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-center gap-1.5 text-[11px] text-amber-700 dark:text-amber-400"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: LIVE RENDER PREVIEW, QUALITY SWITCHER & STORYBOARD SYNC */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 self-start">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-white/10">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Camera className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                <span>Výstupní Náhled & Master MP4</span>
              </div>

              {activeArtifactVideo && (
                <div
                  className="inline-flex items-center rounded-lg bg-slate-200/80 dark:bg-white/10 p-0.5 text-[11px] font-medium"
                  role="group"
                  aria-label="Přepínač kvality přehrávání"
                >
                  <button
                    type="button"
                    data-testid="chronos-quality-hq"
                    onClick={() => setVideoQuality('hq')}
                    className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                      videoQuality === 'hq'
                        ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-xs font-semibold'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    HQ Master
                  </button>
                  {activeArtifactDraftVideo && (
                    <button
                      type="button"
                      data-testid="chronos-quality-draft"
                      onClick={() => setVideoQuality('draft')}
                      className={`rounded-md px-2.5 py-1 transition-colors whitespace-nowrap shrink-0 ${
                        videoQuality === 'draft'
                          ? 'bg-white dark:bg-[#121622] text-slate-900 dark:text-white shadow-xs font-semibold'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      Draft Preview
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Active Render Progress */}
            {latestRunningJob && (
              <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs space-y-2">
                <div className="flex items-center justify-between font-mono text-[11px]">
                  <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                    Renderuji {latestRunningJob.id} ({latestRunningJob.provider})
                  </span>
                  <span className="tabular-nums font-bold text-indigo-700 dark:text-indigo-300">
                    {latestRunningJob.progressPercent} %
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-indigo-600 transition-all duration-300"
                    style={{ width: `${latestRunningJob.progressPercent}%` }}
                  />
                </div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  GPU: {latestRunningJob.assignedGpuWorkerId || 'scheduler'} · Peak VRAM: {latestRunningJob.vramPeakGb} GB
                </div>
              </div>
            )}

            {/* Player or Empty State */}
            <div className="flex flex-col items-center justify-center">
              {currentVideoSrc ? (
                <div className="w-full space-y-2.5">
                  <video
                    key={currentVideoSrc}
                    data-testid="chronos-artifact-video"
                    src={currentVideoSrc}
                    poster={activeArtifactThumb || undefined}
                    controls
                    autoPlay
                    loop
                    muted
                    playsInline
                    preload="auto"
                    className="w-full rounded-lg max-h-[340px] bg-black border border-slate-300 dark:border-white/10 object-contain"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {videoQuality === 'draft' ? 'Draft Low-Bitrate MP4' : 'HQ Master MP4 H.264'}
                      </span>
                    </span>
                    {activeArtifactMeta && (
                      <span>
                        {activeArtifactMeta.width}×{activeArtifactMeta.height} · {activeArtifactMeta.fps}fps ·{' '}
                        {(activeArtifactMeta.fileSizeBytes / 1024).toFixed(0)} KB
                      </span>
                    )}
                  </div>
                </div>
              ) : activeArtifactThumb ? (
                <div className="w-full space-y-2 text-center">
                  <img
                    src={activeArtifactThumb}
                    alt="Náhled vygenerovaného snímku"
                    className="w-full rounded-lg border border-slate-300 dark:border-white/10 max-h-[280px] object-cover"
                  />
                  <span className="text-[11px] font-mono text-indigo-700 dark:text-indigo-400 block">
                    Keyframes připraveny · Čeká se na enkodování MP4
                  </span>
                </div>
              ) : (
                <div className="text-slate-500 dark:text-slate-400 text-xs text-center space-y-2 max-w-xs py-8">
                  <Film className="h-9 w-9 mx-auto text-slate-400 dark:text-slate-500" aria-hidden="true" />
                  <p className="font-medium text-slate-700 dark:text-slate-300">
                    Zatím není vybrán žádný vyrenderovaný klip
                  </p>
                  <p>
                    Zadejte prompt, ukotvěte svět a postavu a stiskněte Vygenerovat Záběr. FFmpeg sestaví lokální HQ MP4 i rychlý Draft náhled.
                  </p>
                </div>
              )}
            </div>

            {/* Footer Export / Sync Actions */}
            {activeArtifactVideo && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                <a
                  href={activeArtifactVideo}
                  download={`chronos_${selectedProvider}_${seed}.mp4`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:border-slate-400 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stáhnout MP4</span>
                </a>

                {onSyncToStoryboard && (
                  <button
                    type="button"
                    data-testid="chronos-sync-storyboard-btn"
                    onClick={() =>
                      onSyncToStoryboard(
                        activeArtifactVideo,
                        activeArtifactDraftVideo || undefined,
                        compiledPreview?.compiledPrompt || prompt
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
                  >
                    <span>Přenést do Storyboardu (EDC)</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

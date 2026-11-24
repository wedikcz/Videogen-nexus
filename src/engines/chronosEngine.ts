import type {
  ChronosCharacter,
  ChronosShot,
  ChronosStoryArc,
  ClusterResourceSchedule,
  GPUWorkerNode,
  PromptScoreBreakdown,
  ShotCameraMotion,
  VideoProviderType,
  WorldLocation,
  WorldModel,
  WorldObject,
} from '../types/chronos';
import type { GeneratedVideoAsset, StudioProject } from '../types/studio';

export interface ChronosPromptCompileInput {
  basePrompt: string;
  negativePrompt?: string;
  provider: VideoProviderType;
  world?: WorldModel;
  location?: WorldLocation;
  characters?: ChronosCharacter[];
  objects?: WorldObject[];
  cameraMotion?: ShotCameraMotion['type'];
  focalLengthMm?: number;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
  seed?: number;
}

export interface ChronosPromptCompileResult {
  compiledPrompt: string;
  compiledNegativePrompt: string;
  injectedAnchors: string[];
  resolvedSeed: number;
  providerDirective: string;
}

const PROVIDER_DIALECT_DIRECTIVES: Record<VideoProviderType, string> = {
  'wan2.2': 'WAN 2.2 cinematic physics diffusion, temporal optical flow lock, 35mm Arri Alexa 65 dynamic range',
  hunyuan: 'HunyuanVideo speech-locked facial phonemes, micro-expression stability, smooth 60fps shutter cadence',
  cogvideox: 'CogVideoX coherent trajectory interpolation, sharp silhouette boundaries, low-latency motion vectors',
  comfyui: 'ComfyUI IP-Adapter character face lock + deterministic ControlNet depth pass',
  flux: 'Flux high-frequency tactile textures, physically-based specular highlights, crisp volumetric haze',
  chronos_model: 'ChronosModel latent world-state continuity lock, immutable canon geometry & lighting spectrum',
};

const CAMERA_LABELS: Record<ShotCameraMotion['type'], string> = {
  static: 'locked tripod static master frame',
  pan_left: 'smooth horizontal pan left',
  pan_right: 'smooth horizontal pan right',
  tilt_up: 'slow dramatic vertical tilt upward',
  dolly_in: 'controlled cinematic dolly-in push',
  dolly_out: 'gradual dolly-out reveal',
  arc_orbit: 'fluid 18-degree arc orbit tracking shot',
  whip_pan: 'kinetic whip-pan transition with natural motion blur',
  drone_flythrough: 'sweeping aerial drone flythrough',
};

export function compileChronosPrompt(input: ChronosPromptCompileInput): ChronosPromptCompileResult {
  const parts: string[] = [];
  const injectedAnchors: string[] = [];
  const negativeParts = new Set<string>(
    (input.negativePrompt || 'blurry, plastic skin, jitter, text watermark')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const cleanBase = input.basePrompt.trim();
  if (cleanBase) {
    parts.push(cleanBase);
  }

  let resolvedSeed = input.seed ?? 9481726;

  if (input.characters && input.characters.length > 0) {
    resolvedSeed = input.seed ?? input.characters[0].appearance.seedAnchor;
    for (const char of input.characters) {
      const charClause = [
        char.name,
        char.appearance.loraTriggerWord ? `trigger:${char.appearance.loraTriggerWord}` : '',
        char.appearance.facialStructure,
        char.appearance.signatureOutfit,
        char.appearance.accessories.slice(0, 2).join(', '),
      ]
        .filter(Boolean)
        .join(', ');
      parts.push(`[CHARACTER_ANCHOR seed=${char.appearance.seedAnchor}: ${charClause}]`);
      injectedAnchors.push(`Postava: ${char.name} (seed ${char.appearance.seedAnchor})`);
      for (const neg of char.appearance.negativePromptTokens) {
        if (neg.trim()) negativeParts.add(neg.trim());
      }
    }
  }

  if (input.location) {
    parts.push(
      `[LOCATION: ${input.location.name}, ${input.location.lightingType}, ${input.location.architecturalStyle}]`
    );
    injectedAnchors.push(`Lokace: ${input.location.name}`);
  }

  if (input.objects && input.objects.length > 0) {
    for (const obj of input.objects) {
      parts.push(`[PROP_LOCK: ${obj.consistencyPromptToken}]`);
      injectedAnchors.push(`Rekvizita: ${obj.name}`);
    }
  }

  if (input.world) {
    parts.push(
      `[WORLD_PHYSICS: ${input.world.atmosphereTone}; ${input.world.physicsRules}; ${input.world.aestheticSignature}]`
    );
    injectedAnchors.push(`Svět: ${input.world.name}`);
  }

  const cameraDesc = input.cameraMotion ? CAMERA_LABELS[input.cameraMotion] : CAMERA_LABELS.dolly_in;
  const focal = input.focalLengthMm ?? 35;
  const aspect = input.aspectRatio ?? '9:16';
  const providerDirective = PROVIDER_DIALECT_DIRECTIVES[input.provider];

  parts.push(`[CAMERA: ${cameraDesc}, ${focal}mm prime, aspect ${aspect}]`);
  parts.push(`[ENGINE: ${providerDirective}]`);

  return {
    compiledPrompt: parts.join(' · '),
    compiledNegativePrompt: Array.from(negativeParts).join(', '),
    injectedAnchors,
    resolvedSeed,
    providerDirective,
  };
}

export function scoreChronosPrompt(params: {
  prompt: string;
  negativePrompt?: string;
  world?: WorldModel;
  characters?: ChronosCharacter[];
}): PromptScoreBreakdown {
  const lower = params.prompt.toLowerCase();
  const hasOptical = /(35mm|50mm|85mm|anamorphic|arri|f\/\d|lighting|bokeh|volumetric|2700k|6500k)/.test(lower);
  const hasMotion = /(dolly|orbit|pan|tilt|static|tracking|flythrough|slow|smooth|60fps|24fps)/.test(lower);
  const hasCharacter = Boolean(params.characters && params.characters.length > 0) || /(makak|kira|seed|anchor|character)/.test(lower);
  const hasBannedYppClaim = /(guaranteed cure|100% profit|get rich overnight|medical miracle|deepfake impersonation)/.test(lower);
  const hasNegativeGuard = Boolean(params.negativePrompt && params.negativePrompt.trim().length > 10);

  const visualClarity = Math.min(100, 68 + (params.prompt.length > 45 ? 14 : 5) + (hasOptical ? 16 : 4));
  const temporalMotionSafety = Math.min(100, 70 + (hasMotion ? 20 : 6) + (hasNegativeGuard ? 8 : 0));
  const characterConsistencyGuard = Math.min(100, 66 + (hasCharacter ? 26 : 8) + (params.world ? 6 : 0));
  const yppPolicySafety = hasBannedYppClaim ? 42 : 100;
  const lightingCoherence = Math.min(100, 72 + (hasOptical ? 18 : 6) + (params.world ? 8 : 0));

  const overallScore =
    Math.round(
      ((visualClarity +
        temporalMotionSafety +
        characterConsistencyGuard +
        yppPolicySafety +
        lightingCoherence) /
        5) *
        10
    ) / 10;

  return {
    visualClarity,
    temporalMotionSafety,
    characterConsistencyGuard,
    yppPolicySafety,
    lightingCoherence,
    overallScore,
  };
}

export function scheduleGpuWorker(params: {
  workers: GPUWorkerNode[];
  provider: VideoProviderType;
  strategy: ClusterResourceSchedule['activeBalancingStrategy'];
  providersEnabled: Record<VideoProviderType, boolean>;
  autoFailoverToOss: boolean;
  roundRobinCounter?: number;
}): {
  worker: GPUWorkerNode;
  resolvedProvider: VideoProviderType;
  failoverNote?: string;
} {
  let resolvedProvider: VideoProviderType = params.provider;
  let failoverNote: string | undefined;

  if (!params.providersEnabled[params.provider]) {
    if (params.autoFailoverToOss) {
      const ossFallbackOrder: VideoProviderType[] = [
        'wan2.2',
        'hunyuan',
        'cogvideox',
        'comfyui',
        'flux',
        'chronos_model',
      ];
      const nextEnabled = ossFallbackOrder.find((p) => params.providersEnabled[p]);
      if (nextEnabled) {
        resolvedProvider = nextEnabled;
        failoverNote = `Provider ${params.provider} je vypnutý — automatický OSS failover na ${nextEnabled}.`;
      }
    }
  }

  const onlineWorkers = params.workers.filter((w) => w.status !== 'offline' && w.status !== 'restarting');
  const pool = onlineWorkers.length > 0 ? onlineWorkers : params.workers;
  const supporting = pool.filter((w) => w.supportedEngines.includes(resolvedProvider));
  const candidates = supporting.length > 0 ? supporting : pool;

  let chosen = candidates[0];

  if (params.strategy === 'least_vram_load') {
    chosen = [...candidates].sort((a, b) => {
      const freeA = a.totalVramGb - a.allocatedVramGb;
      const freeB = b.totalVramGb - b.allocatedVramGb;
      return freeB - freeA;
    })[0];
  } else if (params.strategy === 'thermal_aware') {
    chosen = [...candidates].sort((a, b) => a.temperatureCelsius - b.temperatureCelsius)[0];
  } else if (params.strategy === 'priority_sla') {
    chosen = [...candidates].sort((a, b) => {
      if (a.status === 'online_ready' && b.status !== 'online_ready') return -1;
      if (b.status === 'online_ready' && a.status !== 'online_ready') return 1;
      return a.computeUtilizationPercent - b.computeUtilizationPercent;
    })[0];
  } else if (params.strategy === 'round_robin') {
    const idx = (params.roundRobinCounter ?? 0) % candidates.length;
    chosen = candidates[idx];
  }

  return {
    worker: chosen,
    resolvedProvider,
    failoverNote,
  };
}

export function auditCharacterAndWorldConsistency(params: {
  prompt: string;
  world?: WorldModel;
  characters?: ChronosCharacter[];
  seed?: number;
}): {
  score: number;
  warnings: string[];
  passed: boolean;
} {
  const lower = params.prompt.toLowerCase();
  const warnings: string[] = [];

  if (params.characters && params.characters.length > 0) {
    for (const char of params.characters) {
      if (params.seed !== undefined && params.seed !== char.appearance.seedAnchor) {
        warnings.push(
          `Seed ${params.seed} se liší od uzamčeného kánonu ${char.name} (${char.appearance.seedAnchor}).`
        );
      }
      if (
        char.id === 'char_makak_prime' &&
        !lower.includes('lamp') &&
        !lower.includes('lampič') &&
        !lower.includes('2700k')
      ) {
        warnings.push('Doporučeno ponechat podpisovou kotvu „2700K yellow desk lamp“ pro kontinuitu Makaka.');
      }
    }
  }

  if (params.world) {
    const hasWorldConflict =
      params.world.genre === 'cyberpunk' && /(medieval sunny beach|bright daylight forest)/.test(lower);
    if (hasWorldConflict) {
      warnings.push(`Prostředí v promptu koliduje s atmosférou světa „${params.world.name}“.`);
    }
  }

  const score = Math.max(60, 100 - warnings.length * 9);
  return {
    score,
    warnings,
    passed: warnings.length === 0,
  };
}

export function syncChronosToStudioProject(params: {
  studioProject: StudioProject;
  story: ChronosStoryArc;
  world?: WorldModel;
  renderedVideoUrl?: string;
  renderedDraftUrl?: string;
  renderedPrompt?: string;
  provider?: VideoProviderType;
}): StudioProject {
  const chronosShots: ChronosShot[] = [];
  for (const act of params.story.acts) {
    for (const sub of act.subscenes) {
      for (const shot of sub.shots) {
        chronosShots.push(shot);
      }
    }
  }

  let offsetSec = 0;
  const aspectStr = params.studioProject.format === 'kratky' ? '9:16' : '16:9';
  const mappedShots =
    chronosShots.length > 0
      ? chronosShots.map((s, idx) => {
          const start = offsetSec;
          const dur = Math.max(2, Math.round(s.durationSeconds));
          offsetSec += dur;
          const formatTC = (sec: number) =>
            `00:${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}:00`;
          return {
            shotNumber: idx + 1,
            timecode: `${formatTC(start)} - ${formatTC(offsetSec)}`,
            framing: `${s.camera.focalLengthMm}mm (${s.camera.depthOfField})`,
            cameraMovement: `${s.camera.type} · ${s.lightingCue}`,
            aspectRatio: aspectStr,
            visualPrompt: s.visualPrompt,
            prosodyMarkup: s.dialogueScript || `[${params.world?.name || 'ChronosForge'}]`,
            sfxLayer: s.soundFoleyCue,
          };
        })
      : params.studioProject.shots;

  let nextAssets: GeneratedVideoAsset[] = params.studioProject.videoAssets ?? [];
  if (params.renderedVideoUrl) {
    const assetId = `cf_sync_${Date.now()}`;
    const promptText = params.renderedPrompt || params.story.synopsis;
    const newAsset: GeneratedVideoAsset = {
      id: assetId,
      projectId: params.studioProject.id,
      mode: 'text_to_video',
      engine: params.provider === 'wan2.2' ? 'wan_2_2_14b' : 'ltx_2_5',
      modelUsed: `chronos:${params.provider || 'wan2.2'}`,
      prompt: promptText,
      compiledPrompt: promptText,
      aspectRatio: aspectStr,
      durationSec: 2.5,
      resolution: aspectStr === '9:16' ? '1080x1920' : '1920x1080',
      fps: 24,
      seed: 9481726,
      cameraMotion: 'dolly_in',
      physicsPreset: 'real_newtonian',
      mediaUrl: params.renderedVideoUrl,
      mimeType: 'video/mp4',
      hasNativeAudio: true,
      sizeBytes: 245000,
      createdAt: new Date().toISOString(),
      variants: [
        {
          format: 'mp4',
          mediaUrl: params.renderedVideoUrl,
          mimeType: 'video/mp4',
          sizeBytes: 245000,
          codecLabel: `ChronosForge ${params.provider || 'wan2.2'} · H.264`,
          createdAt: new Date().toISOString(),
          quality: 'hq',
          bitrateKbps: 2400,
          resolutionLabel: aspectStr === '9:16' ? '1080x1920' : '1920x1080',
        },
        ...(params.renderedDraftUrl
          ? [
              {
                format: 'mp4' as const,
                mediaUrl: params.renderedDraftUrl,
                mimeType: 'video/mp4',
                sizeBytes: 88000,
                codecLabel: 'Draft Low-Bitrate Preview',
                createdAt: new Date().toISOString(),
                quality: 'draft' as const,
                bitrateKbps: 320,
                resolutionLabel: aspectStr === '9:16' ? '480x854' : '640x360',
              },
            ]
          : []),
      ],
    };
    nextAssets = [newAsset, ...nextAssets.filter((a) => a.mediaUrl !== params.renderedVideoUrl)];
  }

  return {
    ...params.studioProject,
    shots: mappedShots,
    videoAssets: nextAssets,
    updatedAt: new Date().toISOString(),
  };
}

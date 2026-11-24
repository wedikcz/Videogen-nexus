import type {
  ActiveTaskLatencyMetric,
  CameraRigMotion,
  GatewayHealthSnapshot,
  GatewayRun,
  LightingPresetId,
  PhysicsPresetId,
  StudioProject,
  VeoWanVideoSpec,
  VideoGenerationMode,
  VideoStudioEngine,
} from '../types/studio';

export const VIDEO_GENERATION_MODES: Array<{
  id: VideoGenerationMode;
  label: string;
  shortDesc: string;
}> = [
  {
    id: 'text_to_video',
    label: 'Text → Video',
    shortDesc: 'Generování klipu přímo z režijního promptu, kamery, fyziky a zvuku',
  },
  {
    id: 'image_to_video',
    label: 'Obrázek → Video',
    shortDesc: 'Animace startovního keyframu s Motion Brush a kontrolou pohybu',
  },
  {
    id: 'first_last_frame',
    label: 'Start + Konec (Interpolace)',
    shortDesc: 'Plynulý morf a pohyb kamery mezi 1. a posledním snímkem (3–10 s)',
  },
  {
    id: 'ingredients',
    label: 'Reference (až 6 obr.)',
    shortDesc: 'Character & Prop Consistency až ze 6 referenčních snímků',
  },
  {
    id: 'video_to_video',
    label: 'Video → Video Edit',
    shortDesc: 'Přestylování, výměna světla/rekvizit nebo režijní úprava existujícího klipu',
  },
  {
    id: 'extend_video',
    label: 'Prodloužit klip (+s)',
    shortDesc: 'Návazné prodloužení vygenerovaného videa přes previous_interaction_id',
  },
];

export const VIDEO_ENGINE_SPECS: Array<{
  id: VideoStudioEngine;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'veo_omni_flash',
    label: 'Veo / Omni Flash',
    subtitle: 'gemini-omni-1.2-flash (až 4K, nativní video + editace)',
  },
  {
    id: 'wan_2_2_14b',
    label: 'Wan 2.2 14B MoE',
    subtitle: 'Dual-expert TeaCache + SageAttention + 60fps Flow',
  },
  {
    id: 'ltx_2_5',
    label: 'LTX 2.5 Turbo',
    subtitle: 'Rychlé produkční záběry & ComfyUI pipeline',
  },
  {
    id: 'client_webm_compositor',
    label: 'Motion Compositor (WebM)',
    subtitle: 'Okamžitý lokální render WebM + WebAudio v prohlížeči',
  },
];

export const CAMERA_RIG_MOTIONS: Record<
  CameraRigMotion,
  { label: string; directive: string }
> = {
  dolly_in: {
    label: 'Dolly In (Nájezd)',
    directive: 'smooth cinematic dolly-in push toward subject keeping locked focal plane',
  },
  dolly_out: {
    label: 'Dolly Out (Odjezd)',
    directive: 'controlled dolly-out pull revealing wide surrounding environment',
  },
  orbit_360: {
    label: 'Orbit 360° (Kruhový oblet)',
    directive: '360-degree stabilized Steadicam orbital tracking shot around central subject',
  },
  crane_up: {
    label: 'Crane Up (Jeřáb vzhůru)',
    directive: 'sweeping crane jib rise from eye-level to dramatic high-angle vista',
  },
  fpv_drone: {
    label: 'FPV Drone (Dynamický průlet)',
    directive: 'agile FPV cinema drone fly-through with banked turns and natural motion parallax',
  },
  whip_pan: {
    label: 'Whip Pan (Švenk střih)',
    directive: 'kinetic high-velocity whip pan snap transitioning motion energy across frame',
  },
  rack_focus: {
    label: 'Rack Focus (Přeostření)',
    directive: 'shallow depth-of-field rack focus pull from foreground prop to expressive eyes',
  },
  handheld_16mm: {
    label: 'Handheld 16mm (Dokument)',
    directive: 'tactile 16mm shoulder-rig handheld breathing with authentic micro-shake',
  },
  tripod_lock: {
    label: 'Tripod Lock-off (Statická)',
    directive: 'rock-solid locked-off tripod composition for clean VFX and subtitle legibility',
  },
  bullet_time: {
    label: 'Bullet Time (Zastavený čas)',
    directive: 'ultra-high-speed frozen-moment camera arc with suspended droplets and debris',
  },
};

export const PHYSICS_PRESETS: Record<
  PhysicsPresetId,
  { label: string; directive: string }
> = {
  real_newtonian: {
    label: 'Newtonovská fyzika (1G)',
    directive: 'physically accurate rigid-body weight, natural momentum, gravity, and grounded contact shadows',
  },
  fluid_aerodynamic: {
    label: 'Kapaliny & Aerodynamika',
    directive: 'realistic fluid splashes, volumetric steam dispersion, wind turbulence, and aerodynamic drag',
  },
  cloth_hair_sim: {
    label: 'Tkaniny, srst & vlasy',
    directive: 'secondary motion simulation on fabric folds, fur strands, and stray hair reacting to inertia',
  },
  stylized_stopmotion: {
    label: 'Taktilní Stop-Motion / Papír',
    directive: 'tactile handcrafted stop-motion micro-stepping on twos with crisp paper shadow depth',
  },
  zero_gravity: {
    label: 'Beztíže (0G)',
    directive: 'zero-gravity weightless suspension with slow angular drift and floating micro-particles',
  },
};

export const LIGHTING_PRESETS: Record<
  LightingPresetId,
  { label: string; directive: string }
> = {
  golden_hour: {
    label: 'Golden Hour (Zlatá hodina)',
    directive: 'warm low-angle golden hour rim lighting, soft atmospheric haze, rich tungsten skin tones',
  },
  neon_cyberpunk: {
    label: 'Neon Noir / Studio Glow',
    directive: 'high-contrast cyan and magenta practical neon reflections on wet surfaces and rim highlights',
  },
  studio_three_point: {
    label: 'Studiové tříbodové světlo',
    directive: 'crisp commercial three-point key/fill/hair studio lighting with controlled specular roll-off',
  },
  moonlight_noir: {
    label: 'Měsíční Noir',
    directive: 'cool sapphire moonlight key with deep silver shadows and moody Venetian-blind slats',
  },
  overcast_diffused: {
    label: 'Difuzní denní světlo',
    directive: 'soft overcast skybox diffusion with natural filmic contrast and true-to-life color fidelity',
  },
  volumetric_godrays: {
    label: 'Objemové paprsky (God Rays)',
    directive: 'dramatic volumetric light shafts cutting through dust motes and backlit haze',
  },
};

export const VEO_VOICE_OPTIONS: Array<{
  id: VeoWanVideoSpec['voiceName'];
  label: string;
}> = [
  { id: 'Puck', label: 'Puck · Svižný komentátor / Satirik' },
  { id: 'Charon', label: 'Charon · Hluboký vypravěč / Drama' },
  { id: 'Kore', label: 'Kore · Čistý moderní hlas' },
  { id: 'Fenrir', label: 'Fenrir · Energický trailer / Akce' },
  { id: 'Aoede', label: 'Aoede · Expresivní vyprávění' },
  { id: 'Zephyr', label: 'Zephyr · Konverzační vlogger' },
];

export function createDefaultVeoWanSpec(project?: StudioProject): VeoWanVideoSpec {
  const firstShot = project?.shots[0];
  const firstBlock = project?.pipelineJson.selected_variant.blocks[0];
  const rawAspect = firstShot?.aspectRatio || (project?.format === 'large' || project?.format === 'vysvetleni' ? '16:9' : '9:16');
  const aspectRatio: '16:9' | '9:16' = rawAspect === '16:9' ? '16:9' : '9:16';

  const basePrompt = firstShot
    ? `${firstShot.visualPrompt}. Postava: ${project?.characterBible.name ?? 'Studio Avatar'}. ${project?.characterBible.continuityLock ?? ''}`
    : 'Makro detail digitálního hodinového stroje v dílně, z něhož vylétají papírové jiskry při cvaknutí spouště.';

  return {
    mode: 'text_to_video',
    engine: 'veo_omni_flash',
    prompt: basePrompt.trim(),
    negativePrompt:
      'blurry faces, extra fingers, morphed anatomy, distorted text, watermark, stock logo, temporal flicker, plastic skin, jarring jump cut',
    aspectRatio,
    durationSec: 5,
    resolution: '1080p',
    fps: 24,
    cameraMotion: 'dolly_in',
    motionIntensity: 7,
    motionBrushZone: 'subject_foreground',
    lensFocalMm: 35,
    shutterAngle: 180,
    lighting: 'studio_three_point',
    physicsPreset: 'real_newtonian',
    seed: 420815,
    cfgScale: 6.5,
    temporalAntiFlicker: true,
    enableNativeAudio: true,
    dialogueText: firstBlock?.text || 'Počkej, tenhle záběr právě přepsal produkční rozpočet na nulu.',
    voiceName: 'Puck',
    voiceActingStyle: 'český satirický dabing s výraznou dikcí na rty',
    backchannelTags: true,
    foleySfxPrompt: firstShot?.sfxLayer || 'tactile paper snap, mechanical shutter click, subtle desk thump',
    ambiencePrompt: 'quiet studio room tone with warm analog mic presence',
    musicCuePrompt: 'minimalist rhythmic pizzicato pulse without muddy bass',
    audioNegativePrompt: 'muddy reverb, loud generic trap beat, robotic vocoder artifact, clipping',
    referenceImageDataUrls: [],
  };
}

export function validateVeoOmniConstraints(spec: VeoWanVideoSpec): {
  valid: boolean;
  errors: string[];
  clampedDurationSec: number;
} {
  const errors: string[] = [];
  const maxDuration = spec.mode === 'first_last_frame' ? 10 : 15;
  const minDuration = 3;
  const clampedDurationSec = Math.min(maxDuration, Math.max(minDuration, Math.round(spec.durationSec || 5)));

  if (!spec.prompt.trim() && spec.mode !== 'extend_video') {
    errors.push('Zadejte režijní prompt pro generování scény.');
  }

  if (spec.mode === 'first_last_frame' && spec.durationSec > 10) {
    errors.push('Režim Start + Konec (interpolace dvou snímků) podporuje stopáž 3–10 s.');
  }

  if (spec.referenceImageDataUrls && spec.referenceImageDataUrls.length > 6) {
    errors.push('Omni Flash podporuje maximálně 6 referenčních obrázků na jeden požadavek.');
  }

  if (spec.mode === 'image_to_video' && !spec.startKeyframeDataUrl) {
    errors.push('Režim Obrázek → Video vyžaduje startovní keyframe (nahrajte obrázek nebo vygenerujte AI Keyframe).');
  }

  if (
    spec.mode === 'first_last_frame' &&
    (!spec.startKeyframeDataUrl || !spec.endKeyframeDataUrl)
  ) {
    errors.push('Interpolace Start + Konec vyžaduje oba snímky (počáteční i koncový keyframe).');
  }

  if (
    spec.mode === 'video_to_video' &&
    !spec.sourceVideoDataUrl &&
    !spec.sourceVideoMediaUrl &&
    !spec.previousInteractionId
  ) {
    errors.push('Video → Video vyžaduje zdrojový videoklip nebo předchozí vygenerovaný asset.');
  }

  if (
    spec.mode === 'extend_video' &&
    !spec.previousInteractionId &&
    !spec.sourceVideoMediaUrl &&
    !spec.sourceVideoDataUrl
  ) {
    errors.push('Prodloužení klipu vyžaduje vybraný předchozí klip z trezoru nebo interactionId.');
  }

  return {
    valid: errors.length === 0,
    errors,
    clampedDurationSec,
  };
}

export function buildUnifiedVideoPrompt(
  spec: VeoWanVideoSpec,
  project?: StudioProject
): string {
  const cam = CAMERA_RIG_MOTIONS[spec.cameraMotion] ?? CAMERA_RIG_MOTIONS.dolly_in;
  const physics = PHYSICS_PRESETS[spec.physicsPreset] ?? PHYSICS_PRESETS.real_newtonian;
  const light = LIGHTING_PRESETS[spec.lighting] ?? LIGHTING_PRESETS.studio_three_point;
  const motionZoneMap: Record<VeoWanVideoSpec['motionBrushZone'], string> = {
    full_frame: 'holistic full-frame temporal flow',
    subject_foreground: 'primary motion concentrated on foreground character micro-expressions and props',
    camera_background: 'kinetic parallax driven through background depth layers',
    hands_props: 'precise articulated hand and prop manipulation without finger drift',
  };
  const motionZoneText = motionZoneMap[spec.motionBrushZone] ?? motionZoneMap.subject_foreground;

  const segments: string[] = [
    `[SCENE] ${(spec.prompt ?? '').trim()}`,
    project
      ? `[CHARACTER BIBLE LOCK] ${project.characterBible.name}; continuity: ${project.characterBible.continuityLock}; palette: ${project.characterBible.colorPalette.join(', ')}`
      : '',
    `[CAMERA & OPTICS] ${cam.directive} (intensity ${spec.motionIntensity ?? 7}/10, focus zone: ${motionZoneText}), ${spec.lensFocalMm ?? 35}mm lens, ${spec.shutterAngle ?? 180}° shutter, ${spec.fps ?? 24}fps, ${spec.aspectRatio ?? '9:16'} framing.`,
    `[LIGHTING & PHYSICS] ${light.directive}; ${physics.directive}.`,
    spec.temporalAntiFlicker
      ? '[CONSISTENCY] High temporal coherence, locked texture grain, zero edge jitter, YPP 2026 clean lower-third safe zone.'
      : '',
  ];

  if (spec.enableNativeAudio) {
    const audioParts: string[] = [];
    if (spec.dialogueText.trim()) {
      audioParts.push(
        `synchronized lip-sync speech (${spec.voiceActingStyle}): "${spec.dialogueText.trim()}"`
      );
    }
    if (spec.foleySfxPrompt.trim()) {
      audioParts.push(`foley SFX: ${spec.foleySfxPrompt.trim()}`);
    }
    if (spec.ambiencePrompt.trim()) {
      audioParts.push(`room ambience: ${spec.ambiencePrompt.trim()}`);
    }
    if (spec.musicCuePrompt.trim()) {
      audioParts.push(`score cue: ${spec.musicCuePrompt.trim()}`);
    }
    if (audioParts.length > 0) {
      segments.push(`[NATIVE AUDIO & LIP-SYNC] ${audioParts.join(' | ')}.`);
    }
    if (spec.audioNegativePrompt.trim()) {
      segments.push(`[AUDIO AVOID] ${spec.audioNegativePrompt.trim()}.`);
    }
  }

  if (spec.negativePrompt.trim()) {
    segments.push(`[AVOID] ${spec.negativePrompt.trim()}.`);
  }

  return segments.filter(Boolean).join('\n');
}

export function compileWan22ComfyWorkflow(
  spec: VeoWanVideoSpec,
  project?: StudioProject
): Record<string, unknown> {
  const [width, height] =
    spec.aspectRatio === '16:9'
      ? spec.resolution === '4k'
        ? [1920, 1080]
        : [1280, 720]
      : spec.resolution === '4k'
        ? [1080, 1920]
        : [720, 1280];

  const modelVariant =
    spec.mode === 'image_to_video'
      ? 'Wan2.2-I2V-A14B-MoE'
      : spec.mode === 'first_last_frame'
        ? 'Wan2.2-FLF2V-14B'
        : spec.mode === 'video_to_video'
          ? 'Wan2.2-V2V-Control-14B'
          : 'Wan2.2-T2V-A14B-MoE';

  return {
    pipeline: 'Wan2.2_MoE_ComfyUI_Graph',
    project_id: project?.id ?? 'standalone',
    model_checkpoint: modelVariant,
    optimizations: {
      tea_cache: true,
      sage_attention: 'auto',
      rifeflow_fps_target: spec.fps,
      temporal_anti_flicker: spec.temporalAntiFlicker,
    },
    latent_dimensions: {
      width,
      height,
      frames: Math.max(17, Math.round(spec.durationSec * 16) + 1),
      native_fps: 16,
      interpolated_fps: spec.fps,
    },
    sampler: {
      seed: spec.seed,
      steps: spec.temporalAntiFlicker ? 32 : 24,
      cfg_scale: spec.cfgScale,
      scheduler: 'unipc_bh1',
      flow_shift: 5.0,
    },
    conditioning: {
      positive: buildUnifiedVideoPrompt(spec, project),
      negative: spec.negativePrompt,
      camera_rig: (CAMERA_RIG_MOTIONS[spec.cameraMotion] ?? CAMERA_RIG_MOTIONS.dolly_in).directive,
      motion_brush_zone: spec.motionBrushZone,
      motion_intensity: spec.motionIntensity,
      physics_preset: (PHYSICS_PRESETS[spec.physicsPreset] ?? PHYSICS_PRESETS.real_newtonian).directive,
    },
    audio_mux: spec.enableNativeAudio
      ? {
          dialogue: spec.dialogueText,
          voice_persona: spec.voiceName,
          foley_sfx: spec.foleySfxPrompt,
          ambience: spec.ambiencePrompt,
          negative_audio: spec.audioNegativePrompt,
        }
      : null,
  };
}

export function compileLtx25PipelinePayload(
  spec: VeoWanVideoSpec,
  project?: StudioProject
): Record<string, unknown> {
  return {
    engine: 'LTX-2.5-Turbo-Distilled',
    project_id: project?.id ?? 'standalone',
    mode: spec.mode,
    aspect_ratio: spec.aspectRatio,
    duration_sec: spec.durationSec,
    fps: spec.fps,
    seed: spec.seed,
    cfg: spec.cfgScale,
    lens_mm: spec.lensFocalMm,
    shutter_angle: spec.shutterAngle,
    camera_path: spec.cameraMotion,
    compiled_prompt: buildUnifiedVideoPrompt(spec, project),
    negative_prompt: spec.negativePrompt,
  };
}

export function computeGatewayHealthMetrics(
  runs: GatewayRun[],
  wsPingHistory: number[],
  transport: 'websocket' | 'sse' | 'reconnecting',
  nowMs = Date.now()
): GatewayHealthSnapshot {
  const activeRuns = runs.filter(
    (r) =>
      r.status === 'queued' ||
      r.status === 'running' ||
      r.status === 'retrying' ||
      r.status === 'healing'
  );
  const queuedCount = runs.filter((r) => r.status === 'queued').length;
  const retryingOrHealingCount = runs.filter(
    (r) => r.status === 'retrying' || r.status === 'healing'
  ).length;
  const completedRuns = runs.filter((r) => r.status === 'completed');
  const failedRuns = runs.filter((r) => r.status === 'failed');
  const totalHeals = runs.reduce((sum, r) => sum + (r.healCount || 0), 0);

  const terminalCount = completedRuns.length + failedRuns.length;
  const successRatePct =
    terminalCount > 0 ? Math.round((completedRuns.length / terminalCount) * 100) : 100;

  const completedLatencies = completedRuns
    .map((r) => r.latencyMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0)
    .sort((a, b) => a - b);

  const avgCompletedLatencyMs =
    completedLatencies.length > 0
      ? Math.round(
          completedLatencies.reduce((sum, v) => sum + v, 0) / completedLatencies.length
        )
      : 0;

  const p95Index =
    completedLatencies.length > 0
      ? Math.min(completedLatencies.length - 1, Math.floor(completedLatencies.length * 0.95))
      : 0;
  const p95CompletedLatencyMs =
    completedLatencies.length > 0 ? completedLatencies[p95Index] : 0;

  const validPings = wsPingHistory.filter((n) => Number.isFinite(n) && n >= 0);
  const avgWsPingMs =
    validPings.length > 0
      ? Math.round(validPings.reduce((s, n) => s + n, 0) / validPings.length)
      : 0;
  const maxWsPingMs = validPings.length > 0 ? Math.max(...validPings) : 0;

  const activeTasks: ActiveTaskLatencyMetric[] = activeRuns.map((run) => {
    const createdMs = Date.parse(run.createdAt);
    const updatedMs = Date.parse(run.updatedAt);
    return {
      runId: run.id,
      label: run.label,
      taskType: run.taskType,
      status: run.status,
      model: run.effectiveModel || run.requestedModel,
      progressPct: run.progressPct,
      currentStage: run.currentStage,
      elapsedMs: Number.isFinite(createdMs) ? Math.max(0, nowMs - createdMs) : 0,
      sinceLastStepMs: Number.isFinite(updatedMs) ? Math.max(0, nowMs - updatedMs) : 0,
      attempt: run.attempt,
      maxAttempts: run.maxAttempts,
      healCount: run.healCount,
    };
  });

  let healthStatus: GatewayHealthSnapshot['healthStatus'] = 'healthy';
  if (transport === 'reconnecting') {
    healthStatus = 'offline';
  } else if (
    retryingOrHealingCount > 0 ||
    avgWsPingMs > 500 ||
    (terminalCount >= 3 && successRatePct < 70)
  ) {
    healthStatus = 'degraded';
  }

  return {
    healthStatus,
    activeCount: activeTasks.length,
    queuedCount,
    retryingOrHealingCount,
    completedCount: completedRuns.length,
    failedCount: failedRuns.length,
    totalHeals,
    successRatePct,
    avgCompletedLatencyMs,
    p95CompletedLatencyMs,
    avgWsPingMs,
    maxWsPingMs,
    activeTasks,
  };
}

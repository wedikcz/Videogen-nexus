export type StudioTab =
  | 'studio'
  | 'storyboard'
  | 'chat'
  | 'batch'
  | 'analytics'
  | 'ypp'
  | 'vault'
  | 'chronos'
  | 'memory';

export type ThemePreference = 'system' | 'dark' | 'light';

export type LanguageCode = 'cs' | 'en' | 'sk' | 'de';

export type VideoFormatId = 'kratky' | 'medium' | 'large' | 'vysvetleni';

export type VisualStyleId =
  | 'automaticky'
  | 'vlastni'
  | 'klasicky'
  | 'tabule'
  | 'starodavny'
  | 'vystrihovankovy'
  | 'akvarel'
  | 'anime'
  | 'retro_tisk'
  | 'kawaii';

export type TemplateId =
  | 'komercni_makak'
  | 'vidlacky_pruvodce'
  | 'viral_meme_factory'
  | 'chytre_parodie'
  | 'expertni_panel'
  | 'edukacni_explainer';

export type FocusModeId =
  | 'sablony'
  | 'expertni_panel'
  | 'reverzni_inzenyrstvi'
  | 'madlipz_cz';

export type ModelTier = 'slm' | 'llm' | 'lrm';

export interface FormatSpec {
  id: VideoFormatId;
  label: string;
  badge?: string;
  durationRange: string;
  targetDurationSec: number;
  aspectRatio: string;
  description: string;
  baseTokens: number;
}

export interface VisualStyleSpec {
  id: VisualStyleId;
  label: string;
  subtitle: string;
  promptModifier: string;
  requiresSyntheticDisclosure: boolean;
  accentHex: string;
}

export interface CharacterBible {
  id: string;
  name: string;
  avatarKey: 'makak' | 'vidlak' | 'ltx_2_5' | 'wan_2_2';
  voicePersona: string;
  props: string[];
  colorPalette: string[];
  continuityLock: string;
}

export interface TemplateSpec {
  id: TemplateId;
  order: number;
  title: string;
  persona: string;
  dramaturgy: string;
  recommendedFormat: VideoFormatId;
  recommendedStyle: VisualStyleId;
  yppNote: string;
  characterBible: CharacterBible;
  sampleTopics: string[];
  efficiencyBoosters: string[];
  continuationPlans: string[];
}

export interface SourceItem {
  id: string;
  title: string;
  kind: 'repo' | 'url' | 'document' | 'avatar' | 'memory';
  uriOrSnippet: string;
  tokenEstimate: number;
  selected: boolean;
  addedAt: string;
}

export interface MadLipzBlock {
  block_id: number;
  start_sec: number;
  end_sec: number;
  role: 'hook' | 'setup' | 'escalation' | 'punchline';
  speaker: string;
  text: string;
  subtitle_text: string;
  sfx_cue?: string;
  delivery: {
    tone: string;
    pace: string;
    pause_after_sec: number;
    visual_cue: string;
  };
}

export interface ShotItem {
  shotNumber: number;
  timecode: string;
  framing: string;
  cameraMovement: string;
  aspectRatio: string;
  visualPrompt: string;
  prosodyMarkup: string;
  sfxLayer: string;
}

export interface YppComplianceReport {
  score: number;
  voice_transformation_mode: 'original_human_dubbing' | 'directed_prosody_mix' | 'tts_hybrid';
  visual_transformation_required: string[];
  repetitious_risk: 'low' | 'medium' | 'high';
  synthetic_disclosure_required: boolean;
  synthetic_disclosure_reason: string;
  policy_2025_inauthentic_check: 'pass' | 'warning' | 'fail';
  policy_2026_synthetic_check: 'pass' | 'warning' | 'fail';
  policy_2027_activity_readiness: 'pass' | 'warning';
  banned_expert_claim_detected: boolean;
  notes: string;
  recommendations: string[];
}

export interface WedikczPipelineJson {
  pipeline_target: 'wedikcz/video';
  series_name: string;
  target_duration_sec: number;
  ypp_compliance: {
    score: number;
    voice_transformation_mode: string;
    visual_transformation_required: string[];
    repetitious_risk: 'low' | 'medium' | 'high';
    notes: string;
  };
  selected_variant: {
    variant_id: string;
    humor_angle: string;
    hook_summary: string;
    loop_bridge: string;
    blocks: MadLipzBlock[];
  };
  alternative_variants: Array<{
    variant_id: string;
    humor_angle: string;
    hook_summary: string;
  }>;
  youtube_metadata: {
    title: string;
    description: string;
    pinned_comment: string;
  };
}

export interface StudioProject {
  id: string;
  ownerId?: string;
  title: string;
  createdAt: string;
  updatedAt?: string;
  mode: 'draft' | 'full';
  language: LanguageCode;
  format: VideoFormatId;
  style: VisualStyleId;
  customStylePrompt?: string;
  templateId: TemplateId;
  focusMode: FocusModeId;
  topicPrompt: string;
  modelUsed: string;
  modelTier: ModelTier;
  thinkingUsed: boolean;
  tokensUsed: number;
  cacheDiscountActive: boolean;
  characterBible: CharacterBible;
  shots: ShotItem[];
  pipelineJson: WedikczPipelineJson;
  yppAudit: YppComplianceReport;
  qcIterations: number;
  videoAssets?: GeneratedVideoAsset[];
  chatMessages?: StudioChatMessage[];
}

export interface UsageEstimate {
  tier: ModelTier;
  modelId: string;
  thinkingLevel: 'LOW' | 'HIGH';
  expectedTokens: number;
  sourceTokens: number;
  cacheDiscountEligible: boolean;
  estimatedCostCzk: number;
  usedTodayTokens: number;
  dailyQuotaTokens: number;
}

export interface MemoryTierSnapshot {
  cache: {
    activePrefixTokens: number;
    discountPercent: number;
    lastDraftId: string;
  };
  episodic: Array<{
    id: string;
    series: string;
    hookUsed: string;
    humorAngle: string;
    date: string;
  }>;
  fileVault: Array<{
    id: string;
    path: string;
    kind: 'character_bible' | 'source_bundle' | 'r2_render';
    sizeLabel: string;
  }>;
}

export interface TraceLogEntry {
  id: string;
  timestamp: string;
  projectId: string;
  projectTitle: string;
  modelUsed: string;
  modelTier: ModelTier;
  thinkingUsed: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  estimatedCostCzk: number;
  latencyMs: number;
  yppScore: number;
  status: 'success' | 'error';
  errorMessage?: string;
}

export interface AnalyticsSummary {
  totalRuns: number;
  successfulRuns: number;
  totalTokens: number;
  totalCostCzk: number;
  avgYppScore: number;
  avgLatencyMs: number;
  tierBreakdown: Record<ModelTier, { runs: number; tokens: number; costCzk: number }>;
}

export interface BatchJobItem {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  topicPrompt: string;
  format: VideoFormatId;
  style: VisualStyleId;
  templateId: TemplateId;
  language: LanguageCode;
  thinkingMode: boolean;
  mode: 'draft' | 'full';
  status: 'queued' | 'running' | 'completed' | 'failed';
  errorMessage?: string;
  resultProjectId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  avatarDataUrl?: string;
  preferredStyle: VisualStyleId;
  defaultFormat: VideoFormatId;
  language: LanguageCode;
  themePreference: ThemePreference;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTask {
  id: string;
  ownerId: string;
  projectId: string;
  title: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export type SmartInputKind =
  | 'github_repo'
  | 'youtube_url'
  | 'web_url'
  | 'srt_or_transcript'
  | 'code_or_data'
  | 'raw_idea';

export interface SmartIngestResult {
  inputKind: SmartInputKind;
  title: string;
  summary: string;
  keyPoints: string[];
  recommendedTemplate: TemplateId;
  recommendedFormat: VideoFormatId;
  recommendedStyle: VisualStyleId;
  recommendedFocusMode: FocusModeId;
  suggestedTopic: string;
  fetchedLive: boolean;
  sourceItem: SourceItem;
  warning?: string;
}

export interface CriticIssue {
  code: string;
  severity: 'error' | 'warning';
  title: string;
  detail: string;
  autoFixable: boolean;
}

export interface CriticReport {
  passed: boolean;
  score: number;
  checksTotal: number;
  checksPassed: number;
  issues: CriticIssue[];
}

export type VisualEngineTarget = 'ltx_2_5' | 'wan_2_2' | 'flux_pro';

export interface CompiledVisualPrompt {
  shotNumber: number;
  timecode: string;
  engine: VisualEngineTarget;
  resolution: string;
  fps: number;
  durationSec: number;
  seed: number;
  cfgScale: number;
  positivePrompt: string;
  negativePrompt: string;
  cameraMotion: string;
  continuityTag: string;
}

export type GatewayTaskType =
  | 'generate_package'
  | 'auto_ship'
  | 'regenerate_block'
  | 'regenerate_shots'
  | 'regenerate_variant'
  | 'enhance_visual_prompts'
  | 'critic_ai_heal'
  | 'ypp_deep_audit'
  | 'smart_ingest'
  | 'next_episode'
  | 'model_probe'
  | 'veo_director_blueprint'
  | 'veo_video_generate'
  | 'veo_video_extend'
  | 'veo_keyframe_image'
  | 'veo_tts_audio'
  | 'studio_chat'
  | 'transcode_video_formats';

export type GatewayRunStatus =
  | 'queued'
  | 'running'
  | 'retrying'
  | 'healing'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface GatewayStepLog {
  step: string;
  detail: string;
  status: 'info' | 'heal' | 'warn' | 'done' | 'error';
  timestamp: string;
  modelUsed?: string;
}

export interface GatewayRun {
  id: string;
  taskType: GatewayTaskType;
  label: string;
  projectId?: string;
  status: GatewayRunStatus;
  progressPct: number;
  currentStage: string;
  attempt: number;
  maxAttempts: number;
  healCount: number;
  allowModelFallback: boolean;
  requestedModel: string;
  effectiveModel?: string;
  tokensUsed: number;
  latencyMs?: number;
  webhookUrl?: string;
  webhookStatus?: 'pending' | 'delivered' | 'failed' | 'skipped';
  steps: GatewayStepLog[];
  streamPreview?: string;
  payload: Record<string, unknown>;
  result?: Record<string, unknown>;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ModelProbeEntry {
  modelId: string;
  tier: ModelTier;
  thinkingLevel: string;
  paidTierExpected: boolean;
  ok: boolean;
  httpStatus?: number;
  latencyMs: number;
  sampleText?: string;
  errorMessage?: string;
  checkedAt: string;
}

export type GatewayRealtimeEvent =
  | {
      type: 'gateway:init';
      runs: GatewayRun[];
      modelProbes: ModelProbeEntry[];
      batchQueue: BatchJobItem[];
      workerRunning: boolean;
      queuePaused: boolean;
    }
  | { type: 'run:queued'; run: GatewayRun }
  | { type: 'run:updated'; run: GatewayRun }
  | {
      type: 'run:step';
      runId: string;
      step: GatewayStepLog;
      progressPct: number;
      currentStage: string;
      status: GatewayRunStatus;
    }
  | {
      type: 'run:chunk';
      runId: string;
      delta: string;
      preview: string;
    }
  | { type: 'run:completed'; run: GatewayRun }
  | { type: 'run:failed'; run: GatewayRun }
  | { type: 'run:cancelled'; run: GatewayRun }
  | { type: 'model:probes'; probes: ModelProbeEntry[] }
  | {
      type: 'batch:updated';
      jobs: BatchJobItem[];
      workerRunning: boolean;
      queuePaused: boolean;
    }
  | {
      type: 'vault:updated';
      projects: StudioProject[];
      sources: SourceItem[];
      memory: MemoryTierSnapshot;
      usedTodayTokens: number;
    }
  | {
      type: 'chat:started';
      streamId: string;
      requestId: string;
      projectId: string;
      userMessage: StudioChatMessage;
      modelUsed: string;
      startedAt: string;
    }
  | {
      type: 'chat:chunk';
      streamId: string;
      requestId: string;
      projectId: string;
      delta: string;
      preview: string;
    }
  | {
      type: 'chat:completed';
      streamId: string;
      requestId: string;
      projectId: string;
      project: StudioProject;
      assistantMessage: StudioChatMessage;
      tokensUsed: number;
      modelUsed: string;
      fallbackEngaged?: boolean;
      fallbackReason?: string;
    }
  | {
      type: 'chat:cancelled';
      streamId: string;
      requestId: string;
      projectId: string;
    }
  | {
      type: 'chat:error';
      streamId: string;
      requestId: string;
      projectId: string;
      error: string;
    };

export type ChatWsClientCommand =
  | {
      type: 'chat:send';
      requestId: string;
      projectId: string;
      message: string;
      modelId?: string;
      thinkingMode?: boolean;
    }
  | {
      type: 'chat:cancel';
      streamId?: string;
      requestId?: string;
    }
  | {
      type: 'chat:clear';
      projectId: string;
    };

export type VideoGenerationMode =
  | 'text_to_video'
  | 'image_to_video'
  | 'first_last_frame'
  | 'ingredients'
  | 'video_to_video'
  | 'extend_video';

export type VideoStudioEngine =
  | 'veo_omni_flash'
  | 'wan_2_2_14b'
  | 'ltx_2_5'
  | 'client_webm_compositor';

export type CameraRigMotion =
  | 'dolly_in'
  | 'dolly_out'
  | 'orbit_360'
  | 'crane_up'
  | 'fpv_drone'
  | 'whip_pan'
  | 'rack_focus'
  | 'handheld_16mm'
  | 'tripod_lock'
  | 'bullet_time';

export type PhysicsPresetId =
  | 'real_newtonian'
  | 'fluid_aerodynamic'
  | 'cloth_hair_sim'
  | 'stylized_stopmotion'
  | 'zero_gravity';

export type LightingPresetId =
  | 'golden_hour'
  | 'neon_cyberpunk'
  | 'studio_three_point'
  | 'moonlight_noir'
  | 'overcast_diffused'
  | 'volumetric_godrays';

export interface VeoWanVideoSpec {
  mode: VideoGenerationMode;
  engine: VideoStudioEngine;
  prompt: string;
  negativePrompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
  resolution: '360p' | '720p' | '1080p' | '4k';
  fps: 24 | 30 | 60;
  cameraMotion: CameraRigMotion;
  motionIntensity: number;
  motionBrushZone: 'full_frame' | 'subject_foreground' | 'camera_background' | 'hands_props';
  lensFocalMm: 14 | 24 | 35 | 50 | 85 | 135;
  shutterAngle: 90 | 180 | 360;
  lighting: LightingPresetId;
  physicsPreset: PhysicsPresetId;
  seed: number;
  cfgScale: number;
  temporalAntiFlicker: boolean;
  enableNativeAudio: boolean;
  dialogueText: string;
  voiceName: 'Kore' | 'Puck' | 'Charon' | 'Fenrir' | 'Aoede' | 'Zephyr';
  voiceActingStyle: string;
  backchannelTags: boolean;
  foleySfxPrompt: string;
  ambiencePrompt: string;
  musicCuePrompt: string;
  audioNegativePrompt: string;
  startKeyframeDataUrl?: string;
  endKeyframeDataUrl?: string;
  referenceImageDataUrls?: string[];
  sourceVideoMediaUrl?: string;
  sourceVideoDataUrl?: string;
  previousInteractionId?: string;
}

export type VideoExportFormat = 'mp4' | 'webm' | 'mov' | 'gif';
export type VideoQualityTier = 'hq' | 'draft';

export interface VideoFormatVariant {
  format: VideoExportFormat;
  mediaUrl: string;
  mimeType: string;
  sizeBytes: number;
  codecLabel: string;
  createdAt: string;
  quality?: VideoQualityTier;
  bitrateKbps?: number;
  resolutionLabel?: string;
}

export interface StudioChatAction {
  id: string;
  type: 'apply_hook' | 'update_block_text' | 'set_youtube_title' | 'apply_veo_prompt' | 'render_mp4';
  label: string;
  value: string;
  blockId?: number;
}

export interface StudioChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelUsed?: string;
  tokensUsed?: number;
  suggestedActions?: StudioChatAction[];
  createdAt: string;
}

export interface GeneratedVideoAsset {
  id: string;
  projectId: string;
  mode: VideoGenerationMode;
  engine: VideoStudioEngine;
  modelUsed: string;
  prompt: string;
  compiledPrompt: string;
  aspectRatio: '16:9' | '9:16';
  durationSec: number;
  resolution: string;
  fps: number;
  seed: number;
  cameraMotion: CameraRigMotion;
  physicsPreset: PhysicsPresetId;
  mediaUrl: string;
  mimeType: string;
  variants?: VideoFormatVariant[];
  audioUrl?: string;
  interactionId?: string;
  parentAssetId?: string;
  hasNativeAudio: boolean;
  createdAt: string;
  sizeBytes?: number;
}

export interface ActiveTaskLatencyMetric {
  runId: string;
  label: string;
  taskType: GatewayTaskType;
  status: GatewayRunStatus;
  model: string;
  progressPct: number;
  currentStage: string;
  elapsedMs: number;
  sinceLastStepMs: number;
  attempt: number;
  maxAttempts: number;
  healCount: number;
}

export interface GatewayHealthSnapshot {
  healthStatus: 'healthy' | 'degraded' | 'offline';
  activeCount: number;
  queuedCount: number;
  retryingOrHealingCount: number;
  completedCount: number;
  failedCount: number;
  totalHeals: number;
  successRatePct: number;
  avgCompletedLatencyMs: number;
  p95CompletedLatencyMs: number;
  avgWsPingMs: number;
  maxWsPingMs: number;
  activeTasks: ActiveTaskLatencyMetric[];
}



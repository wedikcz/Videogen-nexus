// ChronosForge Engine — Comprehensive Type System for World-Model Driven Video Generation
// Integrates natively with VideoNexus EDC

export type ChronosSubView =
  | 'overview'
  | 'projects'
  | 'worlds'
  | 'characters'
  | 'stories'
  | 'scenes'
  | 'prompt_studio'
  | 'generation_studio'
  | 'assets'
  | 'queue'
  | 'agents'
  | 'reasoning_trace'
  | 'memory'
  | 'gpu'
  | 'observability'
  | 'security'
  | 'settings';

// ==========================================
// 1. PROJECT SYSTEM
// ==========================================
export interface ChronosProject {
  id: string;
  name: string;
  slug: string;
  description: string;
  folderId?: string;
  tags: string[];
  worldId?: string;
  activeVersion: string;
  versionsCount: number;
  isTemplate: boolean;
  visibility: 'private' | 'team' | 'public';
  createdById: string;
  createdAt: string;
  updatedAt: string;
  metrics: {
    totalScenes: number;
    totalShots: number;
    generatedSeconds: number;
    vramHoursUsed: number;
    yppComplianceScore: number;
  };
}

export interface ProjectFolder {
  id: string;
  name: string;
  parentId?: string;
  colorHex: string;
  projectCount: number;
}

export interface ProjectVersionSnapshot {
  id: string;
  projectId: string;
  versionTag: string;
  changeNote: string;
  author: string;
  createdAt: string;
  stateHash: string;
  snapshotData: Record<string, unknown>;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  resourceType: 'project' | 'world' | 'character' | 'scene' | 'generation' | 'gpu';
  resourceId: string;
  status: 'success' | 'failure' | 'warning';
  details: string;
  ipAddress?: string;
}

// ==========================================
// 2. WORLD ENGINE
// ==========================================
export interface WorldLocation {
  id: string;
  name: string;
  climate: string;
  lightingType: string;
  architecturalStyle: string;
  coordinates: { x: number; y: number; z: number };
  loreNotes: string;
  cameraAngles: string[];
}

export interface LoreEntry {
  id: string;
  title: string;
  category: 'history' | 'technology' | 'magic_physics' | 'social_order' | 'faction';
  content: string;
  canonStatus: 'immutable_canon' | 'soft_canon' | 'rumor';
  relatedEntityIds: string[];
}

export interface WorldObject {
  id: string;
  name: string;
  category: 'vehicle' | 'weapon' | 'artifact' | 'prop' | 'structure';
  visualDescription: string;
  functionalRule: string;
  consistencyPromptToken: string;
}

export interface WorldRelationship {
  id: string;
  sourceEntityId: string;
  sourceType: 'character' | 'faction' | 'location';
  targetEntityId: string;
  targetType: 'character' | 'faction' | 'location';
  relationshipKind: 'allied' | 'rival' | 'creator' | 'subservient' | 'neutral';
  description: string;
}

export interface WorldTimelineEvent {
  id: string;
  worldEra: string;
  yearIndex: number;
  title: string;
  eventSummary: string;
  impactOnWorldState: string;
}

export interface WorldModel {
  id: string;
  name: string;
  genre: 'cyberpunk' | 'hard_scifi' | 'dark_fantasy' | 'tech_satire' | 'documentary';
  description: string;
  atmosphereTone: string;
  physicsRules: string;
  aestheticSignature: string;
  locations: WorldLocation[];
  loreArchive: LoreEntry[];
  objects: WorldObject[];
  relationships: WorldRelationship[];
  timeline: WorldTimelineEvent[];
  updatedAt: string;
}

// ==========================================
// 3. CHARACTER ENGINE
// ==========================================
export interface CharacterTrait {
  name: string;
  strength: number; // 0 to 1
  visualManifestation: string;
}

export interface AppearanceLock {
  seedAnchor: number;
  facialStructure: string;
  hairStyleAndColor: string;
  eyeColor: string;
  signatureOutfit: string;
  accessories: string[];
  referenceImageUrls: string[];
  loraTriggerWord?: string;
  negativePromptTokens: string[];
}

export interface VoiceSpecification {
  voiceModelId: string;
  timbre: 'deep_resonant' | 'dry_ironic' | 'warm_narrator' | 'fast_glitch' | 'authoritative';
  pitchShift: number;
  paceWpm: number;
  accent: string;
  sampleAudioUrl?: string;
}

export interface CharacterMemoryEntry {
  id: string;
  eventReference: string;
  emotionalImpression: string;
  impactOnMotivation: string;
  timestamp: string;
}

export interface ChronosCharacter {
  id: string;
  worldId: string;
  name: string;
  role: 'protagonist' | 'antagonist' | 'satirist_glosser' | 'mentor' | 'specialist';
  archetype: string;
  backstory: string;
  traits: CharacterTrait[];
  appearance: AppearanceLock;
  voice: VoiceSpecification;
  memories: CharacterMemoryEntry[];
  consistencyScore: number; // 0 - 100
  embeddingVectorId?: string;
  updatedAt: string;
}

// ==========================================
// 4. SCENE & STORY ENGINE
// ==========================================
export interface ShotCameraMotion {
  type: 'static' | 'pan_left' | 'pan_right' | 'tilt_up' | 'dolly_in' | 'dolly_out' | 'arc_orbit' | 'whip_pan' | 'drone_flythrough';
  speed: 'slow_cinematic' | 'normal' | 'kinetic_rush' | 'subtle_drift';
  focalLengthMm: number;
  depthOfField: 'ultra_shallow_f1.2' | 'cinematic_f2.8' | 'deep_focus_f8';
}

export interface ChronosShot {
  id: string;
  sequenceIndex: number;
  title: string;
  durationSeconds: number;
  characterIds: string[];
  locationId: string;
  visualPrompt: string;
  negativePrompt: string;
  camera: ShotCameraMotion;
  lightingCue: string;
  dialogueScript?: string;
  soundFoleyCue: string;
  targetProvider: VideoProviderType;
  generatedVideoUrl?: string;
  generationStatus: 'idle' | 'queued' | 'rendering' | 'ready' | 'failed';
  renderProgress: number;
  consistencyFlags: string[];
}

export interface ChronosSubscene {
  id: string;
  title: string;
  objective: string;
  shots: ChronosShot[];
}

export interface ChronosAct {
  id: string;
  actNumber: number;
  name: string;
  dramaticBeat: 'hook' | 'inciting_incident' | 'rising_action' | 'climax' | 'resolution' | 'loop_anchor';
  subscenes: ChronosSubscene[];
}

export interface ChronosStoryArc {
  id: string;
  title: string;
  theme: string;
  targetAudience: string;
  episodeCount: number;
  synopsis: string;
  acts: ChronosAct[];
  narrativeMemoryNotes: string[];
}

// ==========================================
// 5. PROMPT ENGINE
// ==========================================
export interface PromptScoreBreakdown {
  visualClarity: number; // 0-100
  temporalMotionSafety: number; // 0-100
  characterConsistencyGuard: number; // 0-100
  yppPolicySafety: number; // 0-100
  lightingCoherence: number; // 0-100
  overallScore: number; // 0-100
}

export interface PromptVersionRecord {
  version: number;
  promptText: string;
  negativePromptText: string;
  score: PromptScoreBreakdown;
  optimizerNotes: string;
  createdAt: string;
}

export interface ChronosPromptTemplate {
  id: string;
  name: string;
  category: 'cinematic_realism' | 'madlipz_satire' | 'macro_cyberpunk' | 'documentary_explainer';
  targetEngine: VideoProviderType;
  templateString: string;
  variablePlaceholders: string[];
  activeVersion: number;
  versions: PromptVersionRecord[];
  tags: string[];
}

// ==========================================
// 6. AI MULTI-AGENT SYSTEM
// ==========================================
export type AgentRoleKind =
  | 'director'
  | 'producer'
  | 'writer'
  | 'storyboarder'
  | 'editor'
  | 'camera'
  | 'voice'
  | 'world_keeper'
  | 'character_keeper'
  | 'consistency_keeper';

export interface AgentToolDeclaration {
  name: string;
  description: string;
  parametersJsonSchema: Record<string, unknown>;
}

export interface AgentReasoningLog {
  id: string;
  timestamp: string;
  stepName: string;
  thought: string;
  toolInvoked?: string;
  toolOutputSnippet?: string;
  confidence: number;
}

export interface AIAgentInstance {
  id: string;
  role: AgentRoleKind;
  displayName: string;
  specialization: string;
  systemDirective: string;
  status: 'idle' | 'reasoning' | 'executing_tool' | 'verifying';
  activeTaskId?: string;
  tools: AgentToolDeclaration[];
  workingMemory: Record<string, unknown>;
  recentLogs: AgentReasoningLog[];
  metrics: {
    tasksCompleted: number;
    avgConfidence: number;
    violationsPrevented: number;
  };
}

export interface ReasoningTraceStep {
  id: string;
  agentId: string;
  agentName: string;
  role: AgentRoleKind;
  stepNumber: number;
  totalSteps: number;
  stepName: string;
  timestamp: string;
  elapsedMs: number;
  thought: string;
  rationale: string;
  decision: string;
  toolInvoked?: string;
  toolInput?: Record<string, unknown>;
  toolOutputSnippet?: string;
  confidence: number;
  status: 'passed' | 'warning' | 'in_progress' | 'failed';
  anchorsVerified?: string[];
  workingMemoryDelta?: Record<string, unknown>;
}

export interface ProductionReasoningTrace {
  id: string;
  traceTitle: string;
  taskDirective: string;
  initiatedAt: string;
  completedAt?: string;
  totalDurationMs: number;
  status: 'completed' | 'running' | 'failed';
  dispatchedJobId?: string;
  steps: ReasoningTraceStep[];
  overallConfidence: number;
  worldModelId?: string;
  characterIds?: string[];
}

// ==========================================
// 7. WORLD MEMORY & PGVECTOR ENGINE
// ==========================================
export interface VectorMemoryRecord {
  id: string;
  dimension: number; // 1536 (OpenAI / Gemini) or 768 (Nomic/GGUF)
  entityType: 'world' | 'character' | 'scene' | 'shot' | 'temporal_arc';
  entityId: string;
  embeddingSnippet: string;
  vectorPreview: number[]; // first 5 dimensions for display
  metadata: Record<string, unknown>;
  similarityScore?: number;
  lastConsolidatedAt: string;
  decayRate: number;
}

export interface SemanticSearchResult {
  record: VectorMemoryRecord;
  cosineSimilarity: number;
  matchedContent: string;
  suggestedAction: string;
}

// ==========================================
// 8. VIDEO ENGINE PROVIDERS & GENERATION
// ==========================================
export type VideoProviderType =
  | 'wan2.2'
  | 'hunyuan'
  | 'cogvideox'
  | 'comfyui'
  | 'flux'
  | 'chronos_model';

export type GenerationTaskType =
  | 'generate'
  | 'upscale'
  | 'edit'
  | 'extend'
  | 'inpaint'
  | 'outpaint'
  | 'consistency_check';

export interface VideoArtifact {
  id: string;
  videoUrl: string;
  draftVideoUrl?: string;
  thumbnailUrl: string;
  format: 'mp4' | 'webm' | 'prores';
  width: number;
  height: number;
  fps: number;
  durationSeconds: number;
  fileSizeBytes: number;
  s3Bucket: string;
  s3Key: string;
  generationMetadata: {
    provider: VideoProviderType;
    steps: number;
    cfgScale: number;
    seed: number;
    denoiseStrength?: number;
    motionBucketId?: number;
    aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
    cameraMotion?: ShotCameraMotion['type'];
  };
}

export interface GenerationJob {
  id: string;
  projectId: string;
  shotId?: string;
  worldId?: string;
  locationId?: string;
  characterIds?: string[];
  taskType: GenerationTaskType;
  provider: VideoProviderType;
  prompt: string;
  compiledPrompt?: string;
  negativePrompt?: string;
  referenceImageUrl?: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
  fps?: number;
  durationSeconds?: number;
  cameraMotion?: ShotCameraMotion['type'];
  seed?: number;
  steps?: number;
  cfgScale?: number;
  denoiseStrength?: number;
  motionBucketId?: number;
  consistencyScore?: number;
  consistencyWarnings?: string[];
  failoverNote?: string;
  priority?: 'low' | 'normal' | 'high' | 'realtime_critical';
  assignedGpuWorkerId?: string;
  status: 'queued' | 'dispatching' | 'processing' | 'completed' | 'failed' | 'cancelled';
  progressPercent: number;
  elapsedMs?: number;
  estimatedRemainingMs?: number;
  vramPeakGb?: number;
  artifact?: VideoArtifact;
  errorMessage?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

// ==========================================
// 9. GPU ORCHESTRATION & CLUSTER
// ==========================================
export interface GPUWorkerNode {
  id: string;
  name: string;
  hostname: string;
  gpuModel: 'NVIDIA H100 80GB SXM5' | 'NVIDIA RTX 4090 24GB' | 'NVIDIA GH200 Grace Hopper' | 'NVIDIA A100 80GB PCIe';
  totalVramGb: number;
  allocatedVramGb: number;
  temperatureCelsius: number;
  powerWatts: number;
  computeUtilizationPercent: number;
  status: 'online_ready' | 'busy_inference' | 'warm_standby' | 'restarting' | 'offline';
  supportedEngines: VideoProviderType[];
  currentJobId?: string;
  jobsProcessedToday: number;
  nodeIp: string;
  driverVersion: string;
  cudaVersion: string;
}

export interface ClusterResourceSchedule {
  clusterTotalVramGb: number;
  clusterUsedVramGb: number;
  activeWorkersCount: number;
  queuedTasksCount: number;
  estimatedThroughputFps: number;
  activeBalancingStrategy: 'round_robin' | 'least_vram_load' | 'priority_sla' | 'thermal_aware';
}

// ==========================================
// 10. ASSET SYSTEM & STORAGE
// ==========================================
export interface AssetItem {
  id: string;
  name: string;
  kind: 'image' | 'video' | 'audio_foley' | 'voice_sample' | 'model_weights' | 'dataset_manifest';
  fileSizeBytes: number;
  mimeType: string;
  s3Url: string;
  thumbnailUrl?: string;
  tags: string[];
  metadata: Record<string, unknown>;
  associatedProjectId?: string;
  associatedCharacterId?: string;
  createdAt: string;
}

// ==========================================
// 11. OBSERVABILITY & SECURITY
// ==========================================
export interface MetricDataPoint {
  timestamp: string;
  value: number;
}

export interface ObservabilitySnapshot {
  systemUptimeSeconds: number;
  apiRequestsPerSec: number;
  avgInferenceLatencyMs: number;
  cacheHitRatioPercent: number;
  openTelemetryTraceCount: number;
  lokiLogLinesPerMin: number;
  sentryErrorRatePercent: number;
  vramUtilizationHistory: MetricDataPoint[];
  generationThroughputHistory: MetricDataPoint[];
}

export interface SecurityUserContext {
  userId: string;
  username: string;
  role: 'super_admin' | 'studio_director' | 'lead_creator' | 'viewer';
  permissions: string[];
  mfaEnabled: boolean;
  activeApiKeyPrefix: string;
  tokenExpiresAt: string;
}

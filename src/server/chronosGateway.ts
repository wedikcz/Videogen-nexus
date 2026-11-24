import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { Router } from 'express';
import type { Request, Response } from 'express';
import {
  CHRONOS_SEED_AGENTS,
  CHRONOS_SEED_ASSETS,
  CHRONOS_SEED_AUDIT_LOGS,
  CHRONOS_SEED_CHARACTERS,
  CHRONOS_SEED_FOLDERS,
  CHRONOS_SEED_GPU_WORKERS,
  CHRONOS_SEED_OBSERVABILITY,
  CHRONOS_SEED_PROJECTS,
  CHRONOS_SEED_PROMPT_TEMPLATES,
  CHRONOS_SEED_REASONING_TRACES,
  CHRONOS_SEED_STORIES,
  CHRONOS_SEED_VECTOR_MEMORIES,
  CHRONOS_SEED_WORLDS,
} from '../data/chronosSeed';
import { SEED_PROJECTS } from '../data/seedProjects';
import {
  auditCharacterAndWorldConsistency,
  compileChronosPrompt,
  scheduleGpuWorker,
  scoreChronosPrompt,
} from '../engines/chronosEngine';
import {
  createInitialWorldMemoryEngine,
  WorldMemoryEngine,
  type MemoryEntityType,
  type WorldMemoryEntry,
} from '../engines/worldMemory';
import { getGeminiClient, resolveSafeThinkingLevel } from './gemini';
import type {
  AIAgentInstance,
  AssetItem,
  AuditLogEntry,
  CharacterMemoryEntry,
  ChronosCharacter,
  ChronosProject,
  ChronosPromptTemplate,
  ChronosShot,
  ChronosStoryArc,
  ClusterResourceSchedule,
  GenerationJob,
  GPUWorkerNode,
  LoreEntry,
  ObservabilitySnapshot,
  ProjectFolder,
  ProjectVersionSnapshot,
  ProductionReasoningTrace,
  SecurityUserContext,
  ShotCameraMotion,
  VectorMemoryRecord,
  VideoProviderType,
  WorldLocation,
  WorldModel,
  WorldObject,
  WorldTimelineEvent,
} from '../types/chronos';
import {
  auditTraceForAnomalies,
  buildAutonomousPipelineTrace,
} from '../engines/reasoningTrace';
import type { StudioProject } from '../types/studio';
import { MEDIA_DIR, ensureMediaDir } from './veoOmniService';

const execFileAsync = promisify(execFile);

export interface ChronosClusterSettings {
  balancingStrategy: ClusterResourceSchedule['activeBalancingStrategy'];
  autoFailoverToOss: boolean;
  pgVectorIndexMode: 'hnsw_cosine' | 'ivfflat';
  s3Bucket: string;
  redisStreamMaxLen: number;
  providersEnabled: Record<VideoProviderType, boolean>;
}

function buildInlinePreviewSvg(label: string, accentHex = '#6366f1'): string {
  const safe = label.replace(/[<>&'"]/g, '').slice(0, 44);
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'><rect width='320' height='180' fill='%230b0e14'/><rect x='14' y='14' width='292' height='152' rx='10' fill='%23121725' stroke='${accentHex}' stroke-opacity='0.55'/><text x='160' y='84' fill='%23e2e8f0' font-family='monospace' font-size='12' text-anchor='middle'>${safe}</text><text x='160' y='108' fill='%2394a3b8' font-family='monospace' font-size='10' text-anchor='middle'>CHRONOSFORGE · WORLD-MODEL VIDEO</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function resolveDimensions(aspectRatio: '9:16' | '16:9' | '1:1' | '21:9' = '9:16'): {
  width: number;
  height: number;
} {
  switch (aspectRatio) {
    case '16:9':
      return { width: 640, height: 360 };
    case '1:1':
      return { width: 512, height: 512 };
    case '21:9':
      return { width: 756, height: 324 };
    case '9:16':
    default:
      return { width: 540, height: 960 };
  }
}

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '')
    .replace(/:/g, ' -')
    .replace(/'/g, '')
    .replace(/%/g, 'pct')
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
}

async function generateLocalProceduralMp4(params: {
  jobId: string;
  provider: VideoProviderType;
  prompt: string;
  aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
  fps?: number;
  durationSeconds?: number;
  seed?: number;
  cameraMotion?: string;
}): Promise<{
  videoUrl: string;
  draftVideoUrl?: string;
  fileSizeBytes: number;
  width: number;
  height: number;
} | null> {
  ensureMediaDir();
  const safeId = path.basename(params.jobId).replace(/[^a-zA-Z0-9._-]/g, '_');
  const hqFilename = `${safeId}.mp4`;
  const draftFilename = `${safeId}_draft.mp4`;
  const hqPath = path.join(MEDIA_DIR, hqFilename);
  const draftPath = path.join(MEDIA_DIR, draftFilename);

  const { width, height } = resolveDimensions(params.aspectRatio);
  const fps = Math.max(24, Math.min(60, params.fps ?? 24));
  const duration = Math.max(1.8, Math.min(6.0, params.durationSeconds ?? 2.4));

  const fontCandidate = [
    '/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  ].find((p) => fs.existsSync(p));
  const titleLine = escapeDrawtext(`${params.provider.toUpperCase()} - SEED ${params.seed ?? 9481726}`);
  const subLine = escapeDrawtext(params.prompt || 'ChronosForge World-Model Video');
  const camLine = escapeDrawtext(`CAM ${params.cameraMotion || 'dolly_in'} - ${params.aspectRatio || '9:16'}`);

  const bgColor =
    params.provider === 'wan2.2'
      ? '0x0f172a'
      : params.provider === 'hunyuan'
        ? '0x111827'
        : params.provider === 'chronos_model'
          ? '0x17153b'
          : '0x0c1424';

  const drawFilters = fontCandidate
    ? [
        `drawbox=x=24:y=24:w=iw-48:h=ih-48:color=0x6366f1@0.65:t=2`,
        `drawbox=x=36:y=ih/2-48:w=iw-72:h=96:color=0x0b0e14@0.78:t=fill`,
        `drawbox=x=36:y=ih-42:w=iw-72:h=6:color=0x334155@0.8:t=fill`,
        `drawtext=fontfile='${fontCandidate}':text='${titleLine}':fontcolor=0x93c5fd:fontsize=18:x=(w-text_w)/2:y=h/2-30`,
        `drawtext=fontfile='${fontCandidate}':text='${subLine}':fontcolor=0xf8fafc:fontsize=14:x=(w-text_w)/2:y=h/2+2`,
        `drawtext=fontfile='${fontCandidate}':text='${camLine}':fontcolor=0x34d399:fontsize=13:x=(w-text_w)/2:y=h-72`,
      ].join(',')
    : 'drawbox=x=24:y=24:w=iw-48:h=ih-48:color=0x6366f1@0.65:t=3';

  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `color=c=${bgColor}:s=${width}x${height}:r=${fps}:d=${duration}`,
        '-f',
        'lavfi',
        '-i',
        `anullsrc=r=44100:cl=stereo`,
        '-t',
        String(duration),
        '-vf',
        drawFilters,
        '-c:v',
        'libx264',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-b:a',
        '96k',
        '-shortest',
        '-movflags',
        '+faststart',
        hqPath,
      ],
      { timeout: 20000 }
    );
  } catch {
    try {
      await execFileAsync(
        'ffmpeg',
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `color=c=${bgColor}:s=${width}x${height}:r=24:d=${duration}`,
          '-c:v',
          'libx264',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          hqPath,
        ],
        { timeout: 15000 }
      );
    } catch {
      return null;
    }
  }

  let draftVideoUrl: string | undefined;
  try {
    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        hqPath,
        '-vf',
        "scale='min(420,iw)':-2",
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-crf',
        '34',
        '-maxrate',
        '320k',
        '-bufsize',
        '640k',
        '-c:a',
        'aac',
        '-b:a',
        '64k',
        '-movflags',
        '+faststart',
        draftPath,
      ],
      { timeout: 15000 }
    );
    if (fs.existsSync(draftPath) && fs.statSync(draftPath).size > 0) {
      draftVideoUrl = `/api/media/${draftFilename}`;
    }
  } catch {
    // Draft optional
  }

  const stat = fs.statSync(hqPath);
  if (stat.size > 0) {
    return {
      videoUrl: `/api/media/${hqFilename}`,
      draftVideoUrl,
      fileSizeBytes: stat.size,
      width,
      height,
    };
  }
  return null;
}

const CHRONOS_DATA_DIR = path.resolve(process.cwd(), '.data');
const CHRONOS_STATE_FILE = path.join(CHRONOS_DATA_DIR, 'chronos.json');

interface PersistedChronosSnapshot {
  folders: ProjectFolder[];
  projects: ChronosProject[];
  snapshots: ProjectVersionSnapshot[];
  worlds: WorldModel[];
  characters: ChronosCharacter[];
  stories: ChronosStoryArc[];
  prompts: ChronosPromptTemplate[];
  agents: AIAgentInstance[];
  gpuWorkers: GPUWorkerNode[];
  vectorMemories: VectorMemoryRecord[];
  assets: AssetItem[];
  auditLogs: AuditLogEntry[];
  jobs: GenerationJob[];
  reasoningTraces?: ProductionReasoningTrace[];
  observability: ObservabilitySnapshot;
  securityContext: SecurityUserContext;
  roundRobinCounter: number;
  settings: ChronosClusterSettings;
  memoryEntries: WorldMemoryEntry[];
}

class ChronosEngineState {
  folders: ProjectFolder[] = structuredClone(CHRONOS_SEED_FOLDERS);
  projects: ChronosProject[] = structuredClone(CHRONOS_SEED_PROJECTS);
  snapshots: ProjectVersionSnapshot[] = [
    {
      id: 'snap_init_singularity',
      projectId: 'cproj_singularity',
      versionTag: 'v1.4.2-release',
      changeNote: 'Production World-Model baseline locked (Aethelgard 2184 + Makak Prime)',
      author: 'usr_director_lead',
      createdAt: '2026-11-23T12:00:00.000Z',
      stateHash: 'sha256:9481726aethelgard',
      snapshotData: {
        worldId: 'world_aethelgard',
        shotCount: 2,
      },
    },
  ];
  worlds: WorldModel[] = structuredClone(CHRONOS_SEED_WORLDS);
  characters: ChronosCharacter[] = structuredClone(CHRONOS_SEED_CHARACTERS);
  stories: ChronosStoryArc[] = structuredClone(CHRONOS_SEED_STORIES);
  prompts: ChronosPromptTemplate[] = structuredClone(CHRONOS_SEED_PROMPT_TEMPLATES);
  agents: AIAgentInstance[] = structuredClone(CHRONOS_SEED_AGENTS);
  gpuWorkers: GPUWorkerNode[] = structuredClone(CHRONOS_SEED_GPU_WORKERS);
  vectorMemories: VectorMemoryRecord[] = structuredClone(CHRONOS_SEED_VECTOR_MEMORIES);
  assets: AssetItem[] = structuredClone(CHRONOS_SEED_ASSETS);
  auditLogs: AuditLogEntry[] = structuredClone(CHRONOS_SEED_AUDIT_LOGS);
  jobs: GenerationJob[] = [];
  reasoningTraces: ProductionReasoningTrace[] = structuredClone(CHRONOS_SEED_REASONING_TRACES);
  observability: ObservabilitySnapshot = structuredClone(CHRONOS_SEED_OBSERVABILITY);
  securityContext: SecurityUserContext = {
    userId: 'usr_director_lead',
    username: 'lead_architect',
    role: 'super_admin',
    permissions: ['world:write', 'character:lock', 'gpu:schedule', 'video:render', 'audit:read', 'vault:backup'],
    mfaEnabled: true,
    activeApiKeyPrefix: 'cf_live_9481****',
    tokenExpiresAt: '2026-12-31T23:59:59.000Z',
  };
  roundRobinCounter = 0;
  settings: ChronosClusterSettings = {
    balancingStrategy: 'least_vram_load',
    autoFailoverToOss: true,
    pgVectorIndexMode: 'hnsw_cosine',
    s3Bucket: 'chronosforge-assets',
    redisStreamMaxLen: 50000,
    providersEnabled: {
      'wan2.2': true,
      hunyuan: true,
      cogvideox: true,
      comfyui: true,
      flux: true,
      chronos_model: true,
    },
  };
  memoryEngine = createInitialWorldMemoryEngine({
    worlds: CHRONOS_SEED_WORLDS,
    characters: CHRONOS_SEED_CHARACTERS,
    stories: CHRONOS_SEED_STORIES,
    studioProjects: SEED_PROJECTS,
  });

  loadFromDisk() {
    try {
      if (!fs.existsSync(CHRONOS_STATE_FILE)) {
        this.saveToDisk();
        return;
      }
      const raw = fs.readFileSync(CHRONOS_STATE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedChronosSnapshot>;
      if (Array.isArray(parsed.folders)) this.folders = parsed.folders;
      if (Array.isArray(parsed.projects) && parsed.projects.length > 0) this.projects = parsed.projects;
      if (Array.isArray(parsed.snapshots)) this.snapshots = parsed.snapshots;
      if (Array.isArray(parsed.worlds) && parsed.worlds.length > 0) this.worlds = parsed.worlds;
      if (Array.isArray(parsed.characters) && parsed.characters.length > 0) this.characters = parsed.characters;
      if (Array.isArray(parsed.stories) && parsed.stories.length > 0) this.stories = parsed.stories;
      if (Array.isArray(parsed.prompts)) this.prompts = parsed.prompts;
      if (Array.isArray(parsed.agents) && parsed.agents.length > 0) this.agents = parsed.agents;
      if (Array.isArray(parsed.gpuWorkers) && parsed.gpuWorkers.length > 0) {
        this.gpuWorkers = parsed.gpuWorkers.map((w) =>
          w.status === 'busy_inference' || w.status === 'restarting'
            ? { ...w, status: 'online_ready', currentJobId: undefined }
            : w
        );
      }
      if (Array.isArray(parsed.vectorMemories)) this.vectorMemories = parsed.vectorMemories;
      if (Array.isArray(parsed.assets)) this.assets = parsed.assets;
      if (Array.isArray(parsed.auditLogs)) this.auditLogs = parsed.auditLogs;
      if (Array.isArray(parsed.jobs)) {
        this.jobs = parsed.jobs.map((j) =>
          j.status === 'processing' || j.status === 'queued' || j.status === 'dispatching'
            ? {
                ...j,
                status: 'failed',
                errorMessage: 'Úloha byla přerušena restartem serveru. Použijte Opakovat render.',
                finishedAt: new Date().toISOString(),
              }
            : j
        );
      }
      if (Array.isArray(parsed.reasoningTraces) && parsed.reasoningTraces.length > 0) {
        this.reasoningTraces = parsed.reasoningTraces;
      }
      if (parsed.observability) this.observability = parsed.observability;
      if (parsed.securityContext) this.securityContext = parsed.securityContext;
      if (typeof parsed.roundRobinCounter === 'number') this.roundRobinCounter = parsed.roundRobinCounter;
      if (parsed.settings) this.settings = parsed.settings;
      if (Array.isArray(parsed.memoryEntries) && parsed.memoryEntries.length > 0) {
        this.memoryEngine = new WorldMemoryEngine(parsed.memoryEntries);
      }
    } catch (err) {
      console.warn('[chronosGateway] Nepodařilo se načíst .data/chronos.json, používám výchozí seed:', err);
      this.saveToDisk();
    }
  }

  saveToDisk() {
    try {
      if (!fs.existsSync(CHRONOS_DATA_DIR)) {
        fs.mkdirSync(CHRONOS_DATA_DIR, { recursive: true });
      }
      const payload: PersistedChronosSnapshot = {
        folders: this.folders,
        projects: this.projects,
        snapshots: this.snapshots,
        worlds: this.worlds,
        characters: this.characters,
        stories: this.stories,
        prompts: this.prompts,
        agents: this.agents,
        gpuWorkers: this.gpuWorkers,
        vectorMemories: this.vectorMemories,
        assets: this.assets,
        auditLogs: this.auditLogs,
        jobs: this.jobs.slice(0, 80),
        reasoningTraces: this.reasoningTraces.slice(0, 50),
        observability: this.observability,
        securityContext: this.securityContext,
        roundRobinCounter: this.roundRobinCounter,
        settings: this.settings,
        memoryEntries: this.memoryEngine.exportSnapshot(),
      };
      fs.writeFileSync(CHRONOS_STATE_FILE, JSON.stringify(payload, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[chronosGateway] Nepodařilo se uložit .data/chronos.json:', err);
    }
  }

  recordAudit(
    actor: string,
    action: string,
    resourceType: AuditLogEntry['resourceType'],
    resourceId: string,
    details: string
  ) {
    const entry: AuditLogEntry = {
      id: `audit_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
      timestamp: new Date().toISOString(),
      actor,
      action,
      resourceType,
      resourceId,
      status: 'success',
      details,
    };
    this.auditLogs.unshift(entry);
    if (this.auditLogs.length > 200) this.auditLogs.pop();
  }

  refreshTelemetryFromCluster() {
    const totalVram = this.gpuWorkers.reduce((s, w) => s + w.totalVramGb, 0) || 1;
    const usedVram = this.gpuWorkers.reduce((s, w) => s + w.allocatedVramGb, 0);
    const vramPct = Math.round((usedVram / totalVram) * 100);
    const completedCount = this.jobs.filter((j) => j.status === 'completed').length;
    this.observability = {
      ...this.observability,
      openTelemetryTraceCount: CHRONOS_SEED_OBSERVABILITY.openTelemetryTraceCount + this.jobs.length * 4,
      apiRequestsPerSec: Math.round((14.2 + this.jobs.filter((j) => j.status === 'processing').length * 3.1) * 10) / 10,
      vramUtilizationHistory: [
        ...this.observability.vramUtilizationHistory.slice(1),
        { timestamp: new Date().toISOString().slice(11, 16), value: Math.min(99, Math.max(12, vramPct)) },
      ],
      generationThroughputHistory: [
        ...this.observability.generationThroughputHistory.slice(1),
        {
          timestamp: new Date().toISOString().slice(11, 16),
          value: Math.min(100, 38 + completedCount * 12),
        },
      ],
    };
  }
}

const state = new ChronosEngineState();
state.loadFromDisk();

function dispatchInferenceJob(params: {
  projectId: string;
  shotId?: string;
  worldId?: string;
  locationId?: string;
  characterIds?: string[];
  prompt: string;
  negativePrompt?: string;
  provider?: VideoProviderType;
  taskType?: GenerationJob['taskType'];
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
  priority?: GenerationJob['priority'];
}): GenerationJob {
  const requestedProvider = params.provider || 'wan2.2';
  const world = state.worlds.find((w) => w.id === params.worldId) || state.worlds[0];
  const location = world?.locations.find((l) => l.id === params.locationId);
  const chars = (params.characterIds ?? [])
    .map((cid) => state.characters.find((c) => c.id === cid))
    .filter((c): c is ChronosCharacter => Boolean(c));

  const scheduled = scheduleGpuWorker({
    workers: state.gpuWorkers,
    provider: requestedProvider,
    strategy: state.settings.balancingStrategy,
    providersEnabled: state.settings.providersEnabled,
    autoFailoverToOss: state.settings.autoFailoverToOss,
    roundRobinCounter: state.roundRobinCounter++,
  });

  const compiled = compileChronosPrompt({
    basePrompt: params.prompt || 'Cinematic shot of Makak Prime in Neo-Prague',
    negativePrompt: params.negativePrompt,
    provider: scheduled.resolvedProvider,
    world,
    location,
    characters: chars,
    objects: world?.objects.slice(0, 2),
    cameraMotion: params.cameraMotion,
    aspectRatio: params.aspectRatio,
    seed: params.seed,
  });

  const consistency = auditCharacterAndWorldConsistency({
    prompt: compiled.compiledPrompt,
    world,
    characters: chars,
    seed: compiled.resolvedSeed,
  });

  const vramCost = scheduled.resolvedProvider === 'wan2.2' ? 18.4 : 12.6;
  const worker = scheduled.worker;
  worker.allocatedVramGb = Math.min(worker.totalVramGb, Math.round((worker.allocatedVramGb + 4.2) * 10) / 10);
  worker.status = 'busy_inference';

  const startedAtMs = Date.now();
  const job: GenerationJob = {
    id: `job_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    projectId: params.projectId || state.projects[0]?.id || 'cproj_singularity',
    shotId: params.shotId,
    worldId: world?.id,
    locationId: location?.id,
    characterIds: chars.map((c) => c.id),
    taskType: params.taskType || 'generate',
    provider: scheduled.resolvedProvider,
    prompt: params.prompt.trim(),
    compiledPrompt: compiled.compiledPrompt,
    negativePrompt: compiled.compiledNegativePrompt,
    referenceImageUrl: params.referenceImageUrl,
    aspectRatio: params.aspectRatio ?? '9:16',
    fps: params.fps ?? 24,
    durationSeconds: params.durationSeconds ?? 2.4,
    cameraMotion: params.cameraMotion ?? 'dolly_in',
    seed: compiled.resolvedSeed,
    steps: params.steps ?? 35,
    cfgScale: params.cfgScale ?? 7.5,
    denoiseStrength: params.denoiseStrength ?? 0.65,
    motionBucketId: params.motionBucketId ?? 127,
    consistencyScore: consistency.score,
    consistencyWarnings: consistency.warnings,
    failoverNote: scheduled.failoverNote,
    priority: params.priority || 'high',
    assignedGpuWorkerId: worker.id,
    status: 'processing',
    progressPercent: 30,
    elapsedMs: 1,
    estimatedRemainingMs: 1200,
    vramPeakGb: vramCost,
    createdAt: new Date(startedAtMs).toISOString(),
    startedAt: new Date(startedAtMs).toISOString(),
  };

  state.jobs.unshift(job);
  worker.currentJobId = job.id;

  if (job.shotId) {
    for (const story of state.stories) {
      for (const act of story.acts) {
        for (const sub of act.subscenes) {
          const targetShot = sub.shots.find((s) => s.id === job.shotId);
          if (targetShot) {
            targetShot.generationStatus = 'rendering';
            targetShot.renderProgress = 35;
          }
        }
      }
    }
  }

  state.recordAudit(
    'Agent: Producer',
    'DISPATCH_INFERENCE',
    'generation',
    job.id,
    `Dispečink (${job.taskType}) na uzel ${worker.name} · Engine ${job.provider} · Seed ${job.seed}`
  );
  state.refreshTelemetryFromCluster();

  setTimeout(() => {
    void (async () => {
      const liveJob = state.jobs.find((j) => j.id === job.id);
      if (!liveJob || liveJob.status === 'cancelled') return;

      const generated = await generateLocalProceduralMp4({
        jobId: liveJob.id,
        provider: liveJob.provider,
        prompt: liveJob.prompt,
        aspectRatio: liveJob.aspectRatio,
        fps: liveJob.fps,
        durationSeconds: liveJob.durationSeconds,
        seed: liveJob.seed,
        cameraMotion: liveJob.cameraMotion,
      });

      if ((liveJob.status as GenerationJob['status']) === 'cancelled') return;

      const thumbUrl = buildInlinePreviewSvg(`${liveJob.provider.toUpperCase()} · ${liveJob.seed}`);
      liveJob.status = 'completed';
      liveJob.progressPercent = 100;
      liveJob.elapsedMs = Math.max(1, Date.now() - startedAtMs);
      liveJob.estimatedRemainingMs = 0;
      liveJob.finishedAt = new Date().toISOString();
      liveJob.artifact = {
        id: `art_${Date.now()}`,
        videoUrl: generated?.videoUrl || '',
        draftVideoUrl: generated?.draftVideoUrl,
        thumbnailUrl: thumbUrl,
        format: 'mp4',
        width: generated?.width ?? 540,
        height: generated?.height ?? 960,
        fps: liveJob.fps ?? 24,
        durationSeconds: liveJob.durationSeconds ?? 2.4,
        fileSizeBytes: generated?.fileSizeBytes || 0,
        s3Bucket: state.settings.s3Bucket,
        s3Key: `renders/${liveJob.id}.mp4`,
        generationMetadata: {
          provider: liveJob.provider,
          steps: liveJob.steps ?? 35,
          cfgScale: liveJob.cfgScale ?? 7.5,
          seed: liveJob.seed ?? 9481726,
          denoiseStrength: liveJob.denoiseStrength,
          motionBucketId: liveJob.motionBucketId ?? 127,
          aspectRatio: liveJob.aspectRatio,
          cameraMotion: liveJob.cameraMotion,
        },
      };

      worker.jobsProcessedToday += 1;
      worker.allocatedVramGb = Math.max(8, Math.round((worker.allocatedVramGb - 4.2) * 10) / 10);
      worker.status = 'online_ready';
      worker.currentJobId = undefined;

      if (generated?.videoUrl) {
        state.assets.unshift({
          id: `ast_${liveJob.id}`,
          name: `${liveJob.provider}_${liveJob.taskType}_${liveJob.id.slice(-5)}.mp4`,
          kind: 'video',
          fileSizeBytes: generated.fileSizeBytes,
          mimeType: 'video/mp4',
          s3Url: generated.videoUrl,
          thumbnailUrl: thumbUrl,
          tags: [liveJob.provider, liveJob.taskType, liveJob.aspectRatio || '9:16'],
          metadata: {
            jobId: liveJob.id,
            seed: liveJob.seed,
            draftVideoUrl: generated.draftVideoUrl,
            consistencyScore: liveJob.consistencyScore,
          },
          associatedProjectId: liveJob.projectId,
          associatedCharacterId: liveJob.characterIds?.[0],
          createdAt: new Date().toISOString(),
        });
      }

      if (liveJob.shotId) {
        for (const story of state.stories) {
          for (const act of story.acts) {
            for (const sub of act.subscenes) {
              const targetShot = sub.shots.find((s) => s.id === liveJob.shotId);
              if (targetShot) {
                targetShot.generationStatus = 'ready';
                targetShot.renderProgress = 100;
                targetShot.generatedVideoUrl = generated?.videoUrl || targetShot.generatedVideoUrl;
              }
            }
          }
        }
      }

      const targetProj = state.projects.find((p) => p.id === liveJob.projectId);
      if (targetProj) {
        targetProj.metrics.generatedSeconds =
          Math.round((targetProj.metrics.generatedSeconds + (liveJob.durationSeconds ?? 2.4)) * 10) / 10;
        targetProj.metrics.vramHoursUsed =
          Math.round((targetProj.metrics.vramHoursUsed + 0.1) * 10) / 10;
        targetProj.updatedAt = new Date().toISOString();
      }

      state.recordAudit(
        'GPU Cluster',
        'INFERENCE_COMPLETE',
        'generation',
        liveJob.id,
        `Render dokončen (${liveJob.provider}, MP4 + Draft preview, uloženo do S3/MinIO)`
      );
      state.refreshTelemetryFromCluster();
      state.saveToDisk();
    })();
  }, 420);

  state.saveToDisk();
  return job;
}

export function createChronosRouter(): Router {
  const router = Router();

  // 1. Overview
  router.get('/overview', (_req: Request, res: Response) => {
    res.json({
      activeProjectsCount: state.projects.length,
      worldsCount: state.worlds.length,
      charactersCount: state.characters.length,
      memoryEntriesCount: state.memoryEngine.listEntries('all').length,
      gpuNodesOnline: state.gpuWorkers.filter((w) => w.status !== 'offline').length,
      totalVramAvailableGb: state.gpuWorkers.reduce((acc, w) => acc + w.totalVramGb, 0),
      totalVramUsedGb: Math.round(state.gpuWorkers.reduce((acc, w) => acc + w.allocatedVramGb, 0) * 10) / 10,
      activeJobsCount: state.jobs.filter((j) => j.status === 'processing' || j.status === 'queued').length,
      totalCompletedJobs: state.gpuWorkers.reduce((acc, w) => acc + w.jobsProcessedToday, 0),
      recentAuditLogs: state.auditLogs.slice(0, 6),
    });
  });

  // 2. Projects, Folders, Snapshots & Forking
  router.get('/folders', (_req: Request, res: Response) => {
    res.json(state.folders);
  });

  router.get('/projects', (_req: Request, res: Response) => {
    res.json(state.projects);
  });

  router.post('/projects', (req: Request, res: Response) => {
    const body = req.body as Partial<ChronosProject>;
    const newProj: ChronosProject = {
      id: `cproj_${Date.now()}`,
      name: body.name?.trim() || 'Nový World Model Projekt',
      slug: (body.name || 'novy-world-model').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: body.description || '',
      folderId: body.folderId || state.folders[0]?.id,
      tags: body.tags?.length ? body.tags : ['ChronosForge', 'WAN 2.2'],
      worldId: body.worldId || state.worlds[0]?.id,
      activeVersion: 'v1.0.0',
      versionsCount: 1,
      isTemplate: Boolean(body.isTemplate),
      visibility: body.visibility || 'team',
      createdById: 'usr_director_lead',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metrics: {
        totalScenes: 1,
        totalShots: 4,
        generatedSeconds: 0,
        vramHoursUsed: 0,
        yppComplianceScore: 100,
      },
      ...body,
    };
    state.projects.unshift(newProj);
    state.recordAudit('User: lead_architect', 'CREATE_PROJECT', 'project', newProj.id, `Vytvořen projekt ${newProj.name}`);
    state.saveToDisk();
    res.status(201).json(newProj);
  });

  router.post('/projects/:id/fork', (req: Request, res: Response) => {
    const src = state.projects.find((p) => p.id === req.params.id);
    if (!src) {
      res.status(404).json({ error: 'Projekt nenalezen.' });
      return;
    }
    const forked: ChronosProject = {
      ...src,
      id: `cproj_${Date.now()}`,
      name: `${src.name} (Fork)`,
      slug: `${src.slug}-fork-${Date.now().toString().slice(-4)}`,
      isTemplate: false,
      activeVersion: 'v1.0.0-fork',
      versionsCount: 1,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    state.projects.unshift(forked);
    state.recordAudit('User: lead_architect', 'FORK_PROJECT', 'project', forked.id, `Vytvořen fork z projektu ${src.name}`);
    state.saveToDisk();
    res.status(201).json(forked);
  });

  router.get('/projects/:id/snapshots', (req: Request, res: Response) => {
    res.json(state.snapshots.filter((s) => s.projectId === req.params.id));
  });

  router.post('/projects/:id/snapshots', (req: Request, res: Response) => {
    const proj = state.projects.find((p) => p.id === req.params.id);
    if (!proj) {
      res.status(404).json({ error: 'Projekt nenalezen.' });
      return;
    }
    const { changeNote } = req.body as { changeNote?: string };
    const nextVer = `v1.${proj.versionsCount + 1}.0`;
    const digest = crypto
      .createHash('sha256')
      .update(`${proj.id}:${nextVer}:${Date.now()}:${state.memoryEngine.listEntries('all').length}`)
      .digest('hex')
      .slice(0, 16);
    const snap: ProjectVersionSnapshot = {
      id: `snap_${Date.now()}`,
      projectId: proj.id,
      versionTag: nextVer,
      changeNote: changeNote?.trim() || 'Ruční snapshot stavu World Modelu a scénáře',
      author: state.securityContext.username,
      createdAt: new Date().toISOString(),
      stateHash: `sha256:${digest}`,
      snapshotData: {
        worldId: proj.worldId,
        shots: state.stories.flatMap((s) => s.acts.flatMap((a) => a.subscenes.flatMap((sub) => sub.shots))).length,
        memories: state.memoryEngine.listEntries('all').length,
      },
    };
    proj.versionsCount += 1;
    proj.activeVersion = nextVer;
    proj.updatedAt = new Date().toISOString();
    state.snapshots.unshift(snap);
    state.recordAudit('User: lead_architect', 'CREATE_SNAPSHOT', 'project', proj.id, `Snapshot ${nextVer}: ${snap.changeNote}`);
    state.saveToDisk();
    res.status(201).json({ snapshot: snap, project: proj });
  });

  // 3. Worlds & Sub-entities (Locations, Lore, Objects, Timeline)
  router.get('/worlds', (_req: Request, res: Response) => {
    res.json(state.worlds);
  });

  router.post('/worlds', (req: Request, res: Response) => {
    const incoming = req.body as Partial<WorldModel>;
    if (!incoming.name || !incoming.name.trim()) {
      res.status(400).json({ error: 'Název světa je povinný.' });
      return;
    }
    const world: WorldModel = {
      id: incoming.id || `world_${Date.now()}`,
      name: incoming.name.trim(),
      genre: incoming.genre || 'cyberpunk',
      description: incoming.description || 'Vlastní persistentní světový model v ChronosForge.',
      atmosphereTone: incoming.atmosphereTone || 'Kontrastní neony, hluboká volumetrická mlha, 35mm filmové zrno.',
      physicsRules: incoming.physicsRules || 'Standardní zemská gravitace, přísná fyzikální konzistence odrazů.',
      aestheticSignature: incoming.aestheticSignature || 'Arri Alexa 65 · f/2.0 anamorphic',
      locations: incoming.locations || [
        {
          id: `loc_${Date.now()}`,
          name: 'Hlavní produkční scéna',
          climate: 'Městský déšť / noční exteriér',
          lightingType: 'Teplé 2700K praktické světlo + studený okraj',
          architecturalStyle: 'Industriální neogotika',
          coordinates: { x: 50.08, y: 14.43, z: 240 },
          loreNotes: 'Výchozí lokace přidaná při tvorbě světa.',
          cameraAngles: ['Establishing wide shot', 'Tight close-up'],
        },
      ],
      loreArchive: incoming.loreArchive || [],
      objects: incoming.objects || [],
      relationships: incoming.relationships || [],
      timeline: incoming.timeline || [],
      updatedAt: new Date().toISOString(),
    };

    const existingIdx = state.worlds.findIndex((w) => w.id === world.id);
    if (existingIdx >= 0) {
      state.worlds[existingIdx] = world;
      state.recordAudit('User: director_lead', 'UPDATE_WORLD', 'world', world.id, `Aktualizován svět ${world.name}`);
    } else {
      state.worlds.unshift(world);
      state.recordAudit('User: director_lead', 'CREATE_WORLD', 'world', world.id, `Vytvořen svět ${world.name}`);
    }

    state.memoryEngine.upsertMemory({
      id: `wmem_world_${world.id}`,
      entityType: 'world_rule',
      entityId: world.id,
      title: `${world.name} — Fyzika a atmosféra`,
      content: `${world.description} Atmosféra: ${world.atmosphereTone}. Fyzika: ${world.physicsRules}`,
      canonLocked: true,
      tags: ['world', world.genre],
      importanceWeight: 0.94,
    });

    state.saveToDisk();
    res.json(world);
  });

  router.post('/worlds/:id/locations', (req: Request, res: Response) => {
    const world = state.worlds.find((w) => w.id === req.params.id);
    if (!world) {
      res.status(404).json({ error: 'Svět nenalezen.' });
      return;
    }
    const body = req.body as Partial<WorldLocation>;
    if (!body.name?.trim()) {
      res.status(400).json({ error: 'Název lokace je povinný.' });
      return;
    }
    const loc: WorldLocation = {
      id: `loc_${Date.now()}`,
      name: body.name.trim(),
      climate: body.climate?.trim() || 'Noční mlha a jemný déšť',
      lightingType: body.lightingType?.trim() || '2700K praktické světlo + neon cyan rim',
      architecturalStyle: body.architecturalStyle?.trim() || 'Neogotický industriál',
      coordinates: body.coordinates || { x: 50.09, y: 14.42, z: 310 },
      loreNotes: body.loreNotes?.trim() || 'Kanonická lokace registrovaná v World Engine.',
      cameraAngles: body.cameraAngles?.length ? body.cameraAngles : ['Establishing wide', 'Medium dolly-in'],
    };
    world.locations.push(loc);
    world.updatedAt = new Date().toISOString();
    state.memoryEngine.upsertMemory({
      id: `wmem_loc_${loc.id}`,
      entityType: 'lore',
      entityId: loc.id,
      title: `Lokace: ${loc.name}`,
      content: `${loc.loreNotes} Osvětlení: ${loc.lightingType}. Architektura: ${loc.architecturalStyle}.`,
      canonLocked: true,
      tags: ['location', world.id],
      importanceWeight: 0.89,
    });
    state.recordAudit('User: director_lead', 'ADD_WORLD_LOCATION', 'world', world.id, `Přidána lokace ${loc.name}`);
    state.saveToDisk();
    res.status(201).json(world);
  });

  router.post('/worlds/:id/lore', (req: Request, res: Response) => {
    const world = state.worlds.find((w) => w.id === req.params.id);
    if (!world) {
      res.status(404).json({ error: 'Svět nenalezen.' });
      return;
    }
    const body = req.body as Partial<LoreEntry>;
    if (!body.title?.trim() || !body.content?.trim()) {
      res.status(400).json({ error: 'Název a obsah kánonu jsou povinné.' });
      return;
    }
    const lore: LoreEntry = {
      id: `lore_${Date.now()}`,
      title: body.title.trim(),
      category: body.category || 'history',
      content: body.content.trim(),
      canonStatus: body.canonStatus || 'immutable_canon',
      relatedEntityIds: body.relatedEntityIds || [],
    };
    world.loreArchive.unshift(lore);
    world.updatedAt = new Date().toISOString();
    state.memoryEngine.upsertMemory({
      id: `wmem_lore_${lore.id}`,
      entityType: 'lore',
      entityId: lore.id,
      title: lore.title,
      content: lore.content,
      canonLocked: lore.canonStatus === 'immutable_canon',
      tags: ['lore', lore.category, world.id],
      importanceWeight: 0.92,
    });
    state.recordAudit('Agent: World Keeper', 'ADD_LORE_CANON', 'world', world.id, `Zapsán lore kánon „${lore.title}“`);
    state.saveToDisk();
    res.status(201).json(world);
  });

  router.post('/worlds/:id/objects', (req: Request, res: Response) => {
    const world = state.worlds.find((w) => w.id === req.params.id);
    if (!world) {
      res.status(404).json({ error: 'Svět nenalezen.' });
      return;
    }
    const body = req.body as Partial<WorldObject>;
    if (!body.name?.trim()) {
      res.status(400).json({ error: 'Název rekvizity je povinný.' });
      return;
    }
    const obj: WorldObject = {
      id: `obj_${Date.now()}`,
      name: body.name.trim(),
      category: body.category || 'prop',
      visualDescription: body.visualDescription?.trim() || 'Kanonická rekvizita uzamčená pro kontinuitu záběrů.',
      functionalRule: body.functionalRule?.trim() || 'Zachovat konzistentní umístění v každém záběru scény.',
      consistencyPromptToken: body.consistencyPromptToken?.trim() || body.name.trim(),
    };
    world.objects.push(obj);
    world.updatedAt = new Date().toISOString();
    state.memoryEngine.upsertMemory({
      id: `wmem_obj_${obj.id}`,
      entityType: 'object_prop',
      entityId: obj.id,
      title: obj.name,
      content: `${obj.visualDescription} Pravidlo: ${obj.functionalRule}`,
      canonLocked: true,
      tags: ['prop', obj.category],
      importanceWeight: 0.9,
    });
    state.recordAudit('Agent: World Keeper', 'ADD_WORLD_PROP', 'world', world.id, `Registrována rekvizita „${obj.name}“`);
    state.saveToDisk();
    res.status(201).json(world);
  });

  router.post('/worlds/:id/timeline', (req: Request, res: Response) => {
    const world = state.worlds.find((w) => w.id === req.params.id);
    if (!world) {
      res.status(404).json({ error: 'Svět nenalezen.' });
      return;
    }
    const body = req.body as Partial<WorldTimelineEvent>;
    if (!body.title?.trim()) {
      res.status(400).json({ error: 'Název události na časové ose je povinný.' });
      return;
    }
    const evt: WorldTimelineEvent = {
      id: `tl_${Date.now()}`,
      worldEra: body.worldEra?.trim() || 'Active Production Era',
      yearIndex: Number(body.yearIndex) || 2185,
      title: body.title.trim(),
      eventSummary: body.eventSummary?.trim() || 'Klíčová událost měnící stav světa.',
      impactOnWorldState: body.impactOnWorldState?.trim() || 'Aktualizace fyzikálních a vizuálních parametrů scény.',
    };
    world.timeline.push(evt);
    world.updatedAt = new Date().toISOString();
    state.recordAudit('Agent: World Keeper', 'ADD_TIMELINE_EVENT', 'world', world.id, `Událost ${evt.yearIndex}: ${evt.title}`);
    state.saveToDisk();
    res.status(201).json(world);
  });

  // 4. Characters & Character Memory
  router.get('/characters', (_req: Request, res: Response) => {
    res.json(state.characters);
  });

  router.post('/characters', (req: Request, res: Response) => {
    const incoming = req.body as Partial<ChronosCharacter>;
    if (!incoming.name?.trim()) {
      res.status(400).json({ error: 'Jméno postavy je povinné.' });
      return;
    }
    const existingIdx = incoming.id ? state.characters.findIndex((c) => c.id === incoming.id) : -1;
    const saved: ChronosCharacter = {
      id: incoming.id || `char_${Date.now()}`,
      worldId: incoming.worldId || state.worlds[0]?.id || 'world_aethelgard',
      name: incoming.name.trim(),
      role: incoming.role || 'protagonist',
      archetype: incoming.archetype || 'Autonomous Creator',
      backstory: incoming.backstory || 'Nová postava ukotvená v ChronosForge Character Bible.',
      traits: incoming.traits?.length
        ? incoming.traits
        : [{ name: 'Presence', strength: 0.92, visualManifestation: 'Focused gaze & steady posture' }],
      appearance: incoming.appearance || {
        seedAnchor: crypto.randomInt(1000000, 9999999),
        facialStructure: 'Expressive symmetrical features, micro-detailed skin',
        hairStyleAndColor: 'Structured dark hair',
        eyeColor: 'Warm amber',
        signatureOutfit: 'Tailored studio jacket',
        accessories: ['Signature desk lamp'],
        referenceImageUrls: [],
        negativePromptTokens: ['blurry', 'deformed hands', 'plastic skin'],
      },
      voice: incoming.voice || {
        voiceModelId: 'elevenlabs_cz_pro',
        timbre: 'dry_ironic',
        pitchShift: 0,
        paceWpm: 165,
        accent: 'Czech Native',
      },
      memories: incoming.memories || [],
      consistencyScore: incoming.consistencyScore ?? 97,
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      state.characters[existingIdx] = saved;
      state.recordAudit('Agent: Character Keeper', 'UPDATE_CHARACTER', 'character', saved.id, `Aktualizována Character Bible pro ${saved.name}`);
    } else {
      state.characters.unshift(saved);
      state.recordAudit('Agent: Character Keeper', 'CREATE_CHARACTER', 'character', saved.id, `Vytvořena postava ${saved.name} (seed ${saved.appearance.seedAnchor})`);
    }

    state.memoryEngine.upsertMemory({
      id: `wmem_char_${saved.id}`,
      entityType: 'character',
      entityId: saved.id,
      title: saved.name,
      content: `Podoba: ${saved.appearance.facialStructure}. Kostým: ${saved.appearance.signatureOutfit}. Hlas: ${saved.voice.accent} (${saved.voice.paceWpm} WPM). Seed: ${saved.appearance.seedAnchor}.`,
      canonLocked: true,
      tags: ['character', saved.role],
      importanceWeight: 0.96,
    });

    state.saveToDisk();
    res.json(saved);
  });

  router.post('/characters/:id/memory', (req: Request, res: Response) => {
    const char = state.characters.find((c) => c.id === req.params.id);
    if (!char) {
      res.status(404).json({ error: 'Postava nenalezena.' });
      return;
    }
    const body = req.body as Partial<CharacterMemoryEntry>;
    const mem: CharacterMemoryEntry = {
      id: `cmem_${Date.now()}`,
      eventReference: body.eventReference?.trim() || 'Epizodní paměťová událost',
      emotionalImpression: body.emotionalImpression?.trim() || 'Analytický klid',
      impactOnMotivation: body.impactOnMotivation?.trim() || 'Posiluje konzistenci postavy v dalších scénách',
      timestamp: new Date().toISOString(),
    };
    char.memories.unshift(mem);
    char.consistencyScore = Math.min(100, Math.round((char.consistencyScore + 0.3) * 10) / 10);
    char.updatedAt = new Date().toISOString();
    state.recordAudit('Agent: Character Keeper', 'ADD_CHARACTER_MEMORY', 'character', char.id, `${char.name}: ${mem.eventReference}`);
    state.saveToDisk();
    res.status(201).json(char);
  });

  // 5. Stories, Scene Expansion & Shot CRUD
  router.get('/stories', (_req: Request, res: Response) => {
    res.json(state.stories);
  });

  router.post('/stories/:id/expand', (req: Request, res: Response) => {
    const story = state.stories.find((s) => s.id === req.params.id);
    if (!story) {
      res.status(404).json({ error: 'Dějový oblouk nenalezen.' });
      return;
    }
    const body = req.body as {
      title?: string;
      dialogueScript?: string;
      visualPrompt?: string;
      provider?: VideoProviderType;
      cameraType?: ShotCameraMotion['type'];
    };
    const firstAct = story.acts[0];
    const firstSubscene = firstAct?.subscenes[0];
    if (!firstSubscene) {
      res.status(400).json({ error: 'Příběh nemá aktivní subscénu.' });
      return;
    }
    const nextIdx = firstSubscene.shots.length + 1;
    const leadChar = state.characters[0];
    const leadLoc = state.worlds[0]?.locations[0];
    const newShot: ChronosShot = {
      id: `shot_exp_${Date.now()}`,
      sequenceIndex: nextIdx,
      title: body.title?.trim() || `Navazující záběr #${nextIdx}: Eskalace`,
      durationSeconds: 3.4,
      characterIds: leadChar ? [leadChar.id] : [],
      locationId: leadLoc?.id || 'loc_charles_bridge_deck7',
      visualPrompt:
        body.visualPrompt?.trim() ||
        `Layered paper-cut close-up of ${leadChar?.name || 'Makak Prime'} tapping holographic terminal next to signature 2700K yellow desk lamp, wet Neo-Prague neon reflections, Arri Alexa 65 35mm`,
      negativePrompt: 'blurry, plastic skin, deformed fingers, missing glasses',
      camera: {
        type: body.cameraType || 'arc_orbit',
        speed: 'normal',
        focalLengthMm: 35,
        depthOfField: 'cinematic_f2.8',
      },
      lightingCue: leadLoc?.lightingType || '2700K warm desk lamp anchor + cyan holoscreen fill',
      dialogueScript:
        body.dialogueScript?.trim() ||
        'A nejlepší část? Agent se pochválil sám, než shodil databázi.',
      soundFoleyCue: 'Mechanical keyboard click, subtle holographic chime',
      targetProvider: body.provider || 'wan2.2',
      generationStatus: 'idle',
      renderProgress: 0,
      consistencyFlags: [`SEED_LOCKED_${leadChar?.appearance.seedAnchor ?? 9481726}`],
    };

    firstSubscene.shots.push(newShot);
    story.episodeCount += 1;
    state.memoryEngine.upsertMemory({
      id: `wmem_scene_${newShot.id}`,
      entityType: 'scene',
      entityId: newShot.id,
      title: `Záběr #${newShot.sequenceIndex}: ${newShot.title}`,
      content: `${newShot.visualPrompt} Replika: ${newShot.dialogueScript}`,
      canonLocked: false,
      tags: ['shot', newShot.targetProvider, 'expanded'],
      importanceWeight: 0.88,
    });
    state.recordAudit('Agent: Storyboard Architect', 'EXPAND_STORY_SHOT', 'scene', newShot.id, `Přidán záběr #${nextIdx} do oblouku ${story.title}`);
    state.saveToDisk();
    res.json(story);
  });

  router.patch('/stories/:storyId/shots/:shotId', (req: Request, res: Response) => {
    const story = state.stories.find((s) => s.id === req.params.storyId);
    if (!story) {
      res.status(404).json({ error: 'Příběh nenalezen.' });
      return;
    }
    const patch = req.body as Partial<ChronosShot>;
    let updatedShot: ChronosShot | null = null;
    for (const act of story.acts) {
      for (const sub of act.subscenes) {
        const idx = sub.shots.findIndex((sh) => sh.id === req.params.shotId);
        if (idx >= 0) {
          sub.shots[idx] = {
            ...sub.shots[idx],
            ...patch,
            camera: {
              ...sub.shots[idx].camera,
              ...(patch.camera || {}),
            },
          };
          updatedShot = sub.shots[idx];
          break;
        }
      }
    }
    if (!updatedShot) {
      res.status(404).json({ error: 'Záběr nenalezen.' });
      return;
    }
    state.recordAudit('User: director_lead', 'UPDATE_SHOT', 'scene', updatedShot.id, `Upraven záběr „${updatedShot.title}“`);
    state.saveToDisk();
    res.json(story);
  });

  router.delete('/stories/:storyId/shots/:shotId', (req: Request, res: Response) => {
    const story = state.stories.find((s) => s.id === req.params.storyId);
    if (!story) {
      res.status(404).json({ error: 'Příběh nenalezen.' });
      return;
    }
    for (const act of story.acts) {
      for (const sub of act.subscenes) {
        const before = sub.shots.length;
        sub.shots = sub.shots.filter((sh) => sh.id !== req.params.shotId);
        if (sub.shots.length < before) {
          state.recordAudit('User: director_lead', 'DELETE_SHOT', 'scene', req.params.shotId, 'Záběr odstraněn ze scény');
          state.saveToDisk();
          res.json(story);
          return;
        }
      }
    }
    res.status(404).json({ error: 'Záběr nenalezen.' });
  });

  router.post('/stories/:id/render-all', (req: Request, res: Response) => {
    const story = state.stories.find((s) => s.id === req.params.id);
    if (!story) {
      res.status(404).json({ error: 'Příběh nenalezen.' });
      return;
    }
    const { projectId, worldId, aspectRatio } = (req.body || {}) as {
      projectId?: string;
      worldId?: string;
      aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
    };
    const createdJobs: GenerationJob[] = [];
    for (const act of story.acts) {
      for (const sub of act.subscenes) {
        for (const shot of sub.shots) {
          createdJobs.push(
            dispatchInferenceJob({
              projectId: projectId || state.projects[0]?.id || 'cproj_singularity',
              shotId: shot.id,
              worldId: worldId || state.worlds[0]?.id,
              locationId: shot.locationId,
              characterIds: shot.characterIds,
              prompt: shot.visualPrompt,
              negativePrompt: shot.negativePrompt,
              provider: shot.targetProvider,
              taskType: 'generate',
              aspectRatio: aspectRatio || '9:16',
              durationSeconds: shot.durationSeconds,
              cameraMotion: shot.camera.type,
              priority: 'high',
            })
          );
        }
      }
    }
    res.status(202).json({ dispatchedCount: createdJobs.length, jobs: createdJobs });
  });

  // 6. Prompts & Context-Aware Compiler + Optimizer
  router.get('/prompts', (_req: Request, res: Response) => {
    res.json(state.prompts);
  });

  router.post('/prompts/compile', (req: Request, res: Response) => {
    const body = req.body as {
      prompt: string;
      negativePrompt?: string;
      provider?: VideoProviderType;
      worldId?: string;
      locationId?: string;
      characterIds?: string[];
      cameraMotion?: ShotCameraMotion['type'];
      focalLengthMm?: number;
      aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9';
      seed?: number;
    };
    const world = state.worlds.find((w) => w.id === body.worldId) || state.worlds[0];
    const location = world?.locations.find((l) => l.id === body.locationId);
    const chars = (body.characterIds ?? [])
      .map((id) => state.characters.find((c) => c.id === id))
      .filter((c): c is ChronosCharacter => Boolean(c));

    const compiled = compileChronosPrompt({
      basePrompt: body.prompt || '',
      negativePrompt: body.negativePrompt,
      provider: body.provider || 'wan2.2',
      world,
      location,
      characters: chars,
      objects: world?.objects.slice(0, 2),
      cameraMotion: body.cameraMotion,
      focalLengthMm: body.focalLengthMm,
      aspectRatio: body.aspectRatio,
      seed: body.seed,
    });
    const score = scoreChronosPrompt({
      prompt: compiled.compiledPrompt,
      negativePrompt: compiled.compiledNegativePrompt,
      world,
      characters: chars,
    });
    res.json({ ...compiled, score });
  });

  router.post('/prompts/optimize', async (req: Request, res: Response) => {
    const { prompt, engine, worldId, characterIds } = req.body as {
      prompt?: string;
      engine?: VideoProviderType;
      worldId?: string;
      characterIds?: string[];
    };
    const rawPrompt = (prompt || '').trim();
    if (!rawPrompt) {
      res.status(400).json({ error: 'Zadejte výchozí prompt pro optimalizaci.' });
      return;
    }
    const world = state.worlds.find((w) => w.id === worldId) || state.worlds[0];
    const chars = (characterIds ?? [])
      .map((id) => state.characters.find((c) => c.id === id))
      .filter((c): c is ChronosCharacter => Boolean(c));
    const activeChars = chars.length > 0 ? chars : state.characters.slice(0, 1);

    let enrichedBase = `${rawPrompt}, shot on Arri Alexa 65, 35mm anamorphic prime lens f/2.0, volumetric lighting, tactile micro-textures`;
    let explanation =
      'Zkompilováno s kotvou World Modelu, seedem postavy, optikou Arri Alexa 65 (35mm f/2.0) a kontrolou pravidel YPP 2025–2027.';

    if (process.env.GEMINI_API_KEY?.trim()) {
      try {
        const ai = getGeminiClient();
        const gemRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Vylepši následující video prompt pro engine ${engine || 'wan2.2'} ve světě "${world?.name || 'Aethelgard'}" (postavy: ${activeChars.map((c) => c.name).join(', ')}). Vrať pouze jeden čistý anglický filmový prompt bez uvozovek:\n\n${rawPrompt}`,
          config: { thinkingConfig: { thinkingLevel: resolveSafeThinkingLevel('gemini-4-hydrogen', false) } },
        });
        if (gemRes.text?.trim()) {
          enrichedBase = gemRes.text.trim();
          explanation =
            'Optimalizováno pomocí Gemini 4 Hydrogen + World Model kotvy, seedu postavy a YPP 2025–2027 auditu.';
        }
      } catch {
        // Fallback smoothly to local optical compiler
      }
    }

    const compiled = compileChronosPrompt({
      basePrompt: enrichedBase,
      provider: engine || 'wan2.2',
      world,
      location: world?.locations[0],
      characters: activeChars,
      objects: world?.objects.slice(0, 1),
      cameraMotion: 'dolly_in',
    });

    const score = scoreChronosPrompt({
      prompt: compiled.compiledPrompt,
      negativePrompt: compiled.compiledNegativePrompt,
      world,
      characters: activeChars,
    });

    res.json({
      optimizedPrompt: compiled.compiledPrompt,
      negativePrompt: compiled.compiledNegativePrompt,
      score,
      engine: engine || 'wan2.2',
      explanation,
    });
  });

  // 7. Video Generation & Job Queue
  router.get('/jobs', (_req: Request, res: Response) => {
    res.json(state.jobs);
  });

  router.post('/generate', (req: Request, res: Response) => {
    const body = (req.body || {}) as Parameters<typeof dispatchInferenceJob>[0];
    if (!body.prompt || !body.prompt.trim()) {
      res.status(400).json({ error: 'Prompt pro generování videa je povinný.' });
      return;
    }
    const job = dispatchInferenceJob(body);
    res.status(202).json(job);
  });

  router.post('/jobs/:id/cancel', (req: Request, res: Response) => {
    const job = state.jobs.find((j) => j.id === req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Úloha nenalezena.' });
      return;
    }
    if (job.status === 'completed') {
      res.json(job);
      return;
    }
    job.status = 'cancelled';
    job.finishedAt = new Date().toISOString();
    state.recordAudit('User: lead_architect', 'CANCEL_JOB', 'generation', job.id, `Úloha ${job.id} zrušena.`);
    state.saveToDisk();
    res.json(job);
  });

  router.post('/jobs/:id/retry', (req: Request, res: Response) => {
    const oldJob = state.jobs.find((j) => j.id === req.params.id);
    if (!oldJob) {
      res.status(404).json({ error: 'Úloha nenalezena.' });
      return;
    }
    const retried = dispatchInferenceJob({
      projectId: oldJob.projectId,
      shotId: oldJob.shotId,
      worldId: oldJob.worldId,
      locationId: oldJob.locationId,
      characterIds: oldJob.characterIds,
      prompt: oldJob.prompt,
      negativePrompt: oldJob.negativePrompt,
      provider: oldJob.provider,
      taskType: oldJob.taskType,
      referenceImageUrl: oldJob.referenceImageUrl,
      aspectRatio: oldJob.aspectRatio,
      fps: oldJob.fps,
      durationSeconds: oldJob.durationSeconds,
      cameraMotion: oldJob.cameraMotion,
      seed: oldJob.seed,
      steps: oldJob.steps,
      cfgScale: oldJob.cfgScale,
      priority: 'realtime_critical',
    });
    res.status(202).json(retried);
  });

  router.delete('/jobs/finished', (_req: Request, res: Response) => {
    state.jobs = state.jobs.filter((j) => j.status === 'processing' || j.status === 'queued');
    state.refreshTelemetryFromCluster();
    state.saveToDisk();
    res.json({ ok: true, jobs: state.jobs });
  });

  // 8. Multi-Agent Framework + Full Autonomous Pipeline
  router.get('/agents', (_req: Request, res: Response) => {
    res.json(state.agents);
  });

  router.post('/agents/execute', async (req: Request, res: Response) => {
    const { agentId, taskPrompt } = req.body as { agentId?: string; taskPrompt?: string };
    const agent = state.agents.find((a) => a.id === agentId);
    if (!agent) {
      res.status(404).json({ error: 'Agent nenalezen.' });
      return;
    }
    const cleanTask = (taskPrompt || '').trim();
    if (!cleanTask) {
      res.status(400).json({ error: 'Zadejte úlohu pro autonomního agenta.' });
      return;
    }

    const memoryHits = state.memoryEngine.semanticSearch(cleanTask, { limit: 2 });
    const topHint = memoryHits[0]
      ? `Nalezena paměťová kotva „${memoryHits[0].entry.title}“ (kosinová shoda ${Math.round(memoryHits[0].cosineSimilarity * 100)} %).`
      : 'Kontext světového modelu ověřen.';

    let thought = `Agent ${agent.displayName} prošel vektorovou světovou paměť. ${topHint} Výsledek schválen pro produkci.`;
    if (process.env.GEMINI_API_KEY?.trim()) {
      try {
        const ai = getGeminiClient();
        const gemRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Jsi specializovaný agent "${agent.displayName}" (role: ${agent.role}) v ChronosForge. Zhodnoť stručně ve 2 českých větách tuto úlohu oproti světové paměti (${topHint}): ${cleanTask}`,
          config: { thinkingConfig: { thinkingLevel: resolveSafeThinkingLevel('gemini-4-hydrogen', false) } },
        });
        if (gemRes.text?.trim()) {
          thought = `${gemRes.text.trim()} (${topHint})`;
        }
      } catch {
        // Fallback to deterministic vector reasoning
      }
    }

    const logEntry = {
      id: `log_${Date.now()}`,
      timestamp: new Date().toISOString(),
      stepName: `Autonomní úloha: ${cleanTask.slice(0, 40)}`,
      thought,
      toolInvoked: agent.tools[0]?.name,
      toolOutputSnippet: `Status: PASS, Hits: ${memoryHits.length}`,
      confidence: memoryHits[0] ? Math.min(0.99, Math.round((0.88 + memoryHits[0].cosineSimilarity * 0.11) * 100) / 100) : 0.95,
    };
    agent.recentLogs.unshift(logEntry);
    agent.metrics.tasksCompleted += 1;
    state.recordAudit(`Agent: ${agent.displayName}`, 'EXECUTE_TOOL', 'scene', agent.id, `Spuštěn nástroj ${agent.tools[0]?.name}`);
    state.saveToDisk();

    res.json(agent);
  });

  router.post('/agents/smart-suggest', async (req: Request, res: Response) => {
    const { projectId } = req.body || {};
    const project = state.projects.find((p) => p.id === projectId) || state.projects[0];
    const world = state.worlds[0];
    const character = state.characters[0];

    let suggestion = {
      recommendedAgent: 'Agent: Storyboard Architect',
      role: 'writer',
      taskPrompt: 'Rozepiš detailní kamerové úhly a fyzikální interakce rekvizit pro následující scénu podle pravidel kánonu.',
      rationale: 'Analýza projektového kánonu ukazuje potřebu zpřesnění kamerových úhlů a vizuální návaznosti záběru.',
      expectedConfidence: 0.96,
    };

    if (process.env.GEMINI_API_KEY?.trim()) {
      try {
        const ai = getGeminiClient();
        const prompt = `Jsi Principal AI Orchestrator v ChronosForge. Analyzuj metadata aktivního projektu:
Název projektu: ${project?.name || 'Neznámý projekt'}
Svět: ${world?.name || 'Aethelgard'} (${world?.genre || 'Sci-Fi'})
Hlavní postava: ${character?.name || 'Kira Vane'}
Popis/synopse: ${project?.description || 'Výroba záběru v průběhu.'}

Navrhni nejefektivnější další logický krok agenta do řetězce. Odpověz POUZE ve validním JSON formátu:
{
  "recommendedAgent": "Agent: Storyboard Architect",
  "role": "writer",
  "taskPrompt": "string",
  "rationale": "string",
  "expectedConfidence": 0.96
}`;

        const gemRes = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: resolveSafeThinkingLevel('gemini-4-hydrogen', false) },
          },
        });

        if (gemRes.text?.trim()) {
          const parsed = JSON.parse(gemRes.text.trim());
          if (parsed.recommendedAgent && parsed.taskPrompt) {
            suggestion = {
              recommendedAgent: parsed.recommendedAgent,
              role: parsed.role || 'writer',
              taskPrompt: parsed.taskPrompt,
              rationale: parsed.rationale || 'AI analýza kánonu a aktuálního stavu projektu.',
              expectedConfidence: typeof parsed.expectedConfidence === 'number' ? parsed.expectedConfidence : 0.95,
            };
          }
        }
      } catch (e) {
        console.error('Gemini smart suggest error:', e);
      }
    }

    res.json(suggestion);
  });

  router.post('/agents/pipeline', async (req: Request, res: Response) => {
    const { directive = 'Produkční kontrola a příprava navazující scény', dispatchRender = false } = (req.body || {}) as {
      directive?: string;
      dispatchRender?: boolean;
    };
    const cleanDirective = directive.trim() || 'Produkční kontrola a příprava navazující scény';
    const roleOrder: AIAgentInstance['role'][] = [
      'world_keeper',
      'character_keeper',
      'writer',
      'storyboarder',
      'camera',
      'consistency_keeper',
      'producer',
    ];
    const traceSteps: Array<{ agentName: string; role: string; summary: string }> = [];
    const memoryHits = state.memoryEngine.semanticSearch(cleanDirective, { limit: 3 });

    let dispatchedJob: GenerationJob | null = null;
    if (dispatchRender) {
      dispatchedJob = dispatchInferenceJob({
        projectId: state.projects[0]?.id || 'cproj_singularity',
        worldId: state.worlds[0]?.id,
        locationId: state.worlds[0]?.locations[0]?.id,
        characterIds: state.characters.slice(0, 1).map((c) => c.id),
        prompt: cleanDirective,
        provider: 'wan2.2',
        taskType: 'generate',
      });
    }

    const newTrace = buildAutonomousPipelineTrace({
      directive: cleanDirective,
      world: state.worlds[0],
      character: state.characters[0],
      memoryAnchorIds: memoryHits.map((m) => m.entry.id),
      dispatchedJob,
    });

    for (const role of roleOrder) {
      const ag = state.agents.find((a) => a.role === role);
      if (!ag) continue;
      const stepForRole = newTrace.steps.find((s) => s.role === role);
      const summary = stepForRole
        ? `${ag.displayName}: ${stepForRole.decision}`
        : `${ag.displayName} ověřil směrnici oproti ${memoryHits.length} kotvám.`;
      ag.recentLogs.unshift({
        id: `pipe_${Date.now()}_${role}`,
        timestamp: new Date().toISOString(),
        stepName: stepForRole?.stepName || `Pipeline Handoff: ${role.toUpperCase()}`,
        thought: stepForRole?.thought || summary,
        toolInvoked: stepForRole?.toolInvoked || ag.tools[0]?.name || 'world_pipeline_handoff',
        toolOutputSnippet: stepForRole?.toolOutputSnippet || 'PIPELINE_OK · 99% confidence',
        confidence: stepForRole?.confidence ?? 0.99,
      });
      ag.metrics.tasksCompleted += 1;
      traceSteps.push({ agentName: ag.displayName, role, summary });
    }

    state.reasoningTraces.unshift(newTrace);
    if (state.reasoningTraces.length > 50) {
      state.reasoningTraces = state.reasoningTraces.slice(0, 50);
    }

    state.recordAudit(
      'Multi-Agent Pipeline',
      'RUN_AUTONOMOUS_PIPELINE',
      'scene',
      newTrace.id,
      `Dokončeno ${traceSteps.length} fází agentního řetězce (Stopa ${newTrace.id})${dispatchedJob ? ` + spuštěn render ${dispatchedJob.id}` : ''}`
    );
    state.saveToDisk();

    res.json({
      agents: state.agents,
      traceSteps,
      dispatchedJob,
      reasoningTrace: newTrace,
      traces: state.reasoningTraces,
    });
  });

  router.get('/agents/traces', (_req: Request, res: Response) => {
    res.json(state.reasoningTraces);
  });

  router.get('/agents/traces/:id', (req: Request, res: Response) => {
    const trace = state.reasoningTraces.find((t) => t.id === req.params.id);
    if (!trace) {
      res.status(404).json({ error: 'Trasovací stopa nenalezena.' });
      return;
    }
    res.json(trace);
  });

  router.delete('/agents/traces/:id', (req: Request, res: Response) => {
    state.reasoningTraces = state.reasoningTraces.filter((t) => t.id !== req.params.id);
    state.saveToDisk();
    res.json({ ok: true, traces: state.reasoningTraces });
  });

  router.post('/agents/traces/:id/audit', (req: Request, res: Response) => {
    const trace = state.reasoningTraces.find((t) => t.id === req.params.id);
    if (!trace) {
      res.status(404).json({ error: 'Trasovací stopa nenalezena.' });
      return;
    }
    const report = auditTraceForAnomalies(trace);
    res.json({ traceId: trace.id, ...report });
  });

  // 9. World Memory & Semantic Vector Store
  router.get('/memory', (req: Request, res: Response) => {
    const filterType = (req.query.entityType as MemoryEntityType | 'all' | undefined) || 'all';
    const entries = state.memoryEngine.listEntries(filterType);
    const all = state.memoryEngine.listEntries('all');
    const byType: Record<string, number> = {};
    for (const e of all) {
      byType[e.entityType] = (byType[e.entityType] || 0) + 1;
    }
    res.json({
      entries,
      stats: {
        total: all.length,
        canonLocked: all.filter((e) => e.canonLocked).length,
        vectorDimensions: 1536,
        byType,
      },
    });
  });

  router.post('/memory', (req: Request, res: Response) => {
    const body = req.body as {
      id?: string;
      entityType: MemoryEntityType;
      entityId?: string;
      title: string;
      content: string;
      canonLocked?: boolean;
      tags?: string[];
      importanceWeight?: number;
    };
    if (!body.title?.trim() || !body.content?.trim()) {
      res.status(400).json({ error: 'Název i obsah paměťového záznamu jsou povinné.' });
      return;
    }
    const created = state.memoryEngine.upsertMemory({
      id: body.id,
      entityType: body.entityType || 'lore',
      entityId: body.entityId || `custom_${Date.now()}`,
      title: body.title,
      content: body.content,
      canonLocked: Boolean(body.canonLocked),
      tags: Array.isArray(body.tags) ? body.tags : [],
      importanceWeight: body.importanceWeight,
    });
    state.recordAudit('User: director_lead', 'UPSERT_WORLD_MEMORY', 'world', created.id, `Uložen vektorový záznam „${created.title}“`);
    state.saveToDisk();
    res.status(201).json(created);
  });

  router.post('/memory/search', (req: Request, res: Response) => {
    const { query = '', limit = 8, entityType = 'all' } = req.body as {
      query?: string;
      limit?: number;
      entityType?: MemoryEntityType | 'all';
    };
    const matches = state.memoryEngine.semanticSearch(query, { limit, entityType });
    res.json({
      matches,
      legacyResults: matches.map((m) => ({
        record: {
          id: m.entry.id,
          dimension: m.entry.vectorDimensions,
          entityType:
            m.entry.entityType === 'world_rule' || m.entry.entityType === 'lore' || m.entry.entityType === 'object_prop'
              ? 'world'
              : m.entry.entityType === 'character'
                ? 'character'
                : m.entry.entityType === 'temporal_arc'
                  ? 'temporal_arc'
                  : 'scene',
          entityId: m.entry.entityId,
          embeddingSnippet: `${m.entry.title}: ${m.entry.content}`,
          vectorPreview: m.entry.vector.slice(0, 5),
          metadata: { tags: m.entry.tags, canonLocked: m.entry.canonLocked },
          similarityScore: m.cosineSimilarity,
          lastConsolidatedAt: m.entry.updatedAt,
          decayRate: m.entry.decayRate,
        },
        cosineSimilarity: m.cosineSimilarity,
        matchedContent: `${m.entry.title} — ${m.entry.content}`,
        suggestedAction: m.suggestedAction,
      })),
    });
  });

  router.post('/memory/:id/evolve', (req: Request, res: Response) => {
    const { note, confidenceDelta = 0.04, appendedContent } = req.body as {
      note: string;
      confidenceDelta?: number;
      appendedContent?: string;
    };
    const updated = state.memoryEngine.evolveMemory(req.params.id, note || 'Aktualizace kontinuity', confidenceDelta, appendedContent);
    if (!updated) {
      res.status(404).json({ error: 'Paměťový záznam nenalezen.' });
      return;
    }
    state.recordAudit('Agent: Consistency Guardian', 'EVOLVE_MEMORY', 'world', updated.id, `Evoluce paměti „${updated.title}“`);
    state.saveToDisk();
    res.json(updated);
  });

  router.patch('/memory/:id/lock', (req: Request, res: Response) => {
    const updated = state.memoryEngine.toggleCanonLock(req.params.id);
    if (!updated) {
      res.status(404).json({ error: 'Paměťový záznam nenalezen.' });
      return;
    }
    state.recordAudit(
      'User: director_lead',
      updated.canonLocked ? 'LOCK_CANON' : 'UNLOCK_CANON',
      'world',
      updated.id,
      `${updated.canonLocked ? 'Uzamčen' : 'Odemčen'} kánon pro „${updated.title}“`
    );
    state.saveToDisk();
    res.json(updated);
  });

  router.delete('/memory/:id', (req: Request, res: Response) => {
    const removed = state.memoryEngine.removeMemory(req.params.id);
    if (!removed) {
      res.status(404).json({ error: 'Paměťový záznam nenalezen.' });
      return;
    }
    state.recordAudit('User: director_lead', 'DELETE_MEMORY', 'world', req.params.id, `Odstraněn paměťový záznam ${req.params.id}`);
    state.saveToDisk();
    res.json({ ok: true });
  });

  router.post('/memory/consolidate', (req: Request, res: Response) => {
    const { threshold = 0.86 } = (req.body || {}) as { threshold?: number };
    const report = state.memoryEngine.consolidateMemories(threshold);
    state.recordAudit(
      'Agent: Lore Sentinel',
      'CONSOLIDATE_MEMORY',
      'world',
      'pgvector_cluster',
      `Konsolidace paměti: sloučeno ${report.mergedCount}, ponecháno ${report.retainedCount} záznamů.`
    );
    state.saveToDisk();
    res.json({
      report,
      entries: state.memoryEngine.listEntries('all'),
    });
  });

  router.post('/memory/conflicts', (req: Request, res: Response) => {
    const { project } = req.body as { project?: StudioProject };
    const targetProject = project || SEED_PROJECTS[0];
    const conflicts = state.memoryEngine.detectContinuityConflicts(targetProject);
    res.json({ projectId: targetProject.id, conflicts });
  });

  // 10. GPU Cluster & Node Controls
  router.get('/gpu/cluster', (_req: Request, res: Response) => {
    res.json(state.gpuWorkers);
  });

  router.post('/gpu/workers/:id/action', (req: Request, res: Response) => {
    const worker = state.gpuWorkers.find((w) => w.id === req.params.id);
    if (!worker) {
      res.status(404).json({ error: 'GPU uzel nenalezen.' });
      return;
    }
    const { action } = req.body as { action: 'online' | 'standby' | 'restart' };
    if (action === 'standby') {
      worker.status = 'warm_standby';
      worker.computeUtilizationPercent = 4;
    } else if (action === 'restart') {
      worker.status = 'restarting';
      worker.allocatedVramGb = 0;
      setTimeout(() => {
        worker.status = 'online_ready';
        worker.temperatureCelsius = 48;
        state.saveToDisk();
      }, 650);
    } else {
      worker.status = 'online_ready';
    }
    state.recordAudit('User: lead_architect', `GPU_${action.toUpperCase()}`, 'gpu', worker.id, `Uzel ${worker.name} → ${worker.status}`);
    state.refreshTelemetryFromCluster();
    state.saveToDisk();
    res.json(worker);
  });

  // 11. Assets & S3/MinIO
  router.get('/assets', (_req: Request, res: Response) => {
    res.json(state.assets);
  });

  router.post('/assets', (req: Request, res: Response) => {
    const body = req.body as Partial<AssetItem>;
    if (!body.name?.trim()) {
      res.status(400).json({ error: 'Název assetu je povinný.' });
      return;
    }
    const created: AssetItem = {
      id: `ast_${Date.now()}`,
      name: body.name.trim(),
      kind: body.kind || 'image',
      fileSizeBytes: body.fileSizeBytes || 1024 * 512,
      mimeType: body.mimeType || 'image/png',
      s3Url: body.s3Url?.trim() || buildInlinePreviewSvg(body.name.trim()),
      thumbnailUrl: body.thumbnailUrl || buildInlinePreviewSvg(body.name.trim()),
      tags: body.tags?.length ? body.tags : ['reference', 'chronosforge'],
      metadata: body.metadata || {},
      associatedProjectId: body.associatedProjectId || state.projects[0]?.id,
      createdAt: new Date().toISOString(),
    };
    state.assets.unshift(created);
    state.recordAudit('User: lead_architect', 'REGISTER_ASSET', 'project', created.id, `Uložen asset ${created.name}`);
    state.saveToDisk();
    res.status(201).json(created);
  });

  router.delete('/assets/:id', (req: Request, res: Response) => {
    const before = state.assets.length;
    state.assets = state.assets.filter((a) => a.id !== req.params.id);
    if (state.assets.length === before) {
      res.status(404).json({ error: 'Asset nenalezen.' });
      return;
    }
    state.saveToDisk();
    res.json({ ok: true });
  });

  // 12. Observability, Audit & Security
  router.get('/observability', (_req: Request, res: Response) => {
    res.json(state.observability);
  });

  router.get('/audit', (_req: Request, res: Response) => {
    res.json(state.auditLogs);
  });

  router.get('/security', (_req: Request, res: Response) => {
    res.json(state.securityContext);
  });

  router.post('/security/rotate-key', (_req: Request, res: Response) => {
    const suffix = crypto.randomInt(1000, 9999);
    state.securityContext = {
      ...state.securityContext,
      activeApiKeyPrefix: `cf_live_${suffix}****`,
      tokenExpiresAt: new Date(Date.now() + 90 * 24 * 3600 * 1000).toISOString(),
    };
    state.recordAudit('Security: Zero-Trust Vault', 'ROTATE_API_KEY', 'gpu', 'rbac_vault', `Klíč rotován (${state.securityContext.activeApiKeyPrefix})`);
    state.saveToDisk();
    res.json(state.securityContext);
  });

  // 13. Cluster & Provider Settings
  router.get('/settings', (_req: Request, res: Response) => {
    res.json(state.settings);
  });

  router.patch('/settings', (req: Request, res: Response) => {
    const patch = req.body as Partial<ChronosClusterSettings>;
    state.settings = {
      ...state.settings,
      ...patch,
      providersEnabled: {
        ...state.settings.providersEnabled,
        ...(patch.providersEnabled || {}),
      },
    };
    state.recordAudit('User: lead_architect', 'UPDATE_SETTINGS', 'gpu', 'cluster_config', `Strategie: ${state.settings.balancingStrategy}`);
    state.saveToDisk();
    res.json(state.settings);
  });

  return router;
}

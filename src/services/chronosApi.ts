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
  GenerationTaskType,
  GPUWorkerNode,
  LoreEntry,
  ObservabilitySnapshot,
  ProjectFolder,
  ProjectVersionSnapshot,
  ProductionReasoningTrace,
  PromptScoreBreakdown,
  SecurityUserContext,
  SemanticSearchResult,
  ShotCameraMotion,
  VectorMemoryRecord,
  VideoProviderType,
  WorldLocation,
  WorldModel,
  WorldObject,
  WorldTimelineEvent,
} from '../types/chronos';
import type { StudioProject } from '../types/studio';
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
import {
  auditTraceForAnomalies,
  buildAutonomousPipelineTrace,
} from '../engines/reasoningTrace';
import { SEED_PROJECTS } from '../data/seedProjects';
import { compileChronosPrompt, scoreChronosPrompt } from '../engines/chronosEngine';
import {
  createInitialWorldMemoryEngine,
  type ConsolidationReport,
  type ContinuityConflict,
  type MemoryEntityType,
  type MemorySearchMatch,
  type WorldMemoryEntry,
} from '../engines/worldMemory';

export interface ChronosClusterSettings {
  balancingStrategy: ClusterResourceSchedule['activeBalancingStrategy'];
  autoFailoverToOss: boolean;
  pgVectorIndexMode: 'hnsw_cosine' | 'ivfflat';
  s3Bucket: string;
  redisStreamMaxLen: number;
  providersEnabled: Record<VideoProviderType, boolean>;
}

export interface WorldMemoryOverview {
  entries: WorldMemoryEntry[];
  stats: {
    total: number;
    canonLocked: number;
    vectorDimensions: number;
    byType: Record<string, number>;
  };
}

class ChronosStateStore {
  folders: ProjectFolder[] = [...CHRONOS_SEED_FOLDERS];
  projects: ChronosProject[] = [...CHRONOS_SEED_PROJECTS];
  snapshots: ProjectVersionSnapshot[] = [];
  worlds: WorldModel[] = [...CHRONOS_SEED_WORLDS];
  characters: ChronosCharacter[] = [...CHRONOS_SEED_CHARACTERS];
  stories: ChronosStoryArc[] = [...CHRONOS_SEED_STORIES];
  prompts: ChronosPromptTemplate[] = [...CHRONOS_SEED_PROMPT_TEMPLATES];
  agents: AIAgentInstance[] = [...CHRONOS_SEED_AGENTS];
  gpuWorkers: GPUWorkerNode[] = [...CHRONOS_SEED_GPU_WORKERS];
  vectorMemories: VectorMemoryRecord[] = [...CHRONOS_SEED_VECTOR_MEMORIES];
  assets: AssetItem[] = [...CHRONOS_SEED_ASSETS];
  auditLogs: AuditLogEntry[] = [...CHRONOS_SEED_AUDIT_LOGS];
  jobs: GenerationJob[] = [];
  reasoningTraces: ProductionReasoningTrace[] = [...CHRONOS_SEED_REASONING_TRACES];
  observability: ObservabilitySnapshot = { ...CHRONOS_SEED_OBSERVABILITY };
  securityContext: SecurityUserContext = {
    userId: 'usr_director_lead',
    username: 'lead_architect',
    role: 'super_admin',
    permissions: ['world:write', 'character:lock', 'gpu:schedule', 'video:render', 'audit:read'],
    mfaEnabled: true,
    activeApiKeyPrefix: 'cf_live_9481****',
    tokenExpiresAt: '2026-12-31T23:59:59.000Z',
  };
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
}

const localStore = new ChronosStateStore();

function localMemoryStats(): WorldMemoryOverview['stats'] {
  const all = localStore.memoryEngine.listEntries('all');
  const byType: Record<string, number> = {};
  for (const e of all) {
    byType[e.entityType] = (byType[e.entityType] || 0) + 1;
  }
  return {
    total: all.length,
    canonLocked: all.filter((e) => e.canonLocked).length,
    vectorDimensions: 1536,
    byType,
  };
}

export const chronosApi = {
  // 1. Overview
  async getOverview() {
    try {
      const res = await fetch('/api/chronos/overview');
      if (res.ok) return await res.json();
    } catch {}
    return {
      activeProjectsCount: localStore.projects.length,
      worldsCount: localStore.worlds.length,
      charactersCount: localStore.characters.length,
      memoryEntriesCount: localStore.memoryEngine.listEntries('all').length,
      gpuNodesOnline: localStore.gpuWorkers.filter((w) => w.status !== 'offline').length,
      totalVramAvailableGb: localStore.gpuWorkers.reduce((acc, w) => acc + w.totalVramGb, 0),
      totalVramUsedGb: localStore.gpuWorkers.reduce((acc, w) => acc + w.allocatedVramGb, 0),
      activeJobsCount: localStore.jobs.filter((j) => j.status === 'processing' || j.status === 'queued').length,
      recentAuditLogs: localStore.auditLogs.slice(0, 5),
    };
  },

  // 2. Projects, Folders, Forking & Snapshots
  async getFolders(): Promise<ProjectFolder[]> {
    try {
      const res = await fetch('/api/chronos/folders');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.folders;
  },

  async getProjects(): Promise<ChronosProject[]> {
    try {
      const res = await fetch('/api/chronos/projects');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.projects;
  },

  async createProject(project: Partial<ChronosProject>): Promise<ChronosProject> {
    try {
      const res = await fetch('/api/chronos/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(project),
      });
      if (res.ok) {
        const created = (await res.json()) as ChronosProject;
        localStore.projects.unshift(created);
        return created;
      }
    } catch {}

    const fullProject: ChronosProject = {
      id: `cproj_${Date.now()}`,
      name: project.name || 'Nový Chronos Projekt',
      slug: (project.name || 'novy-projekt').toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      description: project.description || '',
      folderId: project.folderId || localStore.folders[0]?.id,
      tags: project.tags || ['ChronosForge', 'WAN 2.2'],
      worldId: project.worldId || localStore.worlds[0]?.id,
      activeVersion: 'v1.0.0',
      versionsCount: 1,
      isTemplate: false,
      visibility: 'team',
      createdById: 'usr_current',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metrics: {
        totalScenes: 1,
        totalShots: 4,
        generatedSeconds: 0,
        vramHoursUsed: 0,
        yppComplianceScore: 100,
      },
      ...project,
    };
    localStore.projects.unshift(fullProject);
    return fullProject;
  },

  async forkProject(projectId: string): Promise<ChronosProject> {
    try {
      const res = await fetch(`/api/chronos/projects/${encodeURIComponent(projectId)}/fork`, {
        method: 'POST',
      });
      if (res.ok) {
        const forked = (await res.json()) as ChronosProject;
        localStore.projects.unshift(forked);
        return forked;
      }
    } catch {}
    const src = localStore.projects.find((p) => p.id === projectId) ?? localStore.projects[0];
    const forked: ChronosProject = {
      ...src,
      id: `cproj_${Date.now()}`,
      name: `${src.name} (Fork)`,
      activeVersion: 'v1.0.0-fork',
      versionsCount: 1,
      isTemplate: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    localStore.projects.unshift(forked);
    return forked;
  },

  async getProjectSnapshots(projectId: string): Promise<ProjectVersionSnapshot[]> {
    try {
      const res = await fetch(`/api/chronos/projects/${encodeURIComponent(projectId)}/snapshots`);
      if (res.ok) return (await res.json()) as ProjectVersionSnapshot[];
    } catch {}
    return localStore.snapshots.filter((s) => s.projectId === projectId);
  },

  async createProjectSnapshot(
    projectId: string,
    changeNote?: string
  ): Promise<{ snapshot: ProjectVersionSnapshot; project: ChronosProject }> {
    try {
      const res = await fetch(`/api/chronos/projects/${encodeURIComponent(projectId)}/snapshots`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ changeNote }),
      });
      if (res.ok) {
        return (await res.json()) as { snapshot: ProjectVersionSnapshot; project: ChronosProject };
      }
    } catch {}
    const proj = localStore.projects.find((p) => p.id === projectId) ?? localStore.projects[0];
    const nextVer = `v1.${proj.versionsCount + 1}.0`;
    proj.versionsCount += 1;
    proj.activeVersion = nextVer;
    const snap: ProjectVersionSnapshot = {
      id: `snap_${Date.now()}`,
      projectId: proj.id,
      versionTag: nextVer,
      changeNote: changeNote || 'Ruční snapshot',
      author: 'lead_architect',
      createdAt: new Date().toISOString(),
      stateHash: `sha256:${Date.now().toString(16)}`,
      snapshotData: {},
    };
    localStore.snapshots.unshift(snap);
    return { snapshot: snap, project: proj };
  },

  // 3. Worlds & Sub-entities
  async getWorlds(): Promise<WorldModel[]> {
    try {
      const res = await fetch('/api/chronos/worlds');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.worlds;
  },

  async saveWorld(world: Partial<WorldModel> & { name: string }): Promise<WorldModel> {
    try {
      const res = await fetch('/api/chronos/worlds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(world),
      });
      if (res.ok) {
        const saved = (await res.json()) as WorldModel;
        const idx = localStore.worlds.findIndex((w) => w.id === saved.id);
        if (idx >= 0) localStore.worlds[idx] = saved;
        else localStore.worlds.unshift(saved);
        return saved;
      }
    } catch {}

    const saved: WorldModel = {
      id: world.id || `world_${Date.now()}`,
      name: world.name,
      genre: world.genre || 'cyberpunk',
      description: world.description || '',
      atmosphereTone: world.atmosphereTone || '35mm anamorphic volumetric mist',
      physicsRules: world.physicsRules || 'Standard Newtonian physics',
      aestheticSignature: world.aestheticSignature || 'Arri Alexa 65',
      locations: world.locations || [],
      loreArchive: world.loreArchive || [],
      objects: world.objects || [],
      relationships: world.relationships || [],
      timeline: world.timeline || [],
      updatedAt: new Date().toISOString(),
    };
    const idx = localStore.worlds.findIndex((w) => w.id === saved.id);
    if (idx >= 0) localStore.worlds[idx] = saved;
    else localStore.worlds.unshift(saved);
    return saved;
  },

  async addWorldLocation(worldId: string, loc: Partial<WorldLocation>): Promise<WorldModel> {
    const res = await fetch(`/api/chronos/worlds/${encodeURIComponent(worldId)}/locations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(loc),
    });
    if (!res.ok) throw new Error('Nepodařilo se přidat lokaci.');
    return (await res.json()) as WorldModel;
  },

  async addWorldLore(worldId: string, lore: Partial<LoreEntry>): Promise<WorldModel> {
    const res = await fetch(`/api/chronos/worlds/${encodeURIComponent(worldId)}/lore`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lore),
    });
    if (!res.ok) throw new Error('Nepodařilo se přidat kánon.');
    return (await res.json()) as WorldModel;
  },

  async addWorldObject(worldId: string, obj: Partial<WorldObject>): Promise<WorldModel> {
    const res = await fetch(`/api/chronos/worlds/${encodeURIComponent(worldId)}/objects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(obj),
    });
    if (!res.ok) throw new Error('Nepodařilo se přidat rekvizitu.');
    return (await res.json()) as WorldModel;
  },

  async addWorldTimelineEvent(worldId: string, evt: Partial<WorldTimelineEvent>): Promise<WorldModel> {
    const res = await fetch(`/api/chronos/worlds/${encodeURIComponent(worldId)}/timeline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(evt),
    });
    if (!res.ok) throw new Error('Nepodařilo se přidat událost na osu.');
    return (await res.json()) as WorldModel;
  },

  // 4. Characters
  async getCharacters(): Promise<ChronosCharacter[]> {
    try {
      const res = await fetch('/api/chronos/characters');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.characters;
  },

  async saveCharacter(character: Partial<ChronosCharacter> & { name: string }): Promise<ChronosCharacter> {
    try {
      const res = await fetch('/api/chronos/characters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(character),
      });
      if (res.ok) {
        const saved = (await res.json()) as ChronosCharacter;
        const idx = localStore.characters.findIndex((c) => c.id === saved.id);
        if (idx >= 0) localStore.characters[idx] = saved;
        else localStore.characters.unshift(saved);
        return saved;
      }
    } catch {}
    throw new Error('Nepodařilo se uložit postavu.');
  },

  async addCharacterMemory(characterId: string, entry: Partial<CharacterMemoryEntry>): Promise<ChronosCharacter> {
    const res = await fetch(`/api/chronos/characters/${encodeURIComponent(characterId)}/memory`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error('Nepodařilo se uložit paměť postavy.');
    return (await res.json()) as ChronosCharacter;
  },

  // 5. Stories & Shots
  async getStories(): Promise<ChronosStoryArc[]> {
    try {
      const res = await fetch('/api/chronos/stories');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.stories;
  },

  async expandStory(
    storyId: string,
    payload: {
      title?: string;
      dialogueScript?: string;
      visualPrompt?: string;
      provider?: VideoProviderType;
      cameraType?: ShotCameraMotion['type'];
    }
  ): Promise<ChronosStoryArc> {
    try {
      const res = await fetch(`/api/chronos/stories/${encodeURIComponent(storyId)}/expand`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        const updated = (await res.json()) as ChronosStoryArc;
        localStore.stories = localStore.stories.map((s) => (s.id === updated.id ? updated : s));
        return updated;
      }
    } catch {}
    return localStore.stories[0];
  },

  async updateStoryShot(storyId: string, shotId: string, patch: Partial<ChronosShot>): Promise<ChronosStoryArc> {
    const res = await fetch(
      `/api/chronos/stories/${encodeURIComponent(storyId)}/shots/${encodeURIComponent(shotId)}`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }
    );
    if (!res.ok) throw new Error('Úprava záběru selhala.');
    return (await res.json()) as ChronosStoryArc;
  },

  async deleteStoryShot(storyId: string, shotId: string): Promise<ChronosStoryArc> {
    const res = await fetch(
      `/api/chronos/stories/${encodeURIComponent(storyId)}/shots/${encodeURIComponent(shotId)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) throw new Error('Smazání záběru selhalo.');
    return (await res.json()) as ChronosStoryArc;
  },

  async renderAllStoryShots(
    storyId: string,
    opts?: { projectId?: string; worldId?: string; aspectRatio?: '9:16' | '16:9' | '1:1' | '21:9' }
  ): Promise<{ dispatchedCount: number; jobs: GenerationJob[] }> {
    const res = await fetch(`/api/chronos/stories/${encodeURIComponent(storyId)}/render-all`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts || {}),
    });
    if (!res.ok) throw new Error('Hromadný render příběhu selhal.');
    return (await res.json()) as { dispatchedCount: number; jobs: GenerationJob[] };
  },

  // 6. Prompts, Compiler & Optimizer
  async getPromptTemplates(): Promise<ChronosPromptTemplate[]> {
    try {
      const res = await fetch('/api/chronos/prompts');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.prompts;
  },

  async compilePrompt(params: {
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
  }) {
    try {
      const res = await fetch('/api/chronos/prompts/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (res.ok) return await res.json();
    } catch {}
    const compiled = compileChronosPrompt({
      basePrompt: params.prompt,
      negativePrompt: params.negativePrompt,
      provider: params.provider || 'wan2.2',
      world: localStore.worlds[0],
      characters: localStore.characters.slice(0, 1),
      cameraMotion: params.cameraMotion,
      aspectRatio: params.aspectRatio,
      seed: params.seed,
    });
    const score = scoreChronosPrompt({
      prompt: compiled.compiledPrompt,
      negativePrompt: compiled.compiledNegativePrompt,
    });
    return { ...compiled, score };
  },

  async optimizePrompt(
    inputPrompt: string,
    targetEngine: VideoProviderType,
    worldId?: string,
    characterIds?: string[]
  ): Promise<{
    optimizedPrompt: string;
    negativePrompt: string;
    score: PromptScoreBreakdown;
    explanation: string;
  }> {
    try {
      const res = await fetch('/api/chronos/prompts/optimize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: inputPrompt, engine: targetEngine, worldId, characterIds }),
      });
      if (res.ok) return await res.json();
    } catch {}

    const optimized = `${inputPrompt}, master shot, 35mm anamorphic Arri Alexa 65 cinematic lighting, 8k resolution, volumetric atmospheric mist, micro-surface tactile textures`;
    const negative = 'blurry, plastic skin, 3d CGI cartoon, extra limbs, jittery motion, text watermark';
    const score = scoreChronosPrompt({ prompt: optimized, negativePrompt: negative });
    return {
      optimizedPrompt: optimized,
      negativePrompt: negative,
      score,
      explanation: 'Přidány optické anamorfní parametry a záporné tokeny proti artefaktům.',
    };
  },

  // 7. Video Generation & Job Queue
  async dispatchGeneration(params: {
    projectId: string;
    shotId?: string;
    worldId?: string;
    locationId?: string;
    characterIds?: string[];
    prompt: string;
    negativePrompt?: string;
    provider: VideoProviderType;
    taskType: GenerationTaskType;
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
    priority?: 'low' | 'normal' | 'high' | 'realtime_critical';
  }): Promise<GenerationJob> {
    try {
      const res = await fetch('/api/chronos/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (res.ok) {
        return (await res.json()) as GenerationJob;
      }
    } catch {}

    const job: GenerationJob = {
      id: `job_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      projectId: params.projectId,
      shotId: params.shotId,
      taskType: params.taskType,
      provider: params.provider,
      prompt: params.prompt,
      negativePrompt: params.negativePrompt || 'blurry, bad anatomy, text watermark',
      referenceImageUrl: params.referenceImageUrl,
      aspectRatio: params.aspectRatio ?? '9:16',
      fps: params.fps ?? 24,
      durationSeconds: params.durationSeconds ?? 2.4,
      seed: params.seed ?? 9481726,
      priority: params.priority || 'high',
      assignedGpuWorkerId: localStore.gpuWorkers[0]?.id,
      status: 'processing',
      progressPercent: 15,
      elapsedMs: 250,
      estimatedRemainingMs: 2500,
      vramPeakGb: params.provider === 'wan2.2' ? 18.4 : 14.2,
      createdAt: new Date().toISOString(),
      startedAt: new Date().toISOString(),
    };
    localStore.jobs.unshift(job);
    return job;
  },

  async getJobs(): Promise<GenerationJob[]> {
    try {
      const res = await fetch('/api/chronos/jobs');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.jobs;
  },

  async cancelJob(jobId: string): Promise<GenerationJob | null> {
    try {
      const res = await fetch(`/api/chronos/jobs/${encodeURIComponent(jobId)}/cancel`, {
        method: 'POST',
      });
      if (res.ok) return (await res.json()) as GenerationJob;
    } catch {}
    return null;
  },

  async retryJob(jobId: string): Promise<GenerationJob | null> {
    try {
      const res = await fetch(`/api/chronos/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: 'POST',
      });
      if (res.ok) return (await res.json()) as GenerationJob;
    } catch {}
    return null;
  },

  async clearFinishedJobs(): Promise<GenerationJob[]> {
    try {
      const res = await fetch('/api/chronos/jobs/finished', { method: 'DELETE' });
      if (res.ok) {
        const data = (await res.json()) as { jobs: GenerationJob[] };
        return data.jobs;
      }
    } catch {}
    return localStore.jobs.filter((j) => j.status === 'processing' || j.status === 'queued');
  },

  // 8. Multi-Agent Framework
  async getAgents(): Promise<AIAgentInstance[]> {
    try {
      const res = await fetch('/api/chronos/agents');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.agents;
  },

  async executeAgentTask(agentId: string, taskPrompt: string): Promise<AIAgentInstance> {
    try {
      const res = await fetch('/api/chronos/agents/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId, taskPrompt }),
      });
      if (res.ok) return (await res.json()) as AIAgentInstance;
    } catch {}

    const agent = localStore.agents.find((a) => a.id === agentId);
    if (!agent) throw new Error('Agent nenalezen.');
    return agent;
  },

  async smartSuggestNextAgentStep(projectId?: string): Promise<{
    recommendedAgent: string;
    role: string;
    taskPrompt: string;
    rationale: string;
    expectedConfidence: number;
  }> {
    try {
      const res = await fetch('/api/chronos/agents/smart-suggest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      if (res.ok) return await res.json();
    } catch {}

    return {
      recommendedAgent: 'Agent: Storyboard Architect',
      role: 'writer',
      taskPrompt: 'Optimalizuj dynamiku záběru a ověř konzistenci rekvizit v klíčových lokacích.',
      rationale: 'Lokální fallback analýza doporučuje ověření storyboardu a kamerových pohybů.',
      expectedConfidence: 0.95,
    };
  },

  async runAutonomousPipeline(
    directive: string,
    dispatchRender = false
  ): Promise<{
    agents: AIAgentInstance[];
    traceSteps: Array<{ agentName: string; role: string; summary: string }>;
    dispatchedJob: GenerationJob | null;
    reasoningTrace?: ProductionReasoningTrace;
    traces?: ProductionReasoningTrace[];
  }> {
    try {
      const res = await fetch('/api/chronos/agents/pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ directive, dispatchRender }),
      });
      if (res.ok) return await res.json();
    } catch {}

    // Resilient local fallback
    let dispatchedJob: GenerationJob | null = null;
    if (dispatchRender) {
      dispatchedJob = {
        id: `job_${Date.now()}_local`,
        projectId: localStore.projects[0]?.id || 'cproj_singularity',
        worldId: localStore.worlds[0]?.id,
        characterIds: localStore.characters.slice(0, 1).map((c) => c.id),
        taskType: 'generate',
        provider: 'wan2.2',
        prompt: directive,
        status: 'completed',
        progressPercent: 100,
        createdAt: new Date().toISOString(),
      };
      localStore.jobs.unshift(dispatchedJob);
    }

    const fallbackTrace = buildAutonomousPipelineTrace({
      directive,
      world: localStore.worlds[0],
      character: localStore.characters[0],
      dispatchedJob,
    });
    localStore.reasoningTraces.unshift(fallbackTrace);

    const traceSteps = fallbackTrace.steps.map((s) => ({
      agentName: s.agentName,
      role: s.role,
      summary: s.decision,
    }));

    return {
      agents: localStore.agents,
      traceSteps,
      dispatchedJob,
      reasoningTrace: fallbackTrace,
      traces: localStore.reasoningTraces,
    };
  },

  async getReasoningTraces(): Promise<ProductionReasoningTrace[]> {
    try {
      const res = await fetch('/api/chronos/agents/traces');
      if (res.ok) return (await res.json()) as ProductionReasoningTrace[];
    } catch {}
    return localStore.reasoningTraces;
  },

  async getReasoningTrace(traceId: string): Promise<ProductionReasoningTrace> {
    try {
      const res = await fetch(`/api/chronos/agents/traces/${encodeURIComponent(traceId)}`);
      if (res.ok) return (await res.json()) as ProductionReasoningTrace;
    } catch {}
    const found = localStore.reasoningTraces.find((t) => t.id === traceId);
    if (!found) throw new Error('Trasovací stopa nenalezena.');
    return found;
  },

  async auditReasoningTrace(traceId: string): Promise<{ passed: boolean; warnings: string[]; healthScore: number }> {
    try {
      const res = await fetch(`/api/chronos/agents/traces/${encodeURIComponent(traceId)}/audit`, {
        method: 'POST',
      });
      if (res.ok) return await res.json();
    } catch {}
    const found = localStore.reasoningTraces.find((t) => t.id === traceId);
    if (!found) throw new Error('Trasovací stopa nenalezena.');
    return auditTraceForAnomalies(found);
  },

  async deleteReasoningTrace(traceId: string): Promise<void> {
    try {
      await fetch(`/api/chronos/agents/traces/${encodeURIComponent(traceId)}`, {
        method: 'DELETE',
      });
    } catch {}
    localStore.reasoningTraces = localStore.reasoningTraces.filter((t) => t.id !== traceId);
  },

  // 9. World Memory & Semantic Vector Store
  async listWorldMemories(entityType: MemoryEntityType | 'all' = 'all'): Promise<WorldMemoryOverview> {
    try {
      const res = await fetch(`/api/chronos/memory?entityType=${encodeURIComponent(entityType)}`);
      if (res.ok) return (await res.json()) as WorldMemoryOverview;
    } catch {}
    return {
      entries: localStore.memoryEngine.listEntries(entityType),
      stats: localMemoryStats(),
    };
  },

  async searchWorldMemory(
    query: string,
    options?: { limit?: number; entityType?: MemoryEntityType | 'all' }
  ): Promise<MemorySearchMatch[]> {
    try {
      const res = await fetch('/api/chronos/memory/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          limit: options?.limit ?? 12,
          entityType: options?.entityType ?? 'all',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { matches?: MemorySearchMatch[] };
        if (Array.isArray(data.matches)) return data.matches;
      }
    } catch {}
    return localStore.memoryEngine.semanticSearch(query, options);
  },

  async upsertWorldMemory(input: {
    id?: string;
    entityType: MemoryEntityType;
    entityId?: string;
    title: string;
    content: string;
    canonLocked?: boolean;
    tags?: string[];
  }): Promise<WorldMemoryEntry> {
    try {
      const res = await fetch('/api/chronos/memory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (res.ok) return (await res.json()) as WorldMemoryEntry;
    } catch {}
    return localStore.memoryEngine.upsertMemory({
      ...input,
      entityId: input.entityId || `custom_${Date.now()}`,
    });
  },

  async evolveWorldMemory(id: string, note: string, appendedContent?: string): Promise<WorldMemoryEntry | null> {
    try {
      const res = await fetch(`/api/chronos/memory/${encodeURIComponent(id)}/evolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ note, appendedContent }),
      });
      if (res.ok) return (await res.json()) as WorldMemoryEntry;
    } catch {}
    return localStore.memoryEngine.evolveMemory(id, note, 0.04, appendedContent) ?? null;
  },

  async toggleWorldMemoryLock(id: string): Promise<WorldMemoryEntry | null> {
    try {
      const res = await fetch(`/api/chronos/memory/${encodeURIComponent(id)}/lock`, {
        method: 'PATCH',
      });
      if (res.ok) return (await res.json()) as WorldMemoryEntry;
    } catch {}
    return localStore.memoryEngine.toggleCanonLock(id) ?? null;
  },

  async deleteWorldMemory(id: string): Promise<boolean> {
    try {
      const res = await fetch(`/api/chronos/memory/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      if (res.ok) return true;
    } catch {}
    return localStore.memoryEngine.removeMemory(id);
  },

  async consolidateWorldMemories(threshold = 0.86): Promise<{
    report: ConsolidationReport;
    entries: WorldMemoryEntry[];
  }> {
    try {
      const res = await fetch('/api/chronos/memory/consolidate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ threshold }),
      });
      if (res.ok) return (await res.json()) as { report: ConsolidationReport; entries: WorldMemoryEntry[] };
    } catch {}
    const report = localStore.memoryEngine.consolidateMemories(threshold);
    return { report, entries: localStore.memoryEngine.listEntries('all') };
  },

  async detectProjectConflicts(project: StudioProject): Promise<ContinuityConflict[]> {
    try {
      const res = await fetch('/api/chronos/memory/conflicts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ project }),
      });
      if (res.ok) {
        const data = (await res.json()) as { conflicts?: ContinuityConflict[] };
        if (Array.isArray(data.conflicts)) return data.conflicts;
      }
    } catch {}
    return localStore.memoryEngine.detectContinuityConflicts(project);
  },

  async searchMemory(query: string, limit = 5): Promise<SemanticSearchResult[]> {
    const matches = await this.searchWorldMemory(query, { limit });
    return matches.map((m) => ({
      record: {
        id: m.entry.id,
        dimension: m.entry.vectorDimensions,
        entityType:
          m.entry.entityType === 'character'
            ? 'character'
            : m.entry.entityType === 'temporal_arc'
              ? 'temporal_arc'
              : m.entry.entityType === 'scene'
                ? 'scene'
                : 'world',
        entityId: m.entry.entityId,
        embeddingSnippet: `${m.entry.title}: ${m.entry.content}`,
        vectorPreview: m.entry.vector.slice(0, 5),
        metadata: { tags: m.entry.tags },
        lastConsolidatedAt: m.entry.updatedAt,
        decayRate: m.entry.decayRate,
      },
      cosineSimilarity: m.cosineSimilarity,
      matchedContent: `${m.entry.title} — ${m.entry.content}`,
      suggestedAction: m.suggestedAction,
    }));
  },

  // 10. GPU Cluster Telemetry & Controls
  async getGpuCluster(): Promise<GPUWorkerNode[]> {
    try {
      const res = await fetch('/api/chronos/gpu/cluster');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.gpuWorkers;
  },

  async controlGpuWorker(workerId: string, action: 'online' | 'standby' | 'restart'): Promise<GPUWorkerNode> {
    const res = await fetch(`/api/chronos/gpu/workers/${encodeURIComponent(workerId)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) throw new Error('Akce na GPU uzlu selhala.');
    return (await res.json()) as GPUWorkerNode;
  },

  // 11. Assets & S3
  async getAssets(): Promise<AssetItem[]> {
    try {
      const res = await fetch('/api/chronos/assets');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.assets;
  },

  async registerAsset(asset: Partial<AssetItem> & { name: string }): Promise<AssetItem> {
    const res = await fetch('/api/chronos/assets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(asset),
    });
    if (!res.ok) throw new Error('Registrace assetu selhala.');
    return (await res.json()) as AssetItem;
  },

  async deleteAsset(assetId: string): Promise<void> {
    await fetch(`/api/chronos/assets/${encodeURIComponent(assetId)}`, { method: 'DELETE' });
  },

  // 12. Observability, Audit & Security
  async getObservability(): Promise<ObservabilitySnapshot> {
    try {
      const res = await fetch('/api/chronos/observability');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.observability;
  },

  async getAuditLogs(): Promise<AuditLogEntry[]> {
    try {
      const res = await fetch('/api/chronos/audit');
      if (res.ok) return await res.json();
    } catch {}
    return localStore.auditLogs;
  },

  async getSecurityContext(): Promise<SecurityUserContext> {
    try {
      const res = await fetch('/api/chronos/security');
      if (res.ok) return (await res.json()) as SecurityUserContext;
    } catch {}
    return localStore.securityContext;
  },

  async rotateApiKey(): Promise<SecurityUserContext> {
    const res = await fetch('/api/chronos/security/rotate-key', { method: 'POST' });
    if (!res.ok) throw new Error('Rotace klíče selhala.');
    return (await res.json()) as SecurityUserContext;
  },

  // 13. Settings
  async getSettings(): Promise<ChronosClusterSettings> {
    try {
      const res = await fetch('/api/chronos/settings');
      if (res.ok) return (await res.json()) as ChronosClusterSettings;
    } catch {}
    return localStore.settings;
  },

  async updateSettings(patch: Partial<ChronosClusterSettings>): Promise<ChronosClusterSettings> {
    try {
      const res = await fetch('/api/chronos/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        localStore.settings = (await res.json()) as ChronosClusterSettings;
        return localStore.settings;
      }
    } catch {}
    localStore.settings = { ...localStore.settings, ...patch };
    return localStore.settings;
  },
};

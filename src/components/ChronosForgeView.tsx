import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bookmark,
  Bot,
  Brain,
  Cpu,
  Download,
  ExternalLink,
  Film,
  FolderGit2,
  GitBranch,
  Globe,
  HardDrive,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Server,
  Settings,
  ShieldAlert,
  Sparkles,
  Terminal,
  Trash2,
  UserCheck,
  Video,
  Wand2,
  XCircle,
  Zap,
} from 'lucide-react';
import type {
  AIAgentInstance,
  AssetItem,
  AuditLogEntry,
  ChronosCharacter,
  ChronosProject,
  ChronosPromptTemplate,
  ChronosShot,
  ChronosStoryArc,
  ChronosSubView,
  ClusterResourceSchedule,
  GenerationJob,
  GenerationTaskType,
  GPUWorkerNode,
  ObservabilitySnapshot,
  ProjectFolder,
  ProjectVersionSnapshot,
  ProductionReasoningTrace,
  PromptScoreBreakdown,
  SecurityUserContext,
  ShotCameraMotion,
  VideoProviderType,
  WorldModel,
} from '../types/chronos';
import { CHRONOS_SEED_REASONING_TRACES } from '../data/chronosSeed';
import type { StudioProject } from '../types/studio';
import { chronosApi, type ChronosClusterSettings } from '../services/chronosApi';
import { auditCharacterAndWorldConsistency, syncChronosToStudioProject } from '../engines/chronosEngine';
import {
  ChronosGeneratorStudio,
  type ChronosGeneratorDispatchPayload,
  type CompiledPreviewState,
} from './ChronosGeneratorStudio';
import { ChronosReasoningTraceInspector } from './ChronosReasoningTraceInspector';
import {
  ChronosAgentsPanel,
  ChronosAssetsPanel,
  ChronosCharactersPanel,
  ChronosGpuClusterPanel,
  ChronosPromptStudioPanel,
  ChronosScenesPanel,
  ChronosSecurityPanel,
  ChronosWorldsPanel,
} from './ChronosWorkbenchPanels';
import { MemoryExplorer } from './MemoryExplorer';

interface ChronosForgeViewProps {
  activeProject?: StudioProject;
  onUpdateProject?: (updated: StudioProject) => Promise<void> | void;
  onOpenStoryboard?: () => void;
}

export function ChronosForgeView({
  activeProject,
  onUpdateProject,
  onOpenStoryboard,
}: ChronosForgeViewProps) {
  const [activeSubView, setActiveSubView] = useState<ChronosSubView>('overview');
  const [generatorFocusKey, setGeneratorFocusKey] = useState(0);

  // Core state
  const [folders, setFolders] = useState<ProjectFolder[]>([]);
  const [projects, setProjects] = useState<ChronosProject[]>([]);
  const [snapshotsByProject, setSnapshotsByProject] = useState<Record<string, ProjectVersionSnapshot[]>>({});
  const [worlds, setWorlds] = useState<WorldModel[]>([]);
  const [characters, setCharacters] = useState<ChronosCharacter[]>([]);
  const [stories, setStories] = useState<ChronosStoryArc[]>([]);
  const [prompts, setPrompts] = useState<ChronosPromptTemplate[]>([]);
  const [agents, setAgents] = useState<AIAgentInstance[]>([]);
  const [gpuNodes, setGpuNodes] = useState<GPUWorkerNode[]>([]);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [observability, setObservability] = useState<ObservabilitySnapshot | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [traces, setTraces] = useState<ProductionReasoningTrace[]>(CHRONOS_SEED_REASONING_TRACES);
  const [selectedTraceId, setSelectedTraceId] = useState<string>(CHRONOS_SEED_REASONING_TRACES[0]?.id || '');
  const [securityContext, setSecurityContext] = useState<SecurityUserContext | null>(null);
  const [clusterSettings, setClusterSettings] = useState<ChronosClusterSettings | null>(null);

  // Create Project form state
  const [showNewProjectForm, setShowNewProjectForm] = useState(false);
  const [newProjName, setNewProjName] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');
  const [newProjFolderId, setNewProjFolderId] = useState('');
  const [selectedFolderFilter, setSelectedFolderFilter] = useState<string>('all');

  // Story expansion form state
  const [expandShotTitle, setExpandShotTitle] = useState('');
  const [expandDialogue, setExpandDialogue] = useState('');
  const [isExpandingStory, setIsExpandingStory] = useState(false);

  // Generation studio shared state
  const [selectedProvider, setSelectedProvider] = useState<VideoProviderType>('wan2.2');
  const [genPrompt, setGenPrompt] = useState(
    'Layered paper-cut shot of Makak Prime in Neo-Prague, rainy sodium lighting, 35mm f/2.0'
  );
  const [genNegativePrompt, setGenNegativePrompt] = useState(
    'blurry, plastic skin, CGI, jitter, text watermark'
  );
  const [genTaskType, setGenTaskType] = useState<GenerationTaskType>('generate');
  const [selectedWorldId, setSelectedWorldId] = useState<string>('world_aethelgard');
  const [selectedLocationId, setSelectedLocationId] = useState<string>('loc_charles_bridge_deck7');
  const [selectedCharacterIds, setSelectedCharacterIds] = useState<string[]>(['char_makak_prime']);
  const [referenceImageUrl, setReferenceImageUrl] = useState<string>('');
  const [isDispatching, setIsDispatching] = useState(false);

  const [activeArtifactVideo, setActiveArtifactVideo] = useState<string | null>(null);
  const [activeArtifactDraftVideo, setActiveArtifactDraftVideo] = useState<string | null>(null);
  const [activeArtifactThumb, setActiveArtifactThumb] = useState<string | null>(null);
  const [activeArtifactMeta, setActiveArtifactMeta] = useState<GenerationJob['artifact'] | null>(null);
  const [queueFilter, setQueueFilter] = useState<'all' | 'processing' | 'completed' | 'cancelled'>('all');

  // Prompt optimizer inputs
  const [optInputPrompt, setOptInputPrompt] = useState(
    'Makak Prime v pražském metru kontroluje kód na holoscreenu'
  );
  const [optResult, setOptResult] = useState<{
    optimizedPrompt: string;
    negativePrompt: string;
    score: PromptScoreBreakdown;
    explanation: string;
  } | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(false);

  // Agent execution
  const [selectedAgentId, setSelectedAgentId] = useState<string>('agent_director');
  const [agentTaskPrompt, setAgentTaskPrompt] = useState(
    'Auditovat první 2 sekundy úvodního záběru na shodu s pravidly YPP 2025–2027 a hook retence.'
  );
  const [isExecutingAgent, setIsExecutingAgent] = useState(false);

  // Notification banner
  const [noticeMessage, setNoticeMessage] = useState<string | null>(null);
  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    void loadData();
    const interval = setInterval(() => {
      void refreshRealtimeTelemetry();
    }, 8000);
    return () => {
      mountedRef.current = false;
      clearInterval(interval);
      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
      }
    };
  }, []);

  // Poll rapidly whenever any inference job is active
  const hasActiveJobs = jobs.some(
    (j) => j.status === 'processing' || j.status === 'queued' || j.status === 'dispatching'
  );
  useEffect(() => {
    if (!hasActiveJobs) return;
    const timer = setInterval(() => {
      void refreshRealtimeTelemetry(true);
    }, 1100);
    return () => clearInterval(timer);
  }, [hasActiveJobs]);

  async function loadData() {
    try {
      const [
        flds,
        projs,
        wlds,
        chars,
        strys,
        prmpts,
        agnts,
        gpus,
        jbs,
        asts,
        obs,
        audits,
        sec,
        stngs,
        trcs,
      ] = await Promise.all([
        chronosApi.getFolders(),
        chronosApi.getProjects(),
        chronosApi.getWorlds(),
        chronosApi.getCharacters(),
        chronosApi.getStories(),
        chronosApi.getPromptTemplates(),
        chronosApi.getAgents(),
        chronosApi.getGpuCluster(),
        chronosApi.getJobs(),
        chronosApi.getAssets(),
        chronosApi.getObservability(),
        chronosApi.getAuditLogs(),
        chronosApi.getSecurityContext(),
        chronosApi.getSettings(),
        chronosApi.getReasoningTraces(),
      ]);
      if (!mountedRef.current) return;
      setFolders(flds);
      setNewProjFolderId(flds[0]?.id || '');
      setProjects(projs);
      setWorlds(wlds);
      if (wlds[0]) {
        setSelectedWorldId(wlds[0].id);
        setSelectedLocationId(wlds[0].locations[0]?.id || '');
      }
      setCharacters(chars);
      if (chars[0]) {
        setSelectedCharacterIds([chars[0].id]);
      }
      setStories(strys);
      setPrompts(prmpts);
      setAgents(agnts);
      setGpuNodes(gpus);
      setJobs(jbs);
      setAssets(asts);
      setObservability(obs);
      setAuditLogs(audits);
      setSecurityContext(sec);
      setClusterSettings(stngs);
      if (Array.isArray(trcs) && trcs.length > 0) {
        setTraces(trcs);
        setSelectedTraceId(trcs[0].id);
      }

      const lastDone = jbs.find((j) => j.status === 'completed' && j.artifact?.videoUrl);
      if (lastDone?.artifact) {
        setActiveArtifactVideo(lastDone.artifact.videoUrl);
        setActiveArtifactDraftVideo(lastDone.artifact.draftVideoUrl || null);
        setActiveArtifactThumb(lastDone.artifact.thumbnailUrl || null);
        setActiveArtifactMeta(lastDone.artifact);
      }
    } catch (e) {
      console.error('Failed to load Chronos data:', e);
    }
  }

  async function refreshRealtimeTelemetry(alsoAssetsAndStories = false) {
    try {
      const [gpus, jbs, obs] = await Promise.all([
        chronosApi.getGpuCluster(),
        chronosApi.getJobs(),
        chronosApi.getObservability(),
      ]);
      if (!mountedRef.current) return;
      setGpuNodes(gpus);
      setJobs(jbs);
      setObservability(obs);
      if (alsoAssetsAndStories) {
        const [asts, strys, projs] = await Promise.all([
          chronosApi.getAssets(),
          chronosApi.getStories(),
          chronosApi.getProjects(),
        ]);
        if (!mountedRef.current) return;
        setAssets(asts);
        setStories(strys);
        setProjects(projs);
      }
    } catch {}
  }

  function openGeneratorWithContext(ctx?: {
    prompt?: string;
    negativePrompt?: string;
    provider?: VideoProviderType;
    worldId?: string;
    locationId?: string;
    characterIds?: string[];
    referenceImageUrl?: string;
    taskType?: GenerationTaskType;
    artifactVideo?: string | null;
    artifactDraftVideo?: string | null;
    artifactThumb?: string | null;
    artifactMeta?: GenerationJob['artifact'] | null;
  }) {
    if (ctx?.prompt !== undefined) setGenPrompt(ctx.prompt);
    if (ctx?.negativePrompt !== undefined) setGenNegativePrompt(ctx.negativePrompt);
    if (ctx?.provider !== undefined) setSelectedProvider(ctx.provider);
    if (ctx?.worldId !== undefined) setSelectedWorldId(ctx.worldId);
    if (ctx?.locationId !== undefined) setSelectedLocationId(ctx.locationId);
    if (ctx?.characterIds !== undefined) setSelectedCharacterIds(ctx.characterIds);
    if (ctx?.referenceImageUrl !== undefined) setReferenceImageUrl(ctx.referenceImageUrl);
    if (ctx?.taskType !== undefined) setGenTaskType(ctx.taskType);
    if (ctx?.artifactVideo !== undefined) setActiveArtifactVideo(ctx.artifactVideo);
    if (ctx?.artifactDraftVideo !== undefined) setActiveArtifactDraftVideo(ctx.artifactDraftVideo);
    if (ctx?.artifactThumb !== undefined) setActiveArtifactThumb(ctx.artifactThumb);
    if (ctx?.artifactMeta !== undefined) setActiveArtifactMeta(ctx.artifactMeta);

    setActiveSubView('generation_studio');
    setGeneratorFocusKey((k) => k + 1);
  }

  function toggleCharacterAnchor(charId: string) {
    setSelectedCharacterIds((prev) =>
      prev.includes(charId) ? prev.filter((id) => id !== charId) : [...prev, charId]
    );
  }

  async function handleCompileGeneratorPreview(payload: {
    prompt: string;
    negativePrompt: string;
    provider: VideoProviderType;
    worldId?: string;
    locationId?: string;
    characterIds?: string[];
    cameraMotion: ShotCameraMotion['type'];
    aspectRatio: '9:16' | '16:9' | '1:1' | '21:9';
    seed: number;
  }): Promise<CompiledPreviewState | null> {
    const compiled = await chronosApi.compilePrompt(payload);
    const activeWorld = worlds.find((w) => w.id === payload.worldId);
    const activeChars = characters.filter((c) => payload.characterIds?.includes(c.id));
    const consistency = auditCharacterAndWorldConsistency({
      prompt: compiled.compiledPrompt,
      world: activeWorld,
      characters: activeChars,
      seed: payload.seed,
    });
    return {
      ...compiled,
      consistency,
    };
  }

  async function handleDispatchGeneration(
    customPayload?: Partial<ChronosGeneratorDispatchPayload> & { shotId?: string }
  ) {
    setIsDispatching(true);
    setNoticeMessage(null);
    const providerToUse = customPayload?.provider || selectedProvider;
    const promptToUse = customPayload?.prompt || genPrompt;
    try {
      const job = await chronosApi.dispatchGeneration({
        projectId: projects[0]?.id || 'cproj_singularity',
        shotId: customPayload?.shotId,
        worldId: customPayload?.worldId ?? selectedWorldId,
        locationId: customPayload?.locationId ?? selectedLocationId,
        characterIds: customPayload?.characterIds ?? selectedCharacterIds,
        prompt: promptToUse,
        negativePrompt: customPayload?.negativePrompt ?? genNegativePrompt,
        provider: providerToUse,
        taskType: customPayload?.taskType ?? genTaskType,
        referenceImageUrl: customPayload?.referenceImageUrl ?? (referenceImageUrl.trim() || undefined),
        aspectRatio: customPayload?.aspectRatio ?? '9:16',
        fps: customPayload?.fps ?? 24,
        durationSeconds: customPayload?.durationSeconds ?? 2.4,
        cameraMotion: customPayload?.cameraMotion ?? 'dolly_in',
        seed: customPayload?.seed ?? 9481726,
        steps: customPayload?.steps ?? 36,
        cfgScale: customPayload?.cfgScale ?? 7.2,
        denoiseStrength: customPayload?.denoiseStrength ?? 0.68,
        motionBucketId: customPayload?.motionBucketId ?? 127,
        priority: 'high',
      });
      setJobs((prev) => [job, ...prev.filter((j) => j.id !== job.id)]);
      setNoticeMessage(
        job.failoverNote
          ? `${job.failoverNote} Úloha ${job.id} běží na GPU ${job.assignedGpuWorkerId}.`
          : `Úloha ${job.id} spuštěna na ${job.assignedGpuWorkerId} (Engine: ${job.provider}).`
      );

      if (pollTimeoutRef.current) {
        clearTimeout(pollTimeoutRef.current);
      }

      const pollJobCompletion = async (attempt: number) => {
        if (!mountedRef.current || attempt > 24) return;
        const refreshed = await chronosApi.getJobs();
        if (!mountedRef.current) return;
        setJobs(refreshed);
        const target = refreshed.find((j) => j.id === job.id);
        if (target?.status === 'completed' && target.artifact) {
          setActiveArtifactVideo(target.artifact.videoUrl || null);
          setActiveArtifactDraftVideo(target.artifact.draftVideoUrl || null);
          setActiveArtifactThumb(target.artifact.thumbnailUrl || null);
          setActiveArtifactMeta(target.artifact);
          setNoticeMessage(
            `Generování ${job.id} dokončeno (${target.artifact.width}×${target.artifact.height}). HQ i Draft MP4 jsou připraveny.`
          );
          void refreshRealtimeTelemetry(true);
          return;
        }
        if (target?.status === 'cancelled' || target?.status === 'failed') {
          return;
        }
        pollTimeoutRef.current = setTimeout(() => {
          void pollJobCompletion(attempt + 1);
        }, 650);
      };

      pollTimeoutRef.current = setTimeout(() => {
        void pollJobCompletion(1);
      }, 700);
    } catch (err) {
      setNoticeMessage(err instanceof Error ? err.message : 'Chyba při odeslání generování.');
    } finally {
      setIsDispatching(false);
    }
  }

  async function handleSyncToStoryboard(videoUrl?: string, draftUrl?: string, promptUsed?: string) {
    if (!activeProject || !onUpdateProject) {
      setNoticeMessage('Pro přenos do Storyboardu vyberte aktivní projekt ve VideoNexus EDC.');
      return;
    }
    const targetStory = stories[0];
    if (!targetStory) return;
    const activeWorld = worlds.find((w) => w.id === selectedWorldId) ?? worlds[0];
    const updatedProject = syncChronosToStudioProject({
      studioProject: activeProject,
      story: targetStory,
      world: activeWorld,
      renderedVideoUrl: videoUrl,
      renderedDraftUrl: draftUrl,
      renderedPrompt: promptUsed,
      provider: selectedProvider,
    });
    await onUpdateProject(updatedProject);
    setNoticeMessage('Scény a vygenerované MP4 artefakty byly synchronizovány do VideoNexus EDC Storyboardu.');
    if (onOpenStoryboard) {
      onOpenStoryboard();
    }
  }

  // Project handlers
  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjName.trim()) return;
    const created = await chronosApi.createProject({
      name: newProjName.trim(),
      description: newProjDesc.trim() || 'World-Model řízený produkční projekt v ChronosForge.',
      folderId: newProjFolderId || folders[0]?.id,
      worldId: worlds[0]?.id,
    });
    setProjects((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
    setNewProjName('');
    setNewProjDesc('');
    setShowNewProjectForm(false);
    setNoticeMessage(`Projekt „${created.name}“ (${created.activeVersion}) byl vytvořen.`);
  }

  async function handleForkProject(projectId: string) {
    const forked = await chronosApi.forkProject(projectId);
    setProjects((prev) => [forked, ...prev]);
    setNoticeMessage(`Šablona projektu rozvětvena do nové kopie „${forked.name}“.`);
  }

  async function handleCreateSnapshot(projectId: string) {
    const { snapshot, project } = await chronosApi.createProjectSnapshot(
      projectId,
      'Snapshot z produkčního rozhraní'
    );
    setProjects((prev) => prev.map((p) => (p.id === project.id ? project : p)));
    setSnapshotsByProject((prev) => ({
      ...prev,
      [projectId]: [snapshot, ...(prev[projectId] || [])],
    }));
    setNoticeMessage(`Vytvořen snapshot ${snapshot.versionTag} (${snapshot.stateHash.slice(0, 14)}…).`);
  }

  async function handleLoadSnapshots(projectId: string) {
    const list = await chronosApi.getProjectSnapshots(projectId);
    setSnapshotsByProject((prev) => ({ ...prev, [projectId]: list }));
  }

  // World & Character handlers
  async function handleCreateWorld(payload: {
    name: string;
    genre: WorldModel['genre'];
    description: string;
    physicsRules: string;
  }) {
    const saved = await chronosApi.saveWorld({
      name: payload.name,
      genre: payload.genre,
      description: payload.description || 'Vlastní persistentní světový model.',
      physicsRules: payload.physicsRules || 'Klasická fyzika, stabilní světelné kotvy.',
    });
    setWorlds((prev) => [saved, ...prev.filter((w) => w.id !== saved.id)]);
    setNoticeMessage(`Svět „${saved.name}“ byl uložen do World Engine.`);
  }

  async function handleSaveCharacter(payload: Partial<ChronosCharacter> & { name: string }) {
    const saved = await chronosApi.saveCharacter(payload);
    setCharacters((prev) => {
      const exists = prev.some((c) => c.id === saved.id);
      return exists ? prev.map((c) => (c.id === saved.id ? saved : c)) : [saved, ...prev];
    });
    setNoticeMessage(`Postava „${saved.name}“ (seed ${saved.appearance.seedAnchor}) uložena do Character Engine.`);
  }

  // Story & Shot handlers
  async function handleExpandStory(storyId: string) {
    setIsExpandingStory(true);
    try {
      const updated = await chronosApi.expandStory(storyId, {
        title: expandShotTitle.trim() || undefined,
        dialogueScript: expandDialogue.trim() || undefined,
        provider: selectedProvider,
      });
      setStories((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
      setExpandShotTitle('');
      setExpandDialogue('');
      setNoticeMessage(`Příběh „${updated.title}“ rozšířen o nový navazující záběr.`);
    } finally {
      setIsExpandingStory(false);
    }
  }

  async function handleBatchRenderStory(storyId: string) {
    setIsDispatching(true);
    try {
      const res = await chronosApi.renderAllStoryShots(storyId, {
        projectId: projects[0]?.id,
        worldId: selectedWorldId,
        aspectRatio: '9:16',
      });
      const updatedJobs = await chronosApi.getJobs();
      setJobs(updatedJobs);
      setNoticeMessage(`Odesláno ${res.dispatchedCount} navazujících záběrů do distribuované GPU fronty.`);
    } finally {
      setIsDispatching(false);
    }
  }

  // Prompt optimizer
  async function handleOptimizePrompt() {
    setIsOptimizing(true);
    try {
      const res = await chronosApi.optimizePrompt(
        optInputPrompt,
        selectedProvider,
        selectedWorldId,
        selectedCharacterIds
      );
      setOptResult(res);
      setNoticeMessage('Prompt byl vylepšen o kontext aktivního světa a postavy.');
    } catch {
      setNoticeMessage('Chyba při optimalizaci promptu.');
    } finally {
      setIsOptimizing(false);
    }
  }

  // Agents
  async function handleExecuteAgent() {
    setIsExecutingAgent(true);
    try {
      const updatedAgent = await chronosApi.executeAgentTask(selectedAgentId, agentTaskPrompt);
      setAgents((prev) => prev.map((a) => (a.id === updatedAgent.id ? updatedAgent : a)));
      setNoticeMessage(`Agent ${updatedAgent.displayName} dokončil úkol s důvěrou 99 %.`);
      const audits = await chronosApi.getAuditLogs();
      setAuditLogs(audits);
    } catch {
      setNoticeMessage('Chyba při spuštění agenta.');
    } finally {
      setIsExecutingAgent(false);
    }
  }

  async function handleRunPipeline(directive: string, dispatchRender: boolean) {
    const res = await chronosApi.runAutonomousPipeline(directive, dispatchRender);
    setAgents(res.agents);
    if (res.traces && res.traces.length > 0) {
      setTraces(res.traces);
    } else if (res.reasoningTrace) {
      setTraces((prev) => [res.reasoningTrace!, ...prev]);
    }
    if (res.reasoningTrace) {
      setSelectedTraceId(res.reasoningTrace.id);
    }
    if (res.dispatchedJob) {
      const freshJobs = await chronosApi.getJobs();
      setJobs(freshJobs);
      setNoticeMessage(
        `7-stupňová pipeline dokončena a render ${res.dispatchedJob.id} byl odeslán na GPU cluster.`
      );
    } else {
      setNoticeMessage('7-stupňová autonomní pipeline byla úspěšně provedena.');
    }
    return res;
  }

  // Queue handlers
  async function handleCancelJob(jobId: string) {
    const updated = await chronosApi.cancelJob(jobId);
    if (updated) {
      setJobs((prev) => prev.map((j) => (j.id === jobId ? updated : j)));
      setNoticeMessage(`Úloha ${jobId} byla zrušena.`);
    }
  }

  async function handleRetryJob(jobId: string) {
    const retried = await chronosApi.retryJob(jobId);
    if (retried) {
      setJobs((prev) => prev.map((j) => (j.id === jobId ? retried : j)));
      setNoticeMessage(`Úloha ${jobId} byla znovu spuštěna na GPU clusteru.`);
    }
  }

  async function handleClearFinishedJobs() {
    const remaining = await chronosApi.clearFinishedJobs();
    setJobs(remaining);
    setNoticeMessage('Dokončené a zrušené úlohy byly vyčištěny z přehledu fronty.');
  }

  // GPU & Security & Settings
  async function handleControlGpuWorker(workerId: string, action: 'online' | 'standby' | 'restart') {
    const updated = await chronosApi.controlGpuWorker(workerId, action);
    setGpuNodes((prev) => prev.map((n) => (n.id === workerId ? updated : n)));
    setNoticeMessage(`GPU uzel ${updated.name} přepnut do stavu ${updated.status}.`);
  }

  async function handleRotateKey() {
    const sec = await chronosApi.rotateApiKey();
    setSecurityContext(sec);
    const audits = await chronosApi.getAuditLogs();
    setAuditLogs(audits);
    setNoticeMessage(`API klíč byl bezpečně zrotován na prefix ${sec.activeApiKeyPrefix}.`);
  }

  async function handleUpdateSettings(patch: Partial<ChronosClusterSettings>) {
    const next = await chronosApi.updateSettings(patch);
    setClusterSettings(next);
    setNoticeMessage('Konfigurace clusteru a providerů uložena.');
  }

  function handleExportBackupSnapshot() {
    const backup = {
      exportedAt: new Date().toISOString(),
      projects,
      worlds,
      characters,
      stories,
      prompts,
      settings: clusterSettings,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `chronosforge_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNoticeMessage('Záloha celého World Model clusteru byla stažena do JSON.');
  }

  const SUB_NAV: Array<{ id: ChronosSubView; label: string; icon: typeof Globe }> = [
    { id: 'overview', label: 'Přehled', icon: Activity },
    { id: 'projects', label: 'Projekty', icon: FolderGit2 },
    { id: 'worlds', label: 'Světy', icon: Globe },
    { id: 'characters', label: 'Postavy', icon: UserCheck },
    { id: 'stories', label: 'Příběhy', icon: Film },
    { id: 'scenes', label: 'Scény & Záběry', icon: Layers },
    { id: 'prompt_studio', label: 'Prompt Studio', icon: Wand2 },
    { id: 'generation_studio', label: 'Generování', icon: Video },
    { id: 'assets', label: 'Assety (S3)', icon: HardDrive },
    { id: 'queue', label: 'Fronta úloh', icon: Terminal },
    { id: 'agents', label: 'AI Agenti (10)', icon: Bot },
    { id: 'memory', label: 'Memory (pgvector)', icon: Brain },
    { id: 'gpu', label: 'GPU Cluster', icon: Cpu },
    { id: 'observability', label: 'Telemetrie', icon: Server },
    { id: 'security', label: 'Bezpečnost & RBAC', icon: Lock },
    { id: 'settings', label: 'Nastavení', icon: Settings },
  ];

  const allShots: Array<{ storyId: string; actName: string; subsceneTitle: string; shot: ChronosShot }> = [];
  for (const story of stories) {
    for (const act of story.acts) {
      for (const sub of act.subscenes) {
        for (const shot of sub.shots) {
          allShots.push({ storyId: story.id, actName: act.name, subsceneTitle: sub.title, shot });
        }
      }
    }
  }

  const filteredProjects =
    selectedFolderFilter === 'all'
      ? projects
      : projects.filter((p) => p.folderId === selectedFolderFilter);

  const filteredJobs = queueFilter === 'all' ? jobs : jobs.filter((j) => j.status === queueFilter);

  const totalClusterVram = gpuNodes.reduce((acc, g) => acc + g.totalVramGb, 0) || 280;
  const usedClusterVram = gpuNodes.reduce((acc, g) => acc + g.allocatedVramGb, 0);
  const onlineWorkersCount = gpuNodes.filter((g) => g.status !== 'offline').length;
  const avgLatencySec = observability ? (observability.avgInferenceLatencyMs / 1000).toFixed(1) : '3.8';

  return (
    <div className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6" data-testid="chronosforge-view">
      {/* Top Workspace Banner */}
      <div className="mb-6 rounded-2xl border border-slate-200 dark:border-indigo-500/25 bg-slate-900 text-slate-100 p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-[11px] text-indigo-300 tabular-nums">
              <span className="font-semibold">ChronosForge Studio Subsystem</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-emerald-400">{onlineWorkersCount} GPU uzlů online</span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="text-slate-300">VideoNexus EDC Integrace</span>
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
              ChronosForge: World-Model AI Video Platform
            </h1>
            <p className="mt-1 text-sm text-slate-300 max-w-3xl">
              Produkce videa ze světových modelů, Character Seed kotev a multi-provider GPU orchestrace napříč WAN 2.2, HunyuanVideo, CogVideoX, ComfyUI, Flux a ChronosModel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              data-testid="chronos-open-generator-btn"
              onClick={() => openGeneratorWithContext()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-indigo-500 transition-colors whitespace-nowrap shrink-0"
            >
              <Video className="h-4 w-4" aria-hidden="true" />
              <span>Otevřít Generátor</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubView('agents')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0"
            >
              <Bot className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              <span>Agentní Konzole</span>
            </button>
            {activeProject && onUpdateProject && (
              <button
                type="button"
                onClick={() => void handleSyncToStoryboard(activeArtifactVideo || undefined, activeArtifactDraftVideo || undefined)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0"
              >
                <span>Do Storyboardu</span>
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Live Telemetry Summary Row */}
        <div className="mt-5 grid grid-cols-2 gap-4 border-t border-white/10 pt-4 sm:grid-cols-3 lg:grid-cols-6 text-xs font-mono tabular-nums">
          <div>
            <span className="text-[11px] text-slate-400 block">Aktivní svět</span>
            <strong className="text-indigo-300 truncate block mt-0.5">
              {worlds.find((w) => w.id === selectedWorldId)?.name || worlds[0]?.name || 'Aethelgard 2184'}
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block">Ukotvená postava</span>
            <strong className="text-emerald-400 truncate block mt-0.5">
              {characters.find((c) => selectedCharacterIds.includes(c.id))?.name || characters[0]?.name || 'Makak Prime'}
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block">Vytížení Cluster VRAM</span>
            <strong className="text-white block mt-0.5">
              {usedClusterVram.toFixed(1)} / {totalClusterVram} GB
            </strong>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block">Vybraný Engine</span>
            <strong className="text-indigo-300 uppercase block mt-0.5">{selectedProvider}</strong>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block">Průměrná latence</span>
            <strong className="text-amber-300 block mt-0.5">{avgLatencySec} s</strong>
          </div>
          <div>
            <span className="text-[11px] text-slate-400 block">Aktivní / Celkem úloh</span>
            <strong className="text-emerald-400 block mt-0.5">
              {jobs.filter((j) => j.status === 'processing' || j.status === 'queued').length} / {jobs.length}
            </strong>
          </div>
        </div>
      </div>

      {noticeMessage && (
        <div
          role="status"
          className="mb-5 flex items-center justify-between rounded-xl border border-indigo-500/35 bg-indigo-500/10 px-4 py-2.5 text-xs text-indigo-900 dark:text-indigo-200 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" aria-hidden="true" />
            <span>{noticeMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMessage(null)}
            className="text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white ml-2 text-xs font-semibold"
          >
            Zavřít
          </button>
        </div>
      )}

      {/* Wrapped Multi-Module Navigation (zero horizontal clipping across all 16 modules) */}
      <nav
        aria-label="ChronosForge Moduly"
        className="mb-6 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#10141E] p-2 shadow-xs"
      >
        {SUB_NAV.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeSubView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              data-testid={`chronos-tab-${tab.id}`}
              onClick={() => setActiveSubView(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Icon
                className={`h-3.5 w-3.5 ${isActive ? 'text-white' : 'text-indigo-600 dark:text-indigo-400'}`}
                aria-hidden="true"
              />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* SUBVIEW 1: OVERVIEW */}
      {activeSubView === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Světové Modely</span>
                <Globe className="h-4 w-4 text-indigo-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {worlds.length}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {worlds.reduce((acc, w) => acc + w.locations.length, 0)} lokací ·{' '}
                {worlds.reduce((acc, w) => acc + w.loreArchive.length, 0)} kánonů
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Ukotvené Postavy</span>
                <UserCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {characters.length}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Průměrná stabilita tváře:{' '}
                {characters.length > 0
                  ? (
                      characters.reduce((a, c) => a + c.consistencyScore, 0) / characters.length
                    ).toFixed(1)
                  : '98.0'}{' '}
                %
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>GPU Cluster Online</span>
                <Cpu className="h-4 w-4 text-indigo-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {onlineWorkersCount} / {gpuNodes.length}
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Volná VRAM: {(totalClusterVram - usedClusterVram).toFixed(1)} GB
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>Assety & AI Agenti</span>
                <Bot className="h-4 w-4 text-amber-500" aria-hidden="true" />
              </div>
              <div className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {assets.length} assetů · {agents.length} agentů
              </div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {allShots.length} definovaných záběrů ve scénářích
              </p>
            </div>
          </div>

          {/* Quick Engine Launch Bar */}
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Zap className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                <span>Rychlý dispečink videa (WAN 2.2 / Hunyuan / CogVideoX / ChronosModel)</span>
              </h2>
              <button
                type="button"
                onClick={() => openGeneratorWithContext()}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
              >
                Otevřít plné Generační Studio →
              </button>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={genPrompt}
                onChange={(e) => setGenPrompt(e.target.value)}
                placeholder="Zadejte režijní prompt s fyzikálními parametry světového modelu…"
                aria-label="Režijní prompt pro rychlý render"
                className="flex-1 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              <select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as VideoProviderType)}
                aria-label="Vybrat video engine"
                className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-200"
              >
                <option value="wan2.2">WAN 2.2 (8K Cinematic)</option>
                <option value="hunyuan">HunyuanVideo (Lip-Sync)</option>
                <option value="cogvideox">CogVideoX (Fast Motion)</option>
                <option value="comfyui">ComfyUI (Custom LoRA)</option>
                <option value="flux">Flux Video Compositor</option>
                <option value="chronos_model">ChronosModel v1 (World Latent)</option>
              </select>
              <button
                type="button"
                onClick={() => void handleDispatchGeneration()}
                disabled={isDispatching}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0"
              >
                {isDispatching ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Spustit render</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-indigo-500" aria-hidden="true" />
                  <span>Inferenční fronta ({jobs.length})</span>
                </h3>
                <button
                  type="button"
                  onClick={() => void refreshRealtimeTelemetry(true)}
                  className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  <span>Obnovit</span>
                </button>
              </div>

              <div className="mt-4 space-y-2.5">
                {jobs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Fronta je zatím prázdná. Zadejte prompt výše nebo otevřete Generační Studio.
                  </div>
                ) : (
                  jobs.slice(0, 4).map((job) => (
                    <div
                      key={job.id}
                      className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0E121B] p-3 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 font-mono">
                        <span className="font-semibold text-indigo-700 dark:text-indigo-400">{job.id}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                            {job.status} · {job.progressPercent} %
                          </span>
                          {job.artifact?.videoUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                openGeneratorWithContext({
                                  artifactVideo: job.artifact?.videoUrl || null,
                                  artifactDraftVideo: job.artifact?.draftVideoUrl || null,
                                  artifactThumb: job.artifact?.thumbnailUrl || null,
                                  artifactMeta: job.artifact || null,
                                })
                              }
                              className="rounded bg-indigo-600 px-2 py-0.5 text-[10px] font-sans font-semibold text-white hover:bg-indigo-500"
                            >
                              Přehrát MP4
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="line-clamp-1 text-slate-700 dark:text-slate-300">{job.prompt}</p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>
                          {job.provider} · {job.assignedGpuWorkerId}
                        </span>
                        <span>VRAM: {job.vramPeakGb} GB</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-emerald-500" aria-hidden="true" />
                <span>Audit Trail & Systémové události</span>
              </h3>
              <div className="mt-4 space-y-2.5">
                {auditLogs.slice(0, 4).map((audit) => (
                  <div
                    key={audit.id}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-[#0E121B] p-3 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{audit.actor}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-indigo-600 dark:text-indigo-400">{audit.action}</span>
                      </div>
                      <p className="mt-1 text-slate-600 dark:text-slate-300">{audit.details}</p>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                      {audit.timestamp.slice(11, 19)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 2: PROJECTS (Create, Fork, Version Snapshots) */}
      {activeSubView === 'projects' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Project System: Složky, Verze, Forking & Snapshoty
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Správa World Model sérií, snapshotování větví a synchronizace s VideoNexus EDC.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowNewProjectForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nový Chronos Projekt</span>
            </button>
          </div>

          {showNewProjectForm && (
            <form
              onSubmit={(e) => void handleCreateProject(e)}
              className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-5 space-y-3"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  required
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Název nového projektu (např. Makak: AI Arbitráž)"
                  className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                />
                <select
                  value={newProjFolderId}
                  onChange={(e) => setNewProjFolderId(e.target.value)}
                  className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={newProjDesc}
                onChange={(e) => setNewProjDesc(e.target.value)}
                placeholder="Krátká režijní synopse projektu…"
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewProjectForm(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-600 dark:text-slate-400"
                >
                  Zrušit
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Vytvořit projekt
                </button>
              </div>
            </form>
          )}

          {/* Folders filter strip */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedFolderFilter('all')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                selectedFolderFilter === 'all'
                  ? 'bg-indigo-600 text-white font-semibold'
                  : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300'
              }`}
            >
              Všechny složky ({projects.length})
            </button>
            {folders.map((folder) => (
              <button
                key={folder.id}
                type="button"
                onClick={() => setSelectedFolderFilter(folder.id)}
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                  selectedFolderFilter === folder.id
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-xs"
                  style={{ backgroundColor: folder.colorHex }}
                  aria-hidden="true"
                />
                <span>{folder.name}</span>
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredProjects.map((proj) => {
              const snapshots = snapshotsByProject[proj.id];
              return (
                <div
                  key={proj.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                          {proj.activeVersion}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{proj.versionsCount} verzí</span>
                        {proj.isTemplate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">Šablona</span>
                          </>
                        )}
                      </div>
                      <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                        {proj.name}
                      </h3>
                    </div>
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      YPP {proj.metrics.yppComplianceScore}/100
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300">{proj.description}</p>

                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 dark:bg-[#0E121B] p-2.5 text-center font-mono text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-500 block">Scény / Záběry</span>
                      <strong className="text-slate-900 dark:text-slate-100">
                        {proj.metrics.totalScenes} / {proj.metrics.totalShots}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Vygenerováno</span>
                      <strong className="text-slate-900 dark:text-slate-100">{proj.metrics.generatedSeconds} s</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">VRAM čas</span>
                      <strong className="text-slate-900 dark:text-slate-100">{proj.metrics.vramHoursUsed} h</strong>
                    </div>
                  </div>

                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {proj.tags.join(' · ')}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleCreateSnapshot(proj.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400"
                      >
                        <Bookmark className="h-3 w-3" aria-hidden="true" />
                        <span>Snapshot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleForkProject(proj.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-slate-400"
                      >
                        <GitBranch className="h-3 w-3" aria-hidden="true" />
                        <span>Forknout</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleLoadSnapshots(proj.id)}
                        className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline px-1.5"
                      >
                        Historie verzí
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setActiveSubView('scenes')}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
                    >
                      Otevřít záběry
                    </button>
                  </div>

                  {snapshots && snapshots.length > 0 && (
                    <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-2.5 text-[11px] font-mono space-y-1">
                      <div className="font-semibold text-slate-600 dark:text-slate-300">
                        Uložené snapshoty ({snapshots.length}):
                      </div>
                      {snapshots.slice(0, 3).map((s) => (
                        <div key={s.id} className="flex justify-between gap-2 text-slate-500 dark:text-slate-400">
                          <span className="truncate">
                            {s.versionTag} · {s.changeNote}
                          </span>
                          <span className="shrink-0 tabular-nums">{s.createdAt.slice(11, 19)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUBVIEW 3: WORLDS */}
      {activeSubView === 'worlds' && (
        <ChronosWorldsPanel
          worlds={worlds}
          onCreateWorld={handleCreateWorld}
          onAddLocation={async (worldId, loc) => {
            const updated = await chronosApi.addWorldLocation(worldId, loc);
            setWorlds((prev) => prev.map((w) => (w.id === worldId ? updated : w)));
            setNoticeMessage(`Lokace „${loc.name}“ přidána do World Engine.`);
          }}
          onAddLore={async (worldId, lore) => {
            const updated = await chronosApi.addWorldLore(worldId, lore);
            setWorlds((prev) => prev.map((w) => (w.id === worldId ? updated : w)));
            setNoticeMessage(`Kánon „${lore.title}“ uložen do archivu světa.`);
          }}
          onAddObject={async (worldId, obj) => {
            const updated = await chronosApi.addWorldObject(worldId, obj);
            setWorlds((prev) => prev.map((w) => (w.id === worldId ? updated : w)));
            setNoticeMessage(`Rekvizita „${obj.name}“ ukotvena.`);
          }}
          onAddTimelineEvent={async (worldId, evt) => {
            const updated = await chronosApi.addWorldTimelineEvent(worldId, evt);
            setWorlds((prev) => prev.map((w) => (w.id === worldId ? updated : w)));
            setNoticeMessage(`Událost roku ${evt.yearIndex} zapsána na časovou osu.`);
          }}
          onUseWorldInGenerator={(worldId, locationId) =>
            openGeneratorWithContext({ worldId, locationId })
          }
        />
      )}

      {/* SUBVIEW 4: CHARACTERS */}
      {activeSubView === 'characters' && (
        <ChronosCharactersPanel
          characters={characters}
          worlds={worlds}
          onSaveCharacter={handleSaveCharacter}
          onAddCharacterMemory={async (charId, entry) => {
            const updated = await chronosApi.addCharacterMemory(charId, entry);
            setCharacters((prev) => prev.map((c) => (c.id === charId ? updated : c)));
            setNoticeMessage(`Vzpomínka postavy ${updated.name} uložena.`);
          }}
          onLockInGenerator={(char) =>
            openGeneratorWithContext({
              worldId: char.worldId,
              characterIds: [char.id],
              prompt: `${char.name}, ${char.appearance.facialStructure}, ${char.appearance.signatureOutfit}, 35mm cinematic portrait`,
              negativePrompt: char.appearance.negativePromptTokens.join(', '),
            })
          }
        />
      )}

      {/* SUBVIEW 5: STORIES */}
      {activeSubView === 'stories' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Story Engine: Dějové oblouky, Epizody & Expanze scénáře
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Plánování aktů, hromadný render celých scénářů a přímý přenos do EDC Storyboardu.
              </p>
            </div>
            {activeProject && onUpdateProject && (
              <button
                type="button"
                onClick={() => void handleSyncToStoryboard()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 whitespace-nowrap shrink-0"
              >
                <span>Synchronizovat se Storyboardem</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {stories.map((story) => (
            <div
              key={story.id}
              className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-6 shadow-xs space-y-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="font-mono text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold">
                    Dějový oblouk · {story.episodeCount} epizod · {story.targetAudience}
                  </div>
                  <h3 className="mt-1 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {story.title}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{story.synopsis}</p>
                </div>

                <button
                  type="button"
                  disabled={isDispatching}
                  onClick={() => void handleBatchRenderStory(story.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Vyrenderovat všechny záběry</span>
                </button>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-[#0E121B] p-3.5 text-xs space-y-1.5">
                <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Narativní paměťová pravidla oblouku:
                </div>
                <ul className="list-disc pl-5 space-y-1 text-slate-600 dark:text-slate-400">
                  {story.narrativeMemoryNotes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>

              <div className="space-y-3">
                {story.acts.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-lg border border-slate-200 dark:border-white/10 p-4 space-y-2"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <strong className="font-display text-slate-900 dark:text-white">{act.name}</strong>
                      <span className="font-mono text-[11px] text-indigo-700 dark:text-indigo-300">
                        {act.dramaticBeat}
                      </span>
                    </div>
                    {act.subscenes.map((sub) => (
                      <div key={sub.id} className="text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">{sub.title}:</span>{' '}
                        {sub.objective} ({sub.shots.length} záběrů)
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div className="rounded-lg border border-indigo-500/25 bg-indigo-500/5 p-4 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  Rozšířit oblouk o další navazující záběr
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={expandShotTitle}
                    onChange={(e) => setExpandShotTitle(e.target.value)}
                    placeholder="Název nového záběru (např. Záběr #3: Terminal Crash)"
                    className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={expandDialogue}
                    onChange={(e) => setExpandDialogue(e.target.value)}
                    placeholder="Česká replika dabingu (2–3.5s)…"
                    className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  disabled={isExpandingStory}
                  onClick={() => void handleExpandStory(story.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isExpandingStory ? 'Přidávám záběr…' : 'Přidat navazující záběr'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUBVIEW 6: SCENES & SHOTS */}
      {activeSubView === 'scenes' && (
        <ChronosScenesPanel
          stories={stories}
          allShots={allShots}
          isDispatching={isDispatching}
          onRenderShot={async (shot) => {
            await handleDispatchGeneration({
              prompt: shot.visualPrompt,
              negativePrompt: shot.negativePrompt,
              provider: shot.targetProvider,
              shotId: shot.id,
              locationId: shot.locationId,
              characterIds: shot.characterIds,
              cameraMotion: shot.camera.type,
              durationSeconds: shot.durationSeconds,
            });
          }}
          onOpenShotInGenerator={(shot) =>
            openGeneratorWithContext({
              prompt: shot.visualPrompt,
              negativePrompt: shot.negativePrompt,
              provider: shot.targetProvider,
              locationId: shot.locationId,
              characterIds: shot.characterIds,
              artifactVideo: shot.generatedVideoUrl || null,
            })
          }
          onEditShot={async (storyId, shotId, patch) => {
            const updated = await chronosApi.updateStoryShot(storyId, shotId, patch);
            setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
            setNoticeMessage(`Záběr ${shotId} upraven a uložen do scénáře.`);
          }}
          onDeleteShot={async (storyId, shotId) => {
            const updated = await chronosApi.deleteStoryShot(storyId, shotId);
            setStories((prev) => prev.map((s) => (s.id === storyId ? updated : s)));
            setNoticeMessage(`Záběr ${shotId} byl odstraněn ze scény.`);
          }}
          onBatchRenderStory={handleBatchRenderStory}
          onSyncAllToStoryboard={
            activeProject && onUpdateProject ? () => void handleSyncToStoryboard() : undefined
          }
        />
      )}

      {/* SUBVIEW 7: PROMPT STUDIO */}
      {activeSubView === 'prompt_studio' && (
        <ChronosPromptStudioPanel
          templates={prompts}
          selectedProvider={selectedProvider}
          optInputPrompt={optInputPrompt}
          onChangeOptInput={setOptInputPrompt}
          optResult={optResult}
          isOptimizing={isOptimizing}
          onOptimize={handleOptimizePrompt}
          onSendToGenerator={(promptText, negativeText, provider) =>
            openGeneratorWithContext({
              prompt: promptText,
              negativePrompt: negativeText,
              provider,
            })
          }
        />
      )}

      {/* SUBVIEW 8: GENERATION STUDIO */}
      {activeSubView === 'generation_studio' && (
        <ChronosGeneratorStudio
          worlds={worlds}
          characters={characters}
          clusterSettings={clusterSettings}
          selectedProvider={selectedProvider}
          onSelectProvider={setSelectedProvider}
          prompt={genPrompt}
          onChangePrompt={setGenPrompt}
          negativePrompt={genNegativePrompt}
          onChangeNegativePrompt={setGenNegativePrompt}
          taskType={genTaskType}
          onChangeTaskType={setGenTaskType}
          selectedWorldId={selectedWorldId}
          onChangeWorldId={(wId) => {
            setSelectedWorldId(wId);
            const w = worlds.find((item) => item.id === wId);
            setSelectedLocationId(w?.locations[0]?.id || '');
          }}
          selectedLocationId={selectedLocationId}
          onChangeLocationId={setSelectedLocationId}
          selectedCharacterIds={selectedCharacterIds}
          onToggleCharacterId={toggleCharacterAnchor}
          referenceImageUrl={referenceImageUrl}
          onChangeReferenceImageUrl={setReferenceImageUrl}
          isDispatching={isDispatching}
          jobs={jobs}
          activeArtifactVideo={activeArtifactVideo}
          activeArtifactDraftVideo={activeArtifactDraftVideo}
          activeArtifactThumb={activeArtifactThumb}
          activeArtifactMeta={activeArtifactMeta}
          focusRequestKey={generatorFocusKey}
          onDispatch={(payload) => handleDispatchGeneration(payload)}
          onCompilePreview={handleCompileGeneratorPreview}
          onSyncToStoryboard={
            activeProject && onUpdateProject
              ? (videoUrl, draftUrl, promptUsed) => void handleSyncToStoryboard(videoUrl, draftUrl, promptUsed)
              : undefined
          }
        />
      )}

      {/* SUBVIEW 9: ASSETS */}
      {activeSubView === 'assets' && (
        <ChronosAssetsPanel
          assets={assets}
          onRegisterAsset={async (payload) => {
            const saved = await chronosApi.registerAsset(payload);
            setAssets((prev) => [saved, ...prev]);
            setNoticeMessage(`Asset „${saved.name}“ zapsán do S3 / MinIO úložiště.`);
          }}
          onDeleteAsset={async (assetId) => {
            await chronosApi.deleteAsset(assetId);
            setAssets((prev) => prev.filter((a) => a.id !== assetId));
            setNoticeMessage('Asset byl odstraněn z S3 / MinIO.');
          }}
          onUseInGenerator={(ast) => {
            if (ast.kind === 'video') {
              openGeneratorWithContext({
                taskType: 'extend',
                referenceImageUrl: ast.s3Url,
                artifactVideo: ast.s3Url,
                artifactThumb: ast.thumbnailUrl || null,
              });
            } else {
              openGeneratorWithContext({
                taskType: 'edit',
                referenceImageUrl: ast.s3Url,
                artifactThumb: ast.thumbnailUrl || ast.s3Url,
              });
            }
          }}
        />
      )}

      {/* SUBVIEW 10: QUEUE */}
      {activeSubView === 'queue' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Inferenční fronta úloh ({jobs.length})
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Redis Streams dispečink napříč GPU uzly s možností opakování a přehrávání výstupů.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(['all', 'processing', 'completed', 'cancelled'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setQueueFilter(status)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    queueFilter === status
                      ? 'bg-indigo-600 text-white font-semibold'
                      : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {status === 'all'
                    ? 'Vše'
                    : status === 'processing'
                      ? 'Běží'
                      : status === 'completed'
                        ? 'Hotovo'
                        : 'Zrušeno'}
                </button>
              ))}
              {jobs.some((j) => j.status === 'completed' || j.status === 'cancelled' || j.status === 'failed') && (
                <button
                  type="button"
                  onClick={() => void handleClearFinishedJobs()}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-300 hover:border-slate-400 whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                  <span>Vyčistit dokončené</span>
                </button>
              )}
            </div>
          </div>

          {filteredJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Ve frontě nejsou žádné úlohy pro zvolený filtr. Spusťte render v Přehledu nebo Generačním studiu.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredJobs.map((job) => (
                <div
                  key={job.id}
                  className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-indigo-700 dark:text-indigo-400">{job.id}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-700 dark:text-slate-300">{job.provider}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500">{job.assignedGpuWorkerId}</span>
                      {job.consistencyScore && (
                        <>
                          <span className="text-slate-400">·</span>
                          <span className="text-emerald-700 dark:text-emerald-400 tabular-nums">
                            Shoda {job.consistencyScore} %
                          </span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-300 tabular-nums">
                        {job.status} ({job.progressPercent} %)
                      </span>
                      {(job.status === 'processing' || job.status === 'queued') && (
                        <button
                          type="button"
                          onClick={() => void handleCancelJob(job.id)}
                          className="inline-flex items-center gap-1 rounded border border-rose-500/30 px-2 py-0.5 text-[11px] font-sans text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                        >
                          <XCircle className="h-3 w-3" aria-hidden="true" />
                          <span>Zrušit</span>
                        </button>
                      )}
                      {(job.status === 'cancelled' || job.status === 'failed') && (
                        <button
                          type="button"
                          onClick={() => void handleRetryJob(job.id)}
                          className="inline-flex items-center gap-1 rounded border border-indigo-500/35 px-2 py-0.5 text-[11px] font-sans font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/10"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>Opakovat</span>
                        </button>
                      )}
                      {job.artifact?.videoUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            openGeneratorWithContext({
                              artifactVideo: job.artifact?.videoUrl || null,
                              artifactDraftVideo: job.artifact?.draftVideoUrl || null,
                              artifactThumb: job.artifact?.thumbnailUrl || null,
                              artifactMeta: job.artifact || null,
                            })
                          }
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-sans font-semibold text-white hover:bg-indigo-500"
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>Přehrát MP4</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-700 dark:text-slate-300">{job.prompt}</p>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        job.status === 'completed'
                          ? 'bg-emerald-500'
                          : job.status === 'cancelled'
                            ? 'bg-slate-400'
                            : 'bg-indigo-500'
                      }`}
                      style={{ width: `${job.progressPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUBVIEW 11: AI AGENTS */}
      {activeSubView === 'agents' && (
        <ChronosAgentsPanel
          agents={agents}
          selectedAgentId={selectedAgentId}
          onSelectAgentId={setSelectedAgentId}
          agentTaskPrompt={agentTaskPrompt}
          onChangeAgentTaskPrompt={setAgentTaskPrompt}
          isExecutingAgent={isExecutingAgent}
          onExecuteAgent={handleExecuteAgent}
          onRunPipeline={handleRunPipeline}
        />
      )}

      {/* SUBVIEW 12: MEMORY */}
      {activeSubView === 'memory' && (
        <MemoryExplorer
          compact
          activeProject={activeProject}
          onUpdateProject={onUpdateProject}
          onOpenStoryboard={onOpenStoryboard}
        />
      )}

      {/* SUBVIEW 13: GPU CLUSTER */}
      {activeSubView === 'gpu' && (
        <ChronosGpuClusterPanel
          gpuNodes={gpuNodes}
          onControlWorker={handleControlGpuWorker}
        />
      )}

      {/* SUBVIEW 14: OBSERVABILITY */}
      {activeSubView === 'observability' && observability && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 font-mono text-xs tabular-nums">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4">
              <span className="text-slate-500 dark:text-slate-400 block text-[10px]">API REQUESTS / S</span>
              <strong className="text-lg text-slate-900 dark:text-white block mt-1">
                {observability.apiRequestsPerSec} req/s
              </strong>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4">
              <span className="text-slate-500 dark:text-slate-400 block text-[10px]">AVG LATENCY</span>
              <strong className="text-lg text-amber-700 dark:text-amber-400 block mt-1">
                {observability.avgInferenceLatencyMs} ms
              </strong>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4">
              <span className="text-slate-500 dark:text-slate-400 block text-[10px]">OTEL TRACES</span>
              <strong className="text-lg text-indigo-700 dark:text-indigo-400 block mt-1">
                {observability.openTelemetryTraceCount}
              </strong>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4">
              <span className="text-slate-500 dark:text-slate-400 block text-[10px]">SENTRY ERROR RATE</span>
              <strong className="text-lg text-emerald-700 dark:text-emerald-400 block mt-1">
                {observability.sentryErrorRatePercent}%
              </strong>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Historie vytížení VRAM (%)
              </h3>
              <div className="flex items-end gap-2 h-24 pt-2">
                {observability.vramUtilizationHistory.map((pt, idx) => (
                  <div key={`${pt.timestamp}_${idx}`} className="flex-1 flex flex-col items-center gap-1">
                    <div className="w-full bg-slate-100 dark:bg-white/5 rounded h-20 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-indigo-600 dark:bg-indigo-500 rounded-t"
                        style={{ height: `${Math.min(100, pt.value)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {pt.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 space-y-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Propustnost generování (snímky / min)
              </h3>
              <div className="flex items-end gap-2 h-24 pt-2">
                {observability.generationThroughputHistory.map((pt, idx) => (
                  <div key={`${pt.timestamp}_${idx}`} className="flex-1 flex flex-col items-center gap-1">
                    <div className="w-full bg-slate-100 dark:bg-white/5 rounded h-20 flex items-end overflow-hidden">
                      <div
                        className="w-full bg-emerald-600 dark:bg-emerald-500 rounded-t"
                        style={{ height: `${Math.min(100, pt.value)}%` }}
                      />
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {pt.timestamp}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBVIEW 15: SECURITY & RBAC */}
      {activeSubView === 'security' && (
        <ChronosSecurityPanel
          securityContext={securityContext}
          auditLogs={auditLogs}
          onRotateKey={handleRotateKey}
        />
      )}

      {/* SUBVIEW 16: SETTINGS & BACKUP / DR */}
      {activeSubView === 'settings' && clusterSettings && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-6 shadow-xs space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Settings className="h-5 w-5 text-indigo-500" aria-hidden="true" />
                  <span>Konfigurace ChronosForge Clusteru & Backup / DR</span>
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Nastavení vyvažování GPU zátěže, PgVector indexu a aktivních video engine providerů.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportBackupSnapshot}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stáhnout Backup/DR Snapshot</span>
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="cf-strategy"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Strategie plánování GPU Clusteru
                </label>
                <select
                  id="cf-strategy"
                  value={clusterSettings.balancingStrategy}
                  onChange={(e) =>
                    void handleUpdateSettings({
                      balancingStrategy: e.target.value as ClusterResourceSchedule['activeBalancingStrategy'],
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value="least_vram_load">Least VRAM Load (Nejvolnější paměť)</option>
                  <option value="priority_sla">Priority SLA (Okamžitý realtime routing)</option>
                  <option value="thermal_aware">Thermal Aware (Chlazení uzlů)</option>
                  <option value="round_robin">Round Robin</option>
                </select>
              </div>

              <div>
                <label
                  htmlFor="cf-pgvector"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  PgVector indexační algoritmus
                </label>
                <select
                  id="cf-pgvector"
                  value={clusterSettings.pgVectorIndexMode}
                  onChange={(e) =>
                    void handleUpdateSettings({
                      pgVectorIndexMode: e.target.value as 'hnsw_cosine' | 'ivfflat',
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value="hnsw_cosine">HNSW Cosine Distance (Nízká latence)</option>
                  <option value="ivfflat">IVFFlat (Paměťově úsporný)</option>
                </select>
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Aktivní Video Engine Provideři
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(clusterSettings.providersEnabled) as VideoProviderType[]).map((prov) => {
                  const enabled = clusterSettings.providersEnabled[prov];
                  return (
                    <label
                      key={prov}
                      className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono cursor-pointer"
                    >
                      <span className="uppercase text-slate-800 dark:text-slate-200">{prov}</span>
                      <input
                        type="checkbox"
                        checked={enabled}
                        onChange={(e) =>
                          void handleUpdateSettings({
                            providersEnabled: {
                              ...clusterSettings.providersEnabled,
                              [prov]: e.target.checked,
                            },
                          })
                        }
                        className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                      />
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 rounded-lg bg-slate-50 dark:bg-[#0E121B] p-4 font-mono text-xs text-slate-700 dark:text-slate-300">
              <div>
                <span className="text-slate-500 block text-[10px]">S3 / MINIO BUCKET</span>
                <strong>{clusterSettings.s3Bucket}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">REDIS STREAMS MAXLEN</span>
                <strong>{clusterSettings.redisStreamMaxLen.toLocaleString('cs-CZ')}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">AUTO OSS FAILOVER</span>
                <button
                  type="button"
                  onClick={() =>
                    void handleUpdateSettings({ autoFailoverToOss: !clusterSettings.autoFailoverToOss })
                  }
                  className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline text-left"
                >
                  {clusterSettings.autoFailoverToOss
                    ? 'Aktivní (Kliknutím vypnout)'
                    : 'Vypnuto (Kliknutím zapnout)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

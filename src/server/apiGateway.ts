import type { Response } from 'express';
import type { WebSocket } from 'ws';
import type {
  GatewayRealtimeEvent,
  GatewayRun,
  GatewayRunStatus,
  GatewayStepLog,
  LanguageCode,
  ModelProbeEntry,
  ModelTier,
  StudioChatMessage,
  StudioProject,
  TraceLogEntry,
  VideoExportFormat,
  VideoFormatId,
  VisualEngineTarget,
  VisualStyleId,
  ChatWsClientCommand,
} from '../types/studio';
import {
  computeRetryBackoffMs,
  GATEWAY_TASK_LABELS,
  GATEWAY_TASK_TYPES,
  recoverStaleGatewayRuns,
  selectRegenerativeFallbackModel,
  shouldRetryUpstreamError,
  upsertGatewayRunIdempotent,
  type NormalizedDispatchRequest,
} from '../utils/gatewayEngine';
import {
  createStableId,
  estimateTraceCostCzk,
} from '../utils/studioEngine';
import {
  autoHealProject,
  isPublicHttpUrl,
  runCriticAudit,
} from '../utils/hardcoreEngines';
import {
  GeminiConfigError,
  generateStudioProject,
  probeGeminiModels,
  runDeepYppAuditWithThinking,
} from './gemini';
import { ingestSmartSource } from './smartIngestor';
import {
  enhanceVisualPromptsAI,
  generateNextEpisodeAI,
  regenerateSingleBlockAI,
  regenerateStoryboardShotsAI,
  regenerateVariantScriptAI,
  runSemanticCriticHealAI,
} from './regenerativeActions';
import {
  compileAiDirectorBlueprintServer,
  generateKeyframeImageServer,
  generateOmniVideoServer,
  generateVeoSpeechAudioServer,
} from './veoOmniService';
import { runStudioChatTurn } from './chatService';
import { transcodeAssetAndUpdate } from './videoTranscoder';
import { loadVaultState, saveVaultState, type VaultState } from './vaultStore';

const wsClients = new Set<WebSocket>();
const sseClients = new Set<Response>();
const cancelledRuns = new Set<string>();

let gatewayWorkerRunning = false;

export function registerWsClient(ws: WebSocket): void {
  wsClients.add(ws);
  ws.on('close', () => {
    wsClients.delete(ws);
  });
  ws.on('error', () => {
    wsClients.delete(ws);
  });
}

export function registerSseClient(res: Response): void {
  sseClients.add(res);
  res.on('close', () => {
    sseClients.delete(res);
  });
}

export function broadcastGatewayEvent(event: GatewayRealtimeEvent): void {
  const json = JSON.stringify(event);

  for (const ws of wsClients) {
    if (ws.readyState === 1 /* OPEN */) {
      try {
        ws.send(json);
      } catch {
        wsClients.delete(ws);
      }
    }
  }

  const sseFrame = `event: ${event.type}\ndata: ${json}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(sseFrame);
    } catch {
      sseClients.delete(res);
    }
  }
}

export function buildInitEvent(batchWorkerRunning: boolean): GatewayRealtimeEvent {
  const state = loadVaultState();
  return {
    type: 'gateway:init',
    runs: state.gatewayRuns.slice(0, 40),
    modelProbes: state.modelProbes,
    batchQueue: state.batchQueue,
    workerRunning: batchWorkerRunning,
    queuePaused: state.queuePaused,
  };
}

export function broadcastVaultUpdated(state: VaultState): void {
  broadcastGatewayEvent({
    type: 'vault:updated',
    projects: state.projects,
    sources: state.sources,
    memory: state.memory,
    usedTodayTokens: state.usedTodayTokens,
  });
}

function appendRunStep(
  runId: string,
  step: Omit<GatewayStepLog, 'timestamp'>,
  patch?: Partial<Pick<GatewayRun, 'progressPct' | 'currentStage' | 'status' | 'effectiveModel' | 'attempt' | 'healCount'>>
): GatewayRun | null {
  const state = loadVaultState();
  const existing = state.gatewayRuns.find((r) => r.id === runId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const fullStep: GatewayStepLog = {
    ...step,
    timestamp: now,
  };
  const updated: GatewayRun = {
    ...existing,
    ...patch,
    steps: [...existing.steps, fullStep].slice(-25),
    updatedAt: now,
  };
  state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, updated);
  saveVaultState(state);

  broadcastGatewayEvent({
    type: 'run:step',
    runId,
    step: fullStep,
    progressPct: updated.progressPct,
    currentStage: updated.currentStage,
    status: updated.status,
  });
  return updated;
}

function updateProjectInVault(state: VaultState, project: StudioProject): void {
  const idx = state.projects.findIndex((p) => p.id === project.id);
  if (idx >= 0) {
    state.projects[idx] = project;
  } else {
    state.projects = [project, ...state.projects];
  }
  state.memory.cache.lastDraftId = project.id;
}

function createTraceForRun(params: {
  projectId: string;
  projectTitle: string;
  modelUsed: string;
  tokensUsed: number;
  latencyMs: number;
  yppScore: number;
  thinkingUsed: boolean;
  status: 'success' | 'error';
  errorMessage?: string;
}): TraceLogEntry {
  const tier: ModelTier =
    params.modelUsed === 'gemini-4-carbon' ||
    params.modelUsed === 'gemini-4-neon' ||
    params.modelUsed === 'gemini-4-argon'
      ? 'lrm'
      : params.modelUsed === 'gemini-3.1-flash-lite'
        ? 'slm'
        : 'llm';
  return {
    id: createStableId('trace'),
    timestamp: new Date().toISOString(),
    projectId: params.projectId,
    projectTitle: params.projectTitle,
    modelUsed: params.modelUsed,
    modelTier: tier,
    thinkingUsed: params.thinkingUsed,
    promptTokens: Math.round(params.tokensUsed * 0.58),
    completionTokens: Math.round(params.tokensUsed * 0.42),
    totalTokens: params.tokensUsed,
    estimatedCostCzk: estimateTraceCostCzk(params.modelUsed, params.tokensUsed),
    latencyMs: params.latencyMs,
    yppScore: params.yppScore,
    status: params.status,
    errorMessage: params.errorMessage,
  };
}

async function deliverWebhook(run: GatewayRun): Promise<'delivered' | 'failed' | 'skipped'> {
  if (!run.webhookUrl || !isPublicHttpUrl(run.webhookUrl)) {
    return 'skipped';
  }
  try {
    const res = await fetch(run.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': 'EDC-VideoNexus-Gateway/1.0',
      },
      body: JSON.stringify({
        runId: run.id,
        taskType: run.taskType,
        status: run.status,
        effectiveModel: run.effectiveModel,
        tokensUsed: run.tokensUsed,
        latencyMs: run.latencyMs,
        projectId: run.projectId,
        result: run.result,
        errorMessage: run.errorMessage,
        timestamp: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok ? 'delivered' : 'failed';
  } catch {
    return 'failed';
  }
}

async function executeRunOnce(run: GatewayRun, activeModel: string): Promise<{
  result: Record<string, unknown>;
  tokensUsed: number;
  projectId?: string;
  projectTitle?: string;
  yppScore?: number;
}> {
  const payload = run.payload;
  const state = loadVaultState();

  let chunkBuffer = '';
  let lastEmitAt = 0;
  let accumulatedPreview = '';
  const handleChunk = (delta: string) => {
    if (cancelledRuns.has(run.id)) return;
    chunkBuffer += delta;
    accumulatedPreview = (accumulatedPreview + delta).slice(-600);
    const now = Date.now();
    if (chunkBuffer.length >= 120 || now - lastEmitAt >= 180) {
      const toSend = chunkBuffer;
      chunkBuffer = '';
      lastEmitAt = now;
      broadcastGatewayEvent({
        type: 'run:chunk',
        runId: run.id,
        delta: toSend,
        preview: accumulatedPreview,
      });
    }
  };

  switch (run.taskType) {
    case 'model_probe': {
      appendRunStep(
        run.id,
        { step: 'Probe modelů', detail: 'Testuji živou odezvu Gemini modelů proti serverovému API klíči…', status: 'info' },
        { progressPct: 40, currentStage: 'Testuji modely Gemini' }
      );
      const probes = await probeGeminiModels();
      const post = loadVaultState();
      post.modelProbes = probes;
      saveVaultState(post);
      broadcastGatewayEvent({ type: 'model:probes', probes });
      const workingCount = probes.filter((p) => p.ok).length;
      return {
        result: { probes, workingCount, totalChecked: probes.length },
        tokensUsed: workingCount * 12,
        projectTitle: '[Gateway] Diagnostika modelů',
        yppScore: 100,
      };
    }

    case 'smart_ingest': {
      const rawInput = String(payload.rawInput ?? '');
      const fileName = typeof payload.fileName === 'string' ? payload.fileName : undefined;
      if (rawInput.trim().length < 3) {
        throw new GeminiConfigError('Chybí rawInput pro Smart-All-to-Video ingest.', 400);
      }
      appendRunStep(
        run.id,
        { step: 'Ingest zdroje', detail: 'Klasifikuji a stahuji vstupní kontext…', status: 'info', modelUsed: activeModel },
        { progressPct: 45, currentStage: 'Analyzuji zdroj' }
      );
      const ingestResult = await ingestSmartSource({ rawInput, fileName });
      const post = loadVaultState();
      post.sources = [ingestResult.sourceItem, ...post.sources.slice(0, 29)];
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { ingested: ingestResult, sources: post.sources },
        tokensUsed: 320,
        projectTitle: `[Ingest] ${ingestResult.title}`,
        yppScore: 100,
      };
    }

    case 'generate_package':
    case 'auto_ship': {
      let ingested = null;
      let activeSources = Array.isArray(payload.sources)
        ? (payload.sources as VaultState['sources'])
        : state.sources;
      let effectiveFormat = (payload.format as VideoFormatId) ?? 'kratky';
      let effectiveStyle = (payload.style as VisualStyleId) ?? 'vystrihovankovy';
      let effectiveTemplate = (payload.templateId as StudioProject['templateId']) ?? 'komercni_makak';
      let effectiveFocus = (payload.focusMode as StudioProject['focusMode']) ?? 'sablony';
      let effectiveTopic = typeof payload.topicPrompt === 'string' ? payload.topicPrompt : '';

      const rawInput = typeof payload.rawInput === 'string' ? payload.rawInput : '';
      if (run.taskType === 'auto_ship' && rawInput.trim().length >= 3) {
        appendRunStep(
          run.id,
          { step: '01 Smart Ingest', detail: 'Zpracovávám surový vstup / URL / repozitář…', status: 'info' },
          { progressPct: 22, currentStage: '01 Smart Ingest' }
        );
        ingested = await ingestSmartSource({
          rawInput,
          fileName: typeof payload.fileName === 'string' ? payload.fileName : undefined,
        });
        const midState = loadVaultState();
        midState.sources = [ingested.sourceItem, ...midState.sources.slice(0, 29)];
        saveVaultState(midState);
        activeSources = [ingested.sourceItem, ...activeSources];
        if (payload.autoRoute !== false) {
          effectiveFormat = ingested.recommendedFormat;
          effectiveStyle = ingested.recommendedStyle;
          effectiveTemplate = ingested.recommendedTemplate;
          effectiveFocus = ingested.recommendedFocusMode;
        }
        if (!effectiveTopic.trim()) {
          effectiveTopic = ingested.suggestedTopic;
        }
      }

      if (cancelledRuns.has(run.id)) throw new Error('CANCELLED');

      appendRunStep(
        run.id,
        { step: '02 Generování & Stream', detail: `Generuji scénář, MadLipz CZ bloky a storyboard (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 50, currentStage: `02 Generování (${activeModel})` }
      );

      const rawProject = await generateStudioProject({
        mode: payload.mode === 'draft' ? 'draft' : 'full',
        language: (payload.language as LanguageCode) ?? 'cs',
        format: effectiveFormat,
        style: effectiveStyle,
        customStylePrompt:
          typeof payload.customStylePrompt === 'string' ? payload.customStylePrompt : undefined,
        templateId: effectiveTemplate,
        focusMode: effectiveFocus,
        topicPrompt: effectiveTopic,
        thinkingMode: Boolean(payload.thinkingMode),
        sources: activeSources,
        episodicHooks: state.memory.episodic.map((e) => e.hookUsed),
        modelOverride: activeModel,
        onChunk: handleChunk,
      });

      appendRunStep(
        run.id,
        { step: '03 Critic QC & Auto-Heal', detail: 'Ověřuji 8 bodů časové osy, hooku a YPP 2025–2027…', status: 'info' },
        { progressPct: 82, currentStage: '03 Critic QC' }
      );

      const criticBefore = runCriticAudit(rawProject);
      const autoHealed = !criticBefore.passed;
      const finalProject = autoHealed ? autoHealProject(rawProject) : rawProject;
      const criticReport = runCriticAudit(finalProject);

      if (autoHealed) {
        appendRunStep(
          run.id,
          { step: 'Auto-Heal', detail: `Opraveny odchylky Critic QC (${criticBefore.checksPassed}/8 → ${criticReport.checksPassed}/8).`, status: 'heal' },
          { progressPct: 92, currentStage: 'Auto-Heal dokončen', healCount: run.healCount + 1 }
        );
      }

      const post = loadVaultState();
      updateProjectInVault(post, finalProject);
      post.usedTodayTokens += finalProject.tokensUsed;
      post.memory.episodic = [
        {
          id: createStableId('ep'),
          series: finalProject.pipelineJson.series_name,
          hookUsed: finalProject.pipelineJson.selected_variant.blocks[0]?.text ?? finalProject.title,
          humorAngle: finalProject.pipelineJson.selected_variant.humor_angle,
          date: new Date().toISOString().slice(0, 10),
        },
        ...post.memory.episodic.slice(0, 19),
      ];
      saveVaultState(post);
      broadcastVaultUpdated(post);

      return {
        result: {
          project: finalProject,
          criticReport,
          autoHealed,
          ingested,
          sources: post.sources,
          usedTodayTokens: post.usedTodayTokens,
          memory: post.memory,
        },
        tokensUsed: finalProject.tokensUsed,
        projectId: finalProject.id,
        projectTitle: finalProject.title,
        yppScore: finalProject.yppAudit.score,
      };
    }

    case 'regenerate_block': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      if (!project) {
        throw new GeminiConfigError('Cílový projekt nebyl v trezoru nalezen.', 404);
      }
      const blockId = Number(payload.blockId) || project.pipelineJson.selected_variant.blocks[0]?.block_id || 1;
      appendRunStep(
        run.id,
        { step: 'Regenerace bloku', detail: `Přepisuju dabingový blok #${blockId} (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 55, currentStage: `Regeneruji blok #${blockId}` }
      );
      const exec = await regenerateSingleBlockAI({
        project,
        blockId,
        instruction: typeof payload.instruction === 'string' ? payload.instruction : undefined,
        modelId: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      updateProjectInVault(post, exec.project);
      post.usedTodayTokens += exec.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { project: exec.project, note: exec.note, blockId },
        tokensUsed: exec.tokensUsed,
        projectId: exec.project.id,
        projectTitle: `[Block #${blockId}] ${exec.project.title}`,
        yppScore: exec.project.yppAudit.score,
      };
    }

    case 'regenerate_shots': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      if (!project) throw new GeminiConfigError('Cílový projekt nebyl nalezen.', 404);
      appendRunStep(
        run.id,
        { step: 'Režie záběrů', detail: `Přerežírovávám storyboard a pohyby kamery (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 55, currentStage: 'Přerežírovávám záběry' }
      );
      const exec = await regenerateStoryboardShotsAI({
        project,
        instruction: typeof payload.instruction === 'string' ? payload.instruction : undefined,
        modelId: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      updateProjectInVault(post, exec.project);
      post.usedTodayTokens += exec.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { project: exec.project, note: exec.note },
        tokensUsed: exec.tokensUsed,
        projectId: exec.project.id,
        projectTitle: `[Kamera] ${exec.project.title}`,
        yppScore: exec.project.yppAudit.score,
      };
    }

    case 'regenerate_variant': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      if (!project) throw new GeminiConfigError('Cílový projekt nebyl nalezen.', 404);
      const humorAngle =
        typeof payload.humorAngle === 'string' && payload.humorAngle.trim()
          ? payload.humorAngle.trim()
          : project.pipelineJson.selected_variant.humor_angle;
      appendRunStep(
        run.id,
        { step: 'Regenerace varianty', detail: `Přepisuju scénář pro úhel „${humorAngle}“ (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 55, currentStage: `Úhel: ${humorAngle}` }
      );
      const exec = await regenerateVariantScriptAI({
        project,
        humorAngle,
        instruction: typeof payload.instruction === 'string' ? payload.instruction : undefined,
        modelId: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      updateProjectInVault(post, exec.project);
      post.usedTodayTokens += exec.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { project: exec.project, note: exec.note },
        tokensUsed: exec.tokensUsed,
        projectId: exec.project.id,
        projectTitle: `[Varianta] ${exec.project.title}`,
        yppScore: exec.project.yppAudit.score,
      };
    }

    case 'enhance_visual_prompts': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      if (!project) throw new GeminiConfigError('Cílový projekt nebyl nalezen.', 404);
      const engine = (payload.engine as VisualEngineTarget) || 'ltx_2_5';
      appendRunStep(
        run.id,
        { step: 'Visual Prompt AI', detail: `Obohacuji filmové prompty pro ${engine} (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 55, currentStage: `Obohacuji prompty (${engine})` }
      );
      const exec = await enhanceVisualPromptsAI({
        project,
        engine,
        modelId: activeModel,
      });
      const post = loadVaultState();
      updateProjectInVault(post, exec.project);
      post.usedTodayTokens += exec.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { project: exec.project, note: exec.note, engine },
        tokensUsed: exec.tokensUsed,
        projectId: exec.project.id,
        projectTitle: `[Visual AI] ${exec.project.title}`,
        yppScore: exec.project.yppAudit.score,
      };
    }

    case 'critic_ai_heal': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      if (!project) throw new GeminiConfigError('Cílový projekt nebyl nalezen.', 404);
      appendRunStep(
        run.id,
        { step: 'Critic AI Heal', detail: `Provádím sémantickou opravu duplicit, hooku a YPP (${activeModel})…`, status: 'heal', modelUsed: activeModel },
        { progressPct: 55, currentStage: 'Sémantická oprava (AI + Critic)', status: 'healing', healCount: run.healCount + 1 }
      );
      const exec = await runSemanticCriticHealAI({
        project,
        extraNotes: Array.isArray(payload.extraNotes) ? (payload.extraNotes as string[]) : undefined,
        modelId: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      updateProjectInVault(post, exec.project);
      post.usedTodayTokens += exec.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: {
          project: exec.project,
          note: exec.note,
          criticReport: runCriticAudit(exec.project),
        },
        tokensUsed: exec.tokensUsed,
        projectId: exec.project.id,
        projectTitle: `[Critic Heal] ${exec.project.title}`,
        yppScore: exec.project.yppAudit.score,
      };
    }

    case 'ypp_deep_audit': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      const pipelineJson = (payload.pipelineJson as StudioProject['pipelineJson']) ?? project?.pipelineJson;
      const style = (payload.style as VisualStyleId) ?? project?.style ?? 'vystrihovankovy';
      const topicPrompt = typeof payload.topicPrompt === 'string' ? payload.topicPrompt : project?.topicPrompt ?? '';
      if (!pipelineJson) {
        throw new GeminiConfigError('Chybí scénář pro YPP audit.', 400);
      }
      appendRunStep(
        run.id,
        { step: 'Deep YPP Audit', detail: `Spouštím hloubkový YPP 2025–2027 audit (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 55, currentStage: `Deep YPP Audit (${activeModel})` }
      );
      const auditResult = await runDeepYppAuditWithThinking({
        pipelineJson,
        style,
        topicPrompt,
        modelOverride: activeModel,
      });
      const post = loadVaultState();
      post.usedTodayTokens += auditResult.tokensUsed;
      saveVaultState(post);
      return {
        result: { deepAudit: auditResult },
        tokensUsed: auditResult.tokensUsed,
        projectId: project?.id,
        projectTitle: `[YPP Audit] ${project?.title ?? topicPrompt.slice(0, 40)}`,
        yppScore: auditResult.recommendedScore,
      };
    }

    case 'next_episode': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const baseProject = state.projects.find((p) => p.id === targetId) ?? state.projects[0];
      if (!baseProject) throw new GeminiConfigError('Nebyl nalezen výchozí projekt pro další díl.', 404);
      appendRunStep(
        run.id,
        { step: 'Další díl série', detail: `Navazuji na „${baseProject.title}“ s anti-repetiční pamětí (${activeModel})…`, status: 'info', modelUsed: activeModel },
        { progressPct: 50, currentStage: 'Generuji pokračování série' }
      );
      const created = await generateNextEpisodeAI({
        baseProject,
        episodicHooks: state.memory.episodic.map((e) => e.hookUsed),
        sources: state.sources,
        directionHint: typeof payload.directionHint === 'string' ? payload.directionHint : undefined,
        modelOverride: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      updateProjectInVault(post, created);
      post.usedTodayTokens += created.tokensUsed;
      post.memory.episodic = [
        {
          id: createStableId('ep'),
          series: created.pipelineJson.series_name,
          hookUsed: created.pipelineJson.selected_variant.blocks[0]?.text ?? created.title,
          humorAngle: created.pipelineJson.selected_variant.humor_angle,
          date: new Date().toISOString().slice(0, 10),
        },
        ...post.memory.episodic.slice(0, 19),
      ];
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { project: created },
        tokensUsed: created.tokensUsed,
        projectId: created.id,
        projectTitle: created.title,
        yppScore: created.yppAudit.score,
      };
    }

    case 'veo_director_blueprint': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      const spec = payload.spec as import('../types/studio').VeoWanVideoSpec | undefined;
      if (!spec || typeof spec.prompt !== 'string') {
        throw new GeminiConfigError('Chybí spec pro AI režii videa.', 400);
      }
      appendRunStep(
        run.id,
        {
          step: 'Veo 3 / Wan 2.2 Režie',
          detail: `Navrhuji pohyby kamery, fyziku a zvukové vrstvy (${activeModel})…`,
          status: 'info',
          modelUsed: activeModel,
        },
        { progressPct: 50, currentStage: `AI Režie (${activeModel})` }
      );
      const blueprint = await compileAiDirectorBlueprintServer({
        spec,
        project,
        modelId: activeModel,
        onChunk: handleChunk,
      });
      const post = loadVaultState();
      post.usedTodayTokens += blueprint.tokensUsed;
      saveVaultState(post);
      return {
        result: { blueprint },
        tokensUsed: blueprint.tokensUsed,
        projectId: project?.id,
        projectTitle: `[Veo/Wan Blueprint] ${project?.title ?? spec.prompt.slice(0, 36)}`,
        yppScore: project?.yppAudit.score ?? 98,
      };
    }

    case 'veo_video_generate':
    case 'veo_video_extend': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId);
      const spec = payload.spec as import('../types/studio').VeoWanVideoSpec | undefined;
      if (!spec) {
        throw new GeminiConfigError('Chybí video specifikace (spec).', 400);
      }
      const normalizedSpec: import('../types/studio').VeoWanVideoSpec =
        run.taskType === 'veo_video_extend' ? { ...spec, mode: 'extend_video' } : spec;
      appendRunStep(
        run.id,
        {
          step: run.taskType === 'veo_video_extend' ? 'Veo Omni Extension' : 'Veo Omni Render',
          detail: `Spouštím Interactions API (gemini-omni-1.2-flash, ${normalizedSpec.durationSec}s @ ${normalizedSpec.resolution})…`,
          status: 'info',
          modelUsed: 'gemini-omni-1.2-flash',
        },
        { progressPct: 45, currentStage: 'Renderuji video v Omni Flash', effectiveModel: 'gemini-omni-1.2-flash' }
      );
      const out = await generateOmniVideoServer({
        spec: normalizedSpec,
        project,
        parentAssetId: typeof payload.parentAssetId === 'string' ? payload.parentAssetId : undefined,
      });
      const post = loadVaultState();
      if (project) {
        const currentProj = post.projects.find((p) => p.id === project.id) ?? project;
        const nextAssets = [out.asset, ...(currentProj.videoAssets ?? [])].slice(0, 20);
        updateProjectInVault(post, {
          ...currentProj,
          updatedAt: new Date().toISOString(),
          videoAssets: nextAssets,
        });
      }
      post.usedTodayTokens += out.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);
      return {
        result: { asset: out.asset, project: project ? post.projects.find((p) => p.id === project.id) : undefined },
        tokensUsed: out.tokensUsed,
        projectId: project?.id,
        projectTitle: `[Veo Omni Video] ${project?.title ?? out.asset.id}`,
        yppScore: project?.yppAudit.score ?? 100,
      };
    }

    case 'veo_keyframe_image': {
      const promptText = String(payload.prompt ?? '').trim();
      const aspectRatio = payload.aspectRatio === '16:9' ? '16:9' : '9:16';
      if (promptText.length < 3) {
        throw new GeminiConfigError('Zadejte popis scény pro vygenerování keyframu.', 400);
      }
      appendRunStep(
        run.id,
        {
          step: 'AI Keyframe Render',
          detail: `Generuji startovní snímek přes gemini-3.1-flash-lite-image (${aspectRatio})…`,
          status: 'info',
          modelUsed: 'gemini-3.1-flash-lite-image',
        },
        { progressPct: 50, currentStage: 'Generuji Keyframe PNG', effectiveModel: 'gemini-3.1-flash-lite-image' }
      );
      const img = await generateKeyframeImageServer({ prompt: promptText, aspectRatio });
      const post = loadVaultState();
      post.usedTodayTokens += img.tokensUsed;
      saveVaultState(post);
      return {
        result: { keyframe: img },
        tokensUsed: img.tokensUsed,
        projectId: run.projectId,
        projectTitle: `[Keyframe] ${promptText.slice(0, 42)}`,
        yppScore: 100,
      };
    }

    case 'veo_tts_audio': {
      const dialogueText = String(payload.dialogueText ?? '').trim();
      const voiceName = (payload.voiceName as import('../types/studio').VeoWanVideoSpec['voiceName']) || 'Puck';
      const actingStyle = String(payload.actingStyle ?? 'český satirický dabing');
      const backchannelTags = Boolean(payload.backchannelTags);
      if (dialogueText.length < 2) {
        throw new GeminiConfigError('Zadejte text dialogu pro TTS dabing.', 400);
      }
      appendRunStep(
        run.id,
        {
          step: 'Veo 3 TTS Dabing',
          detail: `Syntetizuji 24kHz WAV hlasem ${voiceName} (gemini-3.8-flash-lite-tts)…`,
          status: 'info',
          modelUsed: 'gemini-3.8-flash-lite-tts',
        },
        { progressPct: 50, currentStage: `TTS Syntéza (${voiceName})`, effectiveModel: 'gemini-3.8-flash-lite-tts' }
      );
      const tts = await generateVeoSpeechAudioServer({
        dialogueText,
        voiceName,
        actingStyle,
        backchannelTags,
      });
      const post = loadVaultState();
      post.usedTodayTokens += tts.tokensUsed;
      saveVaultState(post);
      return {
        result: { tts },
        tokensUsed: tts.tokensUsed,
        projectId: run.projectId,
        projectTitle: `[TTS ${voiceName}] ${dialogueText.slice(0, 38)}`,
        yppScore: 100,
      };
    }

    case 'studio_chat': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const project = state.projects.find((p) => p.id === targetId) ?? state.projects[0];
      if (!project) {
        throw new GeminiConfigError('Cílový projekt pro ChatOS nebyl nalezen.', 404);
      }
      const userText = String(payload.message ?? '').trim();
      if (userText.length < 1) {
        throw new GeminiConfigError('Zpráva pro ChatOS nesmí být prázdná.', 400);
      }

      const userMsg: StudioChatMessage = {
        id: createStableId('msg'),
        role: 'user',
        content: userText,
        createdAt: new Date().toISOString(),
      };
      const existingHistory = project.chatMessages ?? [];

      appendRunStep(
        run.id,
        {
          step: 'ChatOS Režie',
          detail: `Analyzuji projekt „${project.title.slice(0, 36)}“ a generuji odpověď (${activeModel})…`,
          status: 'info',
          modelUsed: activeModel,
        },
        { progressPct: 45, currentStage: `ChatOS (${activeModel})` }
      );

      const out = await runStudioChatTurn({
        project,
        sources: state.sources,
        userMessage: userText,
        history: existingHistory,
        modelId: activeModel,
        thinkingMode: Boolean(payload.thinkingMode),
        onChunk: handleChunk,
      });

      const post = loadVaultState();
      const postProj = post.projects.find((p) => p.id === project.id) ?? project;
      const nextMessages = [...(postProj.chatMessages ?? []), userMsg, out.assistantMessage].slice(-40);
      const updatedProj: StudioProject = {
        ...postProj,
        updatedAt: new Date().toISOString(),
        chatMessages: nextMessages,
      };
      updateProjectInVault(post, updatedProj);
      post.usedTodayTokens += out.tokensUsed;
      saveVaultState(post);
      broadcastVaultUpdated(post);

      return {
        result: {
          project: updatedProj,
          assistantMessage: out.assistantMessage,
        },
        tokensUsed: out.tokensUsed,
        projectId: updatedProj.id,
        projectTitle: `[ChatOS] ${updatedProj.title}`,
        yppScore: updatedProj.yppAudit.score,
      };
    }

    case 'transcode_video_formats': {
      const targetId = run.projectId || String(payload.projectId ?? '');
      const assetId = String(payload.assetId ?? '').trim();
      const formats = Array.isArray(payload.formats)
        ? (payload.formats as VideoExportFormat[])
        : (['mp4', 'mov', 'gif'] as VideoExportFormat[]);

      const project = state.projects.find((p) => p.id === targetId) ?? state.projects[0];
      if (!project) {
        throw new GeminiConfigError('Projekt pro převod formátu nebyl nalezen.', 404);
      }
      let targetAsset = (project.videoAssets ?? []).find((a) => a.id === assetId) ?? project.videoAssets?.[0];
      if (!targetAsset) {
        throw new GeminiConfigError('Video klip pro transkódování nebyl nalezen.', 404);
      }

      for (const fmt of formats) {
        appendRunStep(
          run.id,
          {
            step: `FFmpeg → ${fmt.toUpperCase()}`,
            detail: `Převádím klip ${targetAsset.id} do formátu ${fmt.toUpperCase()}…`,
            status: 'info',
            modelUsed: 'ffmpeg-local',
          },
          { progressPct: 60, currentStage: `Transkódování ${fmt.toUpperCase()}` }
        );
        targetAsset = await transcodeAssetAndUpdate({
          asset: targetAsset,
          targetFormat: fmt,
        });
      }

      const post = loadVaultState();
      const postProj = post.projects.find((p) => p.id === project.id) ?? project;
      const updatedProj: StudioProject = {
        ...postProj,
        updatedAt: new Date().toISOString(),
        videoAssets: (postProj.videoAssets ?? []).map((a) =>
          a.id === targetAsset!.id ? targetAsset! : a
        ),
      };
      updateProjectInVault(post, updatedProj);
      saveVaultState(post);
      broadcastVaultUpdated(post);

      return {
        result: { asset: targetAsset, project: updatedProj },
        tokensUsed: 0,
        projectId: updatedProj.id,
        projectTitle: `[Export ${formats.join('/').toUpperCase()}] ${updatedProj.title}`,
        yppScore: updatedProj.yppAudit.score,
      };
    }
  }
}

export async function processGatewayQueue(): Promise<void> {
  if (gatewayWorkerRunning) return;
  gatewayWorkerRunning = true;

  try {
    while (true) {
      const state = loadVaultState();
      const next = state.gatewayRuns.find((r) => r.status === 'queued');
      if (!next) break;

      if (cancelledRuns.has(next.id)) {
        cancelledRuns.delete(next.id);
        const cancelled: GatewayRun = {
          ...next,
          status: 'cancelled',
          currentStage: 'Zrušeno před spuštěním',
          updatedAt: new Date().toISOString(),
        };
        state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, cancelled);
        saveVaultState(state);
        broadcastGatewayEvent({ type: 'run:cancelled', run: cancelled });
        continue;
      }

      const runStartedAt = Date.now();
      let activeModel = next.requestedModel || 'gemini-4-hydrogen';
      const attemptedModels = new Set<string>([activeModel]);
      let currentRun: GatewayRun = {
        ...next,
        status: 'running',
        progressPct: 12,
        currentStage: 'Spouštím v Async Gateway',
        effectiveModel: activeModel,
        updatedAt: new Date().toISOString(),
      };
      state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, currentRun);
      saveVaultState(state);
      broadcastGatewayEvent({ type: 'run:updated', run: currentRun });

      let succeeded = false;
      let lastErrorMessage = '';

      for (let attempt = 1; attempt <= next.maxAttempts; attempt++) {
        if (cancelledRuns.has(next.id)) {
          lastErrorMessage = 'Běh byl zrušen uživatelem.';
          break;
        }

        try {
          appendRunStep(
            next.id,
            {
              step: `Pokus ${attempt}/${next.maxAttempts}`,
              detail: `Provádím ${GATEWAY_TASK_LABELS[next.taskType]} s modelem ${activeModel}`,
              status: 'info',
              modelUsed: activeModel,
            },
            { attempt, effectiveModel: activeModel }
          );

          const output = await executeRunOnce(currentRun, activeModel);

          if (cancelledRuns.has(next.id)) {
            lastErrorMessage = 'Běh byl zrušen uživatelem.';
            break;
          }

          const latestState = loadVaultState();
          const latestRun = latestState.gatewayRuns.find((r) => r.id === next.id) ?? currentRun;
          const latencyMs = Date.now() - runStartedAt;
          const webhookStatus = await deliverWebhook({
            ...latestRun,
            status: 'completed',
            effectiveModel: activeModel,
            tokensUsed: output.tokensUsed,
            latencyMs,
            result: output.result,
          });

          const completed: GatewayRun = {
            ...latestRun,
            status: 'completed',
            progressPct: 100,
            currentStage: 'Dokončeno',
            attempt,
            effectiveModel: activeModel,
            projectId: output.projectId ?? latestRun.projectId,
            tokensUsed: output.tokensUsed,
            latencyMs,
            webhookStatus,
            result: output.result,
            errorMessage: undefined,
            updatedAt: new Date().toISOString(),
            steps: [
              ...latestRun.steps,
              {
                step: 'Hotovo',
                detail: `Úspěšně dokončeno (${latencyMs} ms, ${output.tokensUsed} tok.${webhookStatus === 'delivered' ? ', webhook doručen' : ''}).`,
                status: 'done' as const,
                modelUsed: activeModel,
                timestamp: new Date().toISOString(),
              },
            ].slice(-25),
          };

          latestState.gatewayRuns = upsertGatewayRunIdempotent(latestState.gatewayRuns, completed);
          if (next.taskType !== 'model_probe') {
            const trace = createTraceForRun({
              projectId: output.projectId ?? completed.projectId ?? completed.id,
              projectTitle: output.projectTitle ?? completed.label,
              modelUsed: activeModel,
              tokensUsed: output.tokensUsed,
              latencyMs,
              yppScore: output.yppScore ?? 95,
              thinkingUsed: Boolean(next.payload.thinkingMode),
              status: 'success',
            });
            latestState.traceLogs = [trace, ...latestState.traceLogs].slice(0, 100);
          }
          saveVaultState(latestState);
          broadcastGatewayEvent({ type: 'run:completed', run: completed });
          succeeded = true;
          break;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Chyba běhu v API Gateway.';
          const httpStatus = err instanceof GeminiConfigError ? err.status : undefined;
          lastErrorMessage = message;

          // Check regenerative model fallback first (avoid oscillating back to an already-tried model)
          const fallback = selectRegenerativeFallbackModel(
            activeModel,
            message,
            next.allowModelFallback
          );

          if (fallback && !attemptedModels.has(fallback)) {
            const previousModel = activeModel;
            activeModel = fallback;
            attemptedModels.add(fallback);
            const healedRun = appendRunStep(
              next.id,
              {
                step: 'Regenerativní přepnutí modelu',
                detail: `Model ${previousModel} vrátil chybu (${message.slice(0, 90)}). Přepínám na ${fallback} a regeneruji.`,
                status: 'heal',
                modelUsed: fallback,
              },
              {
                status: 'healing',
                effectiveModel: fallback,
                healCount: (currentRun.healCount || 0) + 1,
                currentStage: `Regenerace přes ${fallback}`,
              }
            );
            if (healedRun) currentRun = healedRun;
            continue;
          }

          const canRetry =
            attempt < next.maxAttempts && shouldRetryUpstreamError(message, httpStatus);
          if (canRetry) {
            const delayMs = computeRetryBackoffMs(attempt);
            const retryingRun = appendRunStep(
              next.id,
              {
                step: 'Exponenciální backoff',
                detail: `Přechodná chyba (${message.slice(0, 90)}). Opakuji za ${delayMs} ms…`,
                status: 'warn',
                modelUsed: activeModel,
              },
              {
                status: 'retrying',
                currentStage: `Čekám na opakování (${delayMs} ms)`,
              }
            );
            if (retryingRun) currentRun = retryingRun;
            await new Promise((r) => setTimeout(r, delayMs));
            continue;
          }

          break;
        }
      }

      if (!succeeded) {
        const wasCancelled = cancelledRuns.has(next.id);
        cancelledRuns.delete(next.id);
        const latestState = loadVaultState();
        const latestRun = latestState.gatewayRuns.find((r) => r.id === next.id) ?? currentRun;
        const latencyMs = Date.now() - runStartedAt;
        const terminalStatus: GatewayRunStatus = wasCancelled ? 'cancelled' : 'failed';
        const webhookStatus = await deliverWebhook({
          ...latestRun,
          status: terminalStatus,
          errorMessage: lastErrorMessage,
          latencyMs,
        });

        const failedRun: GatewayRun = {
          ...latestRun,
          status: terminalStatus,
          progressPct: wasCancelled ? latestRun.progressPct : 100,
          currentStage: wasCancelled ? 'Zrušeno' : 'Selhalo',
          effectiveModel: activeModel,
          latencyMs,
          webhookStatus,
          errorMessage: lastErrorMessage,
          updatedAt: new Date().toISOString(),
          steps: [
            ...latestRun.steps,
            {
              step: wasCancelled ? 'Zrušeno' : 'Selhání běhu',
              detail: lastErrorMessage,
              status: 'error' as const,
              modelUsed: activeModel,
              timestamp: new Date().toISOString(),
            },
          ].slice(-25),
        };
        latestState.gatewayRuns = upsertGatewayRunIdempotent(latestState.gatewayRuns, failedRun);
        if (!wasCancelled && next.taskType !== 'model_probe') {
          const errTrace = createTraceForRun({
            projectId: latestRun.projectId ?? latestRun.id,
            projectTitle: `[Gateway Fail] ${latestRun.label}`,
            modelUsed: activeModel,
            tokensUsed: 0,
            latencyMs,
            yppScore: 0,
            thinkingUsed: Boolean(next.payload.thinkingMode),
            status: 'error',
            errorMessage: lastErrorMessage,
          });
          latestState.traceLogs = [errTrace, ...latestState.traceLogs].slice(0, 100);
        }
        saveVaultState(latestState);
        broadcastGatewayEvent({
          type: wasCancelled ? 'run:cancelled' : 'run:failed',
          run: failedRun,
        });
      }
    }
  } finally {
    gatewayWorkerRunning = false;
  }
}

export function enqueueGatewayRun(input: NormalizedDispatchRequest): GatewayRun {
  const now = new Date().toISOString();
  const run: GatewayRun = {
    id: createStableId('gwrun'),
    taskType: input.taskType,
    label: input.label,
    projectId: input.projectId,
    status: 'queued',
    progressPct: 4,
    currentStage: 'Zařazeno do asynchronní fronty',
    attempt: 0,
    maxAttempts: input.maxAttempts,
    healCount: 0,
    allowModelFallback: input.allowModelFallback,
    requestedModel: input.requestedModel,
    effectiveModel: input.requestedModel,
    tokensUsed: 0,
    webhookUrl: input.webhookUrl,
    webhookStatus: input.webhookUrl ? 'pending' : 'skipped',
    steps: [
      {
        step: 'Zařazeno',
        detail: `Úloha „${input.label}“ přijata Gateway (max pokusů: ${input.maxAttempts}, fallback: ${input.allowModelFallback ? 'ano' : 'ne'}).`,
        status: 'info',
        modelUsed: input.requestedModel,
        timestamp: now,
      },
    ],
    payload: input.payload,
    createdAt: now,
    updatedAt: now,
  };

  const state = loadVaultState();
  state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, run);
  saveVaultState(state);
  broadcastGatewayEvent({ type: 'run:queued', run });

  setImmediate(() => {
    void processGatewayQueue();
  });

  return run;
}

export function retryGatewayRun(runId: string): GatewayRun | null {
  const state = loadVaultState();
  const existing = state.gatewayRuns.find((r) => r.id === runId);
  if (!existing) return null;
  if (existing.status === 'running' || existing.status === 'queued') {
    return existing;
  }

  cancelledRuns.delete(runId);
  const now = new Date().toISOString();
  const requeued: GatewayRun = {
    ...existing,
    status: 'queued',
    progressPct: 5,
    currentStage: 'Znovu zařazeno k regeneraci',
    errorMessage: undefined,
    updatedAt: now,
    steps: [
      ...existing.steps,
      {
        step: 'Manuální opakování',
        detail: 'Uživatel znovu spustil běh v API Gateway.',
        status: 'heal' as const,
        timestamp: now,
      },
    ].slice(-25),
  };
  state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, requeued);
  saveVaultState(state);
  broadcastGatewayEvent({ type: 'run:queued', run: requeued });

  setImmediate(() => {
    void processGatewayQueue();
  });
  return requeued;
}

export function cancelGatewayRun(runId: string): GatewayRun | null {
  const state = loadVaultState();
  const existing = state.gatewayRuns.find((r) => r.id === runId);
  if (!existing) return null;

  if (existing.status === 'completed' || existing.status === 'failed' || existing.status === 'cancelled') {
    return existing;
  }

  cancelledRuns.add(runId);
  if (existing.status === 'queued') {
    const cancelled: GatewayRun = {
      ...existing,
      status: 'cancelled',
      currentStage: 'Zrušeno uživatelem',
      updatedAt: new Date().toISOString(),
    };
    state.gatewayRuns = upsertGatewayRunIdempotent(state.gatewayRuns, cancelled);
    saveVaultState(state);
    broadcastGatewayEvent({ type: 'run:cancelled', run: cancelled });
    return cancelled;
  }

  return existing;
}

export function recoverGatewayOnBoot(): void {
  const state = loadVaultState();
  const hasStale = state.gatewayRuns.some(
    (r) => r.status === 'running' || r.status === 'retrying' || r.status === 'healing'
  );
  if (hasStale) {
    state.gatewayRuns = recoverStaleGatewayRuns(state.gatewayRuns);
    saveVaultState(state);
  }
  if (state.gatewayRuns.some((r) => r.status === 'queued')) {
    setImmediate(() => {
      void processGatewayQueue();
    });
  }
}

export function getGatewayCapabilities() {
  const state = loadVaultState();
  return {
    gatewayVersion: '1.0.0',
    architecture: 'Universal Asynchronous Real-Time Regenerative API Gateway',
    transports: {
      websocket: '/ws/gateway',
      sse: '/api/gateway/stream',
      restDispatch: 'POST /api/gateway/dispatch',
      restRuns: 'GET /api/gateway/runs',
      restRunById: 'GET /api/gateway/runs/:id',
      restRetry: 'POST /api/gateway/runs/:id/retry',
      restCancel: 'POST /api/gateway/runs/:id/cancel',
      restModelProbe: 'POST /api/gateway/probe-models',
    },
    supportedTaskTypes: GATEWAY_TASK_TYPES.map((t) => ({
      taskType: t,
      label: GATEWAY_TASK_LABELS[t],
    })),
    resilience: {
      exponentialBackoffRetry: true,
      maxAttemptsRange: [1, 5],
      regenerativeModelFallback: true,
      criticAutoHealPostPass: true,
      ssrfGuardedWebhooks: true,
      serverAuthoritativePersistence: true,
    },
    connectedClients: {
      websocket: wsClients.size,
      sse: sseClients.size,
    },
    workerRunning: gatewayWorkerRunning,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    lastModelProbes: state.modelProbes,
  };
}

const activeChatControllers = new Map<string, { controller: AbortController; requestId: string; projectId: string }>();

function sendWsEvent(ws: WebSocket, event: GatewayRealtimeEvent): void {
  if (ws.readyState === 1 /* OPEN */) {
    try {
      ws.send(JSON.stringify(event));
    } catch {
      wsClients.delete(ws);
    }
  }
}

export async function handleChatWsCommand(
  ws: WebSocket,
  command: ChatWsClientCommand
): Promise<void> {
  if (command.type === 'chat:cancel') {
    for (const [streamId, entry] of activeChatControllers.entries()) {
      if (
        (command.streamId && streamId === command.streamId) ||
        (command.requestId && entry.requestId === command.requestId) ||
        (!command.streamId && !command.requestId)
      ) {
        entry.controller.abort();
      }
    }
    return;
  }

  if (command.type === 'chat:clear') {
    const state = loadVaultState();
    const idx = state.projects.findIndex((p) => p.id === command.projectId);
    if (idx >= 0) {
      state.projects[idx] = {
        ...state.projects[idx],
        updatedAt: new Date().toISOString(),
        chatMessages: [],
      };
      saveVaultState(state);
      broadcastVaultUpdated(state);
    }
    return;
  }

  if (command.type !== 'chat:send') return;

  const userText = String(command.message ?? '').trim();
  const requestId = String(command.requestId || createStableId('creq'));
  const state = loadVaultState();
  const project = state.projects.find((p) => p.id === command.projectId) ?? state.projects[0];

  if (!project) {
    sendWsEvent(ws, {
      type: 'chat:error',
      streamId: 'none',
      requestId,
      projectId: command.projectId,
      error: 'Cílový projekt pro ChatOS nebyl nalezen.',
    });
    return;
  }

  if (userText.length === 0) {
    sendWsEvent(ws, {
      type: 'chat:error',
      streamId: 'none',
      requestId,
      projectId: project.id,
      error: 'Zpráva pro ChatOS nesmí být prázdná.',
    });
    return;
  }

  const streamId = createStableId('chatws');
  const controller = new AbortController();
  activeChatControllers.set(streamId, {
    controller,
    requestId,
    projectId: project.id,
  });

  const activeModel = command.modelId || 'gemini-4-hydrogen';
  const startedAt = new Date().toISOString();
  const userMsg: StudioChatMessage = {
    id: createStableId('msg'),
    role: 'user',
    content: userText,
    createdAt: startedAt,
  };

  const preHistory = project.chatMessages ?? [];
  const projectWithUserMsg: StudioProject = {
    ...project,
    updatedAt: startedAt,
    chatMessages: [...preHistory, userMsg].slice(-40),
  };
  updateProjectInVault(state, projectWithUserMsg);
  saveVaultState(state);
  broadcastVaultUpdated(state);

  sendWsEvent(ws, {
    type: 'chat:started',
    streamId,
    requestId,
    projectId: project.id,
    userMessage: userMsg,
    modelUsed: activeModel,
    startedAt,
  });

  const startedMs = Date.now();
  let accumulated = '';

  try {
    const out = await runStudioChatTurn({
      project,
      sources: state.sources,
      userMessage: userText,
      history: preHistory,
      modelId: activeModel,
      thinkingMode: Boolean(command.thinkingMode),
      signal: controller.signal,
      onChunk: (delta) => {
        if (controller.signal.aborted) return;
        accumulated += delta;
        sendWsEvent(ws, {
          type: 'chat:chunk',
          streamId,
          requestId,
          projectId: project.id,
          delta,
          preview: accumulated,
        });
      },
    });

    if (controller.signal.aborted) {
      sendWsEvent(ws, {
        type: 'chat:cancelled',
        streamId,
        requestId,
        projectId: project.id,
      });
      return;
    }

    const post = loadVaultState();
    const postProj = post.projects.find((p) => p.id === project.id) ?? projectWithUserMsg;
    const baseMsgs = postProj.chatMessages ?? [userMsg];
    const hasUserAlready = baseMsgs.some((m) => m.id === userMsg.id);
    const nextMessages = [
      ...(hasUserAlready ? baseMsgs : [...baseMsgs, userMsg]),
      out.assistantMessage,
    ].slice(-40);

    const updatedProj: StudioProject = {
      ...postProj,
      updatedAt: new Date().toISOString(),
      chatMessages: nextMessages,
    };

    updateProjectInVault(post, updatedProj);
    post.usedTodayTokens += out.tokensUsed;
    const trace = createTraceForRun({
      projectId: updatedProj.id,
      projectTitle: `[ChatOS WS] ${updatedProj.title}`,
      modelUsed: out.modelUsed,
      tokensUsed: out.tokensUsed,
      latencyMs: Date.now() - startedMs,
      yppScore: updatedProj.yppAudit.score,
      thinkingUsed: Boolean(command.thinkingMode),
      status: 'success',
    });
    post.traceLogs = [trace, ...post.traceLogs].slice(0, 100);
    saveVaultState(post);
    broadcastVaultUpdated(post);

    sendWsEvent(ws, {
      type: 'chat:completed',
      streamId,
      requestId,
      projectId: updatedProj.id,
      project: updatedProj,
      assistantMessage: out.assistantMessage,
      tokensUsed: out.tokensUsed,
      modelUsed: out.modelUsed,
      fallbackEngaged: out.fallbackEngaged,
      fallbackReason: out.fallbackReason,
    });
  } catch (err) {
    if (controller.signal.aborted || (err instanceof Error && err.message === 'CHAT_STREAM_CANCELLED')) {
      sendWsEvent(ws, {
        type: 'chat:cancelled',
        streamId,
        requestId,
        projectId: project.id,
      });
      return;
    }
    const message = err instanceof Error ? err.message : 'Real-time ChatOS stream selhal.';
    sendWsEvent(ws, {
      type: 'chat:error',
      streamId,
      requestId,
      projectId: project.id,
      error: message,
    });
  } finally {
    activeChatControllers.delete(streamId);
  }
}

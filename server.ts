import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { WebSocketServer } from 'ws';
import { ensureMediaDir, MEDIA_DIR, saveMediaFile } from './src/server/veoOmniService';
import { transcodeAssetAndUpdate } from './src/server/videoTranscoder';
import {
  GeminiConfigError,
  generateStudioProject,
  getGeminiClient,
  probeGeminiModels,
  resolveSafeThinkingLevel,
  runDeepYppAuditWithThinking,
  type GenerateStudioRequest,
} from './src/server/gemini';
import {
  broadcastGatewayEvent,
  broadcastVaultUpdated,
  buildInitEvent,
  cancelGatewayRun,
  enqueueGatewayRun,
  getGatewayCapabilities,
  handleChatWsCommand,
  recoverGatewayOnBoot,
  registerSseClient,
  registerWsClient,
  retryGatewayRun,
} from './src/server/apiGateway';
import { loadVaultState, saveVaultState } from './src/server/vaultStore';
import { ingestSmartSource } from './src/server/smartIngestor';
import { normalizeGatewayDispatchInput } from './src/utils/gatewayEngine';
import {
  autoHealProject,
  runCriticAudit,
} from './src/utils/hardcoreEngines';
import {
  aggregateTraceMetrics,
  createStableId,
  estimateTraceCostCzk,
  recoverStaleRunningJobs,
  reorderBatchQueueItem,
  selectModelTier,
} from './src/utils/studioEngine';
import {
  CAPABILITY_ROUTING_MATRIX,
  circuitBreaker,
  evaluateModelPerformance,
  generateCustomModelfile,
} from './src/utils/multiModelRouter';
import type {
  BatchJobItem,
  GeneratedVideoAsset,
  SourceItem,
  StudioProject,
  TraceLogEntry,
  VideoExportFormat,
  VideoQualityTier,
} from './src/types/studio';
import { createChronosRouter } from './src/server/chronosGateway';

const PORT = 3000;

let batchWorkerRunning = false;

async function processBatchQueueSequentially(): Promise<void> {
  if (batchWorkerRunning) return;
  batchWorkerRunning = true;

  try {
    while (true) {
      const state = loadVaultState();
      if (state.queuePaused) break;
      const nextIdx = state.batchQueue.findIndex((job) => job.status === 'queued');
      if (nextIdx === -1) break;

      const job = state.batchQueue[nextIdx];
      state.batchQueue[nextIdx] = {
        ...job,
        status: 'running',
        updatedAt: new Date().toISOString(),
      };
      saveVaultState(state);
      broadcastGatewayEvent({
        type: 'batch:updated',
        jobs: state.batchQueue,
        workerRunning: true,
        queuePaused: state.queuePaused,
      });

      // Yield briefly to keep Express event loop responsive between jobs
      await new Promise((resolve) => setTimeout(resolve, 150));

      const startedAt = Date.now();
      try {
        const latestState = loadVaultState();
        const episodicHooks = latestState.memory.episodic.map((e) => e.hookUsed);
        const rawProject = await generateStudioProject({
          mode: job.mode,
          language: job.language,
          format: job.format,
          style: job.style,
          templateId: job.templateId,
          focusMode: job.templateId === 'viral_meme_factory' ? 'madlipz_cz' : 'sablony',
          topicPrompt: job.topicPrompt,
          thinkingMode: job.thinkingMode,
          sources: latestState.sources,
          episodicHooks,
        });
        const criticBefore = runCriticAudit(rawProject);
        const project = criticBefore.passed ? rawProject : autoHealProject(rawProject);

        const latencyMs = Date.now() - startedAt;
        const trace: TraceLogEntry = {
          id: createStableId('trace'),
          timestamp: new Date().toISOString(),
          projectId: project.id,
          projectTitle: project.title,
          modelUsed: project.modelUsed,
          modelTier: project.modelTier,
          thinkingUsed: project.thinkingUsed,
          promptTokens: Math.round(project.tokensUsed * 0.58),
          completionTokens: Math.round(project.tokensUsed * 0.42),
          totalTokens: project.tokensUsed,
          estimatedCostCzk: estimateTraceCostCzk(project.modelUsed, project.tokensUsed),
          latencyMs,
          yppScore: project.yppAudit.score,
          status: 'success',
        };

        const postState = loadVaultState();
        postState.projects = [project, ...postState.projects];
        postState.usedTodayTokens += project.tokensUsed;
        postState.traceLogs = [trace, ...postState.traceLogs].slice(0, 100);
        postState.memory.cache.lastDraftId = project.id;
        postState.memory.episodic = [
          {
            id: createStableId('ep'),
            series: project.pipelineJson.series_name,
            hookUsed: project.pipelineJson.selected_variant.blocks[0]?.text ?? project.title,
            humorAngle: project.pipelineJson.selected_variant.humor_angle,
            date: new Date().toISOString().slice(0, 10),
          },
          ...postState.memory.episodic.slice(0, 19),
        ];

        postState.batchQueue = postState.batchQueue.map((item) =>
          item.id === job.id
            ? {
                ...item,
                status: 'completed',
                resultProjectId: project.id,
                projectId: project.id,
                updatedAt: new Date().toISOString(),
              }
            : item
        );
        saveVaultState(postState);
        broadcastVaultUpdated(postState);
        broadcastGatewayEvent({
          type: 'batch:updated',
          jobs: postState.batchQueue,
          workerRunning: true,
          queuePaused: postState.queuePaused,
        });
      } catch (err) {
        const latencyMs = Date.now() - startedAt;
        const message = err instanceof Error ? err.message : 'Úloha v dávkové frontě selhala.';
        const routing = selectModelTier({
          format: job.format,
          focusMode: 'sablony',
          thinkingMode: job.thinkingMode,
          sourceTokens: 0,
        });

        const errTrace: TraceLogEntry = {
          id: createStableId('trace'),
          timestamp: new Date().toISOString(),
          projectId: job.projectId,
          projectTitle: job.title,
          modelUsed: routing.modelId,
          modelTier: routing.tier,
          thinkingUsed: job.thinkingMode,
          promptTokens: 0,
          completionTokens: 0,
          totalTokens: 0,
          estimatedCostCzk: 0,
          latencyMs,
          yppScore: 0,
          status: 'error',
          errorMessage: message,
        };

        const failState = loadVaultState();
        failState.traceLogs = [errTrace, ...failState.traceLogs].slice(0, 100);
        failState.batchQueue = failState.batchQueue.map((item) =>
          item.id === job.id
            ? {
                ...item,
                status: 'failed',
                errorMessage: message,
                updatedAt: new Date().toISOString(),
              }
            : item
        );
        saveVaultState(failState);
        broadcastGatewayEvent({
          type: 'batch:updated',
          jobs: failState.batchQueue,
          workerRunning: true,
          queuePaused: failState.queuePaused,
        });
      }
    }
  } finally {
    batchWorkerRunning = false;
    const endState = loadVaultState();
    broadcastGatewayEvent({
      type: 'batch:updated',
      jobs: endState.batchQueue,
      workerRunning: false,
      queuePaused: endState.queuePaused,
    });
  }
}

async function startServer() {
  ensureMediaDir();
  const app = express();
  app.use(express.json({ limit: '25mb' }));
  app.use('/api/chronos', createChronosRouter());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    });
  });

  app.get('/api/vault', (_req, res) => {
    const state = loadVaultState();
    res.json(state);
  });

  app.get('/api/traces', (_req, res) => {
    const state = loadVaultState();
    const summary = aggregateTraceMetrics(state.traceLogs);
    res.json({
      traces: state.traceLogs,
      summary,
    });
  });

  app.get('/api/batch', (_req, res) => {
    const state = loadVaultState();
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning,
      queuePaused: state.queuePaused,
    });
  });

  app.post('/api/batch', (req, res) => {
    const body = req.body as {
      ownerId?: string;
      items?: Array<{
        title?: string;
        topicPrompt: string;
        format: BatchJobItem['format'];
        style: BatchJobItem['style'];
        templateId: BatchJobItem['templateId'];
        language: BatchJobItem['language'];
        thinkingMode: boolean;
        mode: BatchJobItem['mode'];
      }>;
    };

    if (!Array.isArray(body.items) || body.items.length === 0) {
      res.status(400).json({ error: 'Zadejte alespoň jednu úlohu do dávkové fronty.' });
      return;
    }

    const state = loadVaultState();
    const now = new Date().toISOString();
    const ownerId = body.ownerId?.trim() || 'local_workspace';

    const newJobs: BatchJobItem[] = body.items
      .filter((item) => item.topicPrompt?.trim().length >= 3)
      .slice(0, 20)
      .map((item) => {
        const cleanTopic = item.topicPrompt.trim();
        return {
          id: createStableId('task'),
          ownerId,
          projectId: createStableId('proj'),
          title: (item.title?.trim() || cleanTopic).slice(0, 120),
          topicPrompt: cleanTopic,
          format: item.format ?? 'kratky',
          style: item.style ?? 'vystrihovankovy',
          templateId: item.templateId ?? 'komercni_makak',
          language: item.language ?? 'cs',
          thinkingMode: Boolean(item.thinkingMode),
          mode: item.mode === 'draft' ? 'draft' : 'full',
          status: 'queued',
          createdAt: now,
          updatedAt: now,
        };
      });

    if (newJobs.length === 0) {
      res.status(400).json({ error: 'Žádná zadaná úloha neměla platné téma (min. 3 znaky).' });
      return;
    }

    state.batchQueue = [...state.batchQueue, ...newJobs];
    saveVaultState(state);

    if (!state.queuePaused) {
      setImmediate(() => {
        void processBatchQueueSequentially();
      });
    }

    res.status(202).json({
      added: newJobs.length,
      jobs: state.batchQueue,
      workerRunning: !state.queuePaused,
      queuePaused: state.queuePaused,
    });
  });

  app.post('/api/batch/pause', (_req, res) => {
    const state = loadVaultState();
    state.queuePaused = true;
    saveVaultState(state);
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning,
      queuePaused: true,
    });
  });

  app.post('/api/batch/resume', (_req, res) => {
    const state = loadVaultState();
    state.queuePaused = false;
    saveVaultState(state);
    const hasQueued = state.batchQueue.some((j) => j.status === 'queued');
    if (hasQueued) {
      setImmediate(() => {
        void processBatchQueueSequentially();
      });
    }
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning || hasQueued,
      queuePaused: false,
    });
  });

  app.post('/api/batch/reorder', (req, res) => {
    const { id, direction } = req.body as { id?: string; direction?: 'up' | 'down' };
    if (!id || (direction !== 'up' && direction !== 'down')) {
      res.status(400).json({ error: 'Chybí ID úlohy nebo směr přesunu (up/down).' });
      return;
    }
    const state = loadVaultState();
    state.batchQueue = reorderBatchQueueItem(state.batchQueue, id, direction);
    saveVaultState(state);
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning,
      queuePaused: state.queuePaused,
    });
  });

  app.post('/api/batch/retry-all', (_req, res) => {
    const state = loadVaultState();
    const now = new Date().toISOString();
    let retried = 0;
    state.batchQueue = state.batchQueue.map((item) => {
      if (item.status === 'failed') {
        retried += 1;
        return { ...item, status: 'queued', errorMessage: undefined, updatedAt: now };
      }
      return item;
    });
    saveVaultState(state);
    if (retried > 0 && !state.queuePaused) {
      setImmediate(() => {
        void processBatchQueueSequentially();
      });
    }
    res.json({
      retried,
      jobs: state.batchQueue,
      workerRunning: !state.queuePaused && retried > 0,
      queuePaused: state.queuePaused,
    });
  });

  app.post('/api/batch/retry/:id', (req, res) => {
    const state = loadVaultState();
    const now = new Date().toISOString();
    state.batchQueue = state.batchQueue.map((item) =>
      item.id === req.params.id
        ? { ...item, status: 'queued', errorMessage: undefined, updatedAt: now }
        : item
    );
    saveVaultState(state);

    if (!state.queuePaused) {
      setImmediate(() => {
        void processBatchQueueSequentially();
      });
    }

    res.json({
      jobs: state.batchQueue,
      workerRunning: !state.queuePaused,
      queuePaused: state.queuePaused,
    });
  });

  app.delete('/api/batch/finished', (_req, res) => {
    const state = loadVaultState();
    state.batchQueue = state.batchQueue.filter(
      (item) => item.status === 'queued' || item.status === 'running'
    );
    saveVaultState(state);
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning,
      queuePaused: state.queuePaused,
    });
  });

  app.delete('/api/batch/:id', (req, res) => {
    const state = loadVaultState();
    state.batchQueue = state.batchQueue.filter((item) => item.id !== req.params.id);
    saveVaultState(state);
    res.json({
      jobs: state.batchQueue,
      workerRunning: batchWorkerRunning,
      queuePaused: state.queuePaused,
    });
  });

  app.post('/api/sources', (req, res) => {
    const state = loadVaultState();
    const body = req.body as {
      title?: string;
      kind?: SourceItem['kind'];
      uriOrSnippet?: string;
      tokenEstimate?: number;
    };

    if (!body.title?.trim() || !body.uriOrSnippet?.trim()) {
      res.status(400).json({ error: 'Název a obsah zdroje jsou povinné.' });
      return;
    }

    const newSource: SourceItem = {
      id: createStableId('src'),
      title: body.title.trim(),
      kind: body.kind ?? 'url',
      uriOrSnippet: body.uriOrSnippet.trim(),
      tokenEstimate:
        body.tokenEstimate ?? Math.max(250, Math.round(body.uriOrSnippet.length * 1.4)),
      selected: true,
      addedAt: new Date().toISOString().slice(0, 10),
    };

    state.sources = [newSource, ...state.sources];
    saveVaultState(state);
    res.status(201).json({ source: newSource, sources: state.sources });
  });

  app.patch('/api/sources/toggle', (req, res) => {
    const state = loadVaultState();
    const { id } = req.body as { id?: string };
    state.sources = state.sources.map((s) =>
      s.id === id ? { ...s, selected: !s.selected } : s
    );
    saveVaultState(state);
    res.json({ sources: state.sources });
  });

  app.delete('/api/sources/:id', (req, res) => {
    const state = loadVaultState();
    state.sources = state.sources.filter((s) => s.id !== req.params.id);
    saveVaultState(state);
    res.json({ sources: state.sources });
  });

  app.post('/api/studio/generate', async (req, res) => {
    const startedAt = Date.now();
    const payload = req.body as GenerateStudioRequest;
    const state = loadVaultState();
    const episodicHooks = state.memory.episodic.map((e) => e.hookUsed);

    try {
      const rawProject = await generateStudioProject({
        ...payload,
        episodicHooks,
      });
      const criticBefore = runCriticAudit(rawProject);
      const autoHealed = !criticBefore.passed;
      const project = autoHealed ? autoHealProject(rawProject) : rawProject;
      const criticReport = runCriticAudit(project);

      const latencyMs = Date.now() - startedAt;
      const trace: TraceLogEntry = {
        id: createStableId('trace'),
        timestamp: new Date().toISOString(),
        projectId: project.id,
        projectTitle: project.title,
        modelUsed: project.modelUsed,
        modelTier: project.modelTier,
        thinkingUsed: project.thinkingUsed,
        promptTokens: Math.round(project.tokensUsed * 0.58),
        completionTokens: Math.round(project.tokensUsed * 0.42),
        totalTokens: project.tokensUsed,
        estimatedCostCzk: estimateTraceCostCzk(project.modelUsed, project.tokensUsed),
        latencyMs,
        yppScore: project.yppAudit.score,
        status: 'success',
      };

      state.projects = [project, ...state.projects];
      state.usedTodayTokens += project.tokensUsed;
      state.traceLogs = [trace, ...state.traceLogs].slice(0, 100);
      state.memory.cache.lastDraftId = project.id;
      state.memory.episodic = [
        {
          id: createStableId('ep'),
          series: project.pipelineJson.series_name,
          hookUsed: project.pipelineJson.selected_variant.blocks[0]?.text ?? project.title,
          humorAngle: project.pipelineJson.selected_variant.humor_angle,
          date: new Date().toISOString().slice(0, 10),
        },
        ...state.memory.episodic.slice(0, 19),
      ];
      saveVaultState(state);

      res.json({
        project,
        criticReport,
        autoHealed,
        usedTodayTokens: state.usedTodayTokens,
        memory: state.memory,
        trace,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const message = err instanceof Error ? err.message : 'Neočekávaná chyba generování.';
      const routing = selectModelTier({
        format: payload.format ?? 'kratky',
        focusMode: payload.focusMode ?? 'sablony',
        thinkingMode: Boolean(payload.thinkingMode),
        sourceTokens: 0,
      });

      const errTrace: TraceLogEntry = {
        id: createStableId('trace'),
        timestamp: new Date().toISOString(),
        projectId: 'failed_run',
        projectTitle: payload.topicPrompt?.slice(0, 60) || 'Neúspěšný běh',
        modelUsed: routing.modelId,
        modelTier: routing.tier,
        thinkingUsed: Boolean(payload.thinkingMode),
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostCzk: 0,
        latencyMs,
        yppScore: 0,
        status: 'error',
        errorMessage: message,
      };
      state.traceLogs = [errTrace, ...state.traceLogs].slice(0, 100);
      saveVaultState(state);

      if (err instanceof GeminiConfigError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/studio/ingest', async (req, res) => {
    const { rawInput, fileName } = req.body as { rawInput?: string; fileName?: string };
    if (!rawInput || rawInput.trim().length < 3) {
      res.status(400).json({ error: 'Zadejte URL, repozitář, text nebo nahrajte soubor k analýze.' });
      return;
    }

    try {
      const result = await ingestSmartSource({ rawInput, fileName });
      const state = loadVaultState();
      state.sources = [result.sourceItem, ...state.sources.slice(0, 29)];
      saveVaultState(state);
      res.json({ result, sources: state.sources });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Smart-All-to-Video ingest selhal.';
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/studio/auto-ship', async (req, res) => {
    const startedAt = Date.now();
    const body = req.body as GenerateStudioRequest & {
      rawInput?: string;
      fileName?: string;
      autoRoute?: boolean;
    };

    const state = loadVaultState();
    const episodicHooks = state.memory.episodic.map((e) => e.hookUsed);
    let ingested = null;
    let activeSources = Array.isArray(body.sources) ? body.sources : state.sources;

    try {
      let effectiveFormat = body.format;
      let effectiveStyle = body.style;
      let effectiveTemplateId = body.templateId;
      let effectiveFocusMode = body.focusMode;
      let effectiveTopic = body.topicPrompt;

      if (body.rawInput && body.rawInput.trim().length >= 3) {
        ingested = await ingestSmartSource({
          rawInput: body.rawInput,
          fileName: body.fileName,
        });
        state.sources = [ingested.sourceItem, ...state.sources.slice(0, 29)];
        activeSources = [ingested.sourceItem, ...activeSources];
        if (body.autoRoute !== false) {
          effectiveFormat = ingested.recommendedFormat;
          effectiveStyle = ingested.recommendedStyle;
          effectiveTemplateId = ingested.recommendedTemplate;
          effectiveFocusMode = ingested.recommendedFocusMode;
        }
        if (!effectiveTopic?.trim()) {
          effectiveTopic = ingested.suggestedTopic;
        }
      }

      const rawProject = await generateStudioProject({
        mode: 'full',
        language: body.language ?? 'cs',
        format: effectiveFormat,
        style: effectiveStyle,
        customStylePrompt: body.customStylePrompt,
        templateId: effectiveTemplateId,
        focusMode: effectiveFocusMode,
        topicPrompt: effectiveTopic,
        thinkingMode: Boolean(body.thinkingMode),
        sources: activeSources,
        episodicHooks,
      });

      const criticInitial = runCriticAudit(rawProject);
      const autoHealed = !criticInitial.passed;
      const project = autoHealed ? autoHealProject(rawProject) : rawProject;
      const criticReport = runCriticAudit(project);

      const latencyMs = Date.now() - startedAt;
      const trace: TraceLogEntry = {
        id: createStableId('trace'),
        timestamp: new Date().toISOString(),
        projectId: project.id,
        projectTitle: `[Auto-Ship] ${project.title}`,
        modelUsed: project.modelUsed,
        modelTier: project.modelTier,
        thinkingUsed: project.thinkingUsed,
        promptTokens: Math.round(project.tokensUsed * 0.58),
        completionTokens: Math.round(project.tokensUsed * 0.42),
        totalTokens: project.tokensUsed,
        estimatedCostCzk: estimateTraceCostCzk(project.modelUsed, project.tokensUsed),
        latencyMs,
        yppScore: project.yppAudit.score,
        status: 'success',
      };

      state.projects = [project, ...state.projects];
      state.usedTodayTokens += project.tokensUsed;
      state.traceLogs = [trace, ...state.traceLogs].slice(0, 100);
      state.memory.cache.lastDraftId = project.id;
      state.memory.episodic = [
        {
          id: createStableId('ep'),
          series: project.pipelineJson.series_name,
          hookUsed: project.pipelineJson.selected_variant.blocks[0]?.text ?? project.title,
          humorAngle: project.pipelineJson.selected_variant.humor_angle,
          date: new Date().toISOString().slice(0, 10),
        },
        ...state.memory.episodic.slice(0, 19),
      ];
      saveVaultState(state);

      res.json({
        project,
        criticReport,
        autoHealed,
        ingested,
        sources: state.sources,
        usedTodayTokens: state.usedTodayTokens,
        memory: state.memory,
        trace,
      });
    } catch (err) {
      const latencyMs = Date.now() - startedAt;
      const message = err instanceof Error ? err.message : 'Auto-Ship selhal.';
      const routing = selectModelTier({
        format: body.format ?? 'kratky',
        focusMode: body.focusMode ?? 'sablony',
        thinkingMode: Boolean(body.thinkingMode),
        sourceTokens: 0,
      });

      const errTrace: TraceLogEntry = {
        id: createStableId('trace'),
        timestamp: new Date().toISOString(),
        projectId: 'failed_autoship',
        projectTitle: `[Auto-Ship] ${(body.topicPrompt || body.rawInput || 'Chyba').slice(0, 50)}`,
        modelUsed: routing.modelId,
        modelTier: routing.tier,
        thinkingUsed: Boolean(body.thinkingMode),
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        estimatedCostCzk: 0,
        latencyMs,
        yppScore: 0,
        status: 'error',
        errorMessage: message,
      };
      state.traceLogs = [errTrace, ...state.traceLogs].slice(0, 100);
      saveVaultState(state);

      if (err instanceof GeminiConfigError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: message });
    }
  });

  app.post('/api/studio/ypp-audit', async (req, res) => {
    try {
      const result = await runDeepYppAuditWithThinking(req.body);
      res.json(result);
    } catch (err) {
      if (err instanceof GeminiConfigError) {
        res.status(err.status).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Chyba při YPP auditu.';
      res.status(500).json({ error: message });
    }
  });

  app.put('/api/vault/projects/:id', (req, res) => {
    const state = loadVaultState();
    const updated = req.body as StudioProject;
    const idx = state.projects.findIndex((p) => p.id === req.params.id);
    if (idx >= 0) {
      state.projects[idx] = updated;
    } else {
      state.projects = [updated, ...state.projects];
    }
    saveVaultState(state);
    res.json({ project: updated, projects: state.projects });
  });

  app.delete('/api/vault/projects/:id', (req, res) => {
    const state = loadVaultState();
    state.projects = state.projects.filter((p) => p.id !== req.params.id);
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.json({ projects: state.projects });
  });

  // --- Runtime 3-Tier Memory Controls ---
  app.post('/api/memory/cache/refresh', (_req, res) => {
    const state = loadVaultState();
    const selectedTokens = state.sources
      .filter((s) => s.selected)
      .reduce((sum, s) => sum + s.tokenEstimate, 0);
    state.memory.cache = {
      activePrefixTokens: selectedTokens,
      discountPercent: selectedTokens >= 4096 ? 95 : 0,
      lastDraftId: state.projects[0]?.id ?? state.memory.cache.lastDraftId,
    };
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.json({ memory: state.memory });
  });

  app.post('/api/memory/episodic', (req, res) => {
    const body = req.body as { series?: string; hookUsed?: string; humorAngle?: string };
    if (!body.hookUsed?.trim()) {
      res.status(400).json({ error: 'Zadejte text hooku pro epizodickou paměť.' });
      return;
    }
    const state = loadVaultState();
    state.memory.episodic = [
      {
        id: createStableId('ep'),
        series: body.series?.trim() || 'Ruční záznam studia',
        hookUsed: body.hookUsed.trim(),
        humorAngle: body.humorAngle?.trim() || 'vlastní pravidlo',
        date: new Date().toISOString().slice(0, 10),
      },
      ...state.memory.episodic.slice(0, 19),
    ];
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.status(201).json({ memory: state.memory });
  });

  app.delete('/api/memory/episodic/:id', (req, res) => {
    const state = loadVaultState();
    state.memory.episodic = state.memory.episodic.filter((e) => e.id !== req.params.id);
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.json({ memory: state.memory });
  });

  app.post('/api/memory/file-vault/snapshot', (req, res) => {
    const { projectId } = req.body as { projectId?: string };
    const state = loadVaultState();
    const project = state.projects.find((p) => p.id === projectId) ?? state.projects[0];
    if (!project) {
      res.status(404).json({ error: 'Žádný projekt pro uložení snímku nebyl nalezen.' });
      return;
    }
    const approxKb = Math.max(4, Math.round(JSON.stringify(project.pipelineJson).length / 1024));
    state.memory.fileVault = [
      {
        id: createStableId('fv'),
        path: `r2://edc-vault/${project.id}_wedikcz.json`,
        kind: 'r2_render',
        sizeLabel: `${approxKb} KB`,
      },
      ...state.memory.fileVault.slice(0, 14),
    ];
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.status(201).json({ memory: state.memory });
  });

  // --- Universal Asynchronous Real-Time Regenerative API Gateway & Multi-Model Router ---
  app.get('/api/models/router-status', (_req, res) => {
    res.json({
      capabilityMatrix: CAPABILITY_ROUTING_MATRIX,
      circuitBreakers: circuitBreaker.getAllStates(),
      activeProviderMode: process.env.GEMINI_API_KEY ? 'gemini_with_resilient_fallback' : 'resilient_local_only',
      hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/models/synthesize-modelfile', (req, res) => {
    const body = req.body as {
      projectId?: string;
      baseModel?: string;
      temperature?: number;
      topP?: number;
    };
    const state = loadVaultState();
    const project = state.projects.find((p) => p.id === body.projectId) ?? state.projects[0];
    if (!project) {
      res.status(404).json({ error: 'Projekt pro syntézu Modelfile nebyl nalezen.' });
      return;
    }
    const spec = generateCustomModelfile({
      project,
      baseModel: body.baseModel,
      temperature: body.temperature,
      topP: body.topP,
    });
    res.json({ spec });
  });

  app.post('/api/models/benchmark', async (req, res) => {
    const body = req.body as { modelId?: string; testPrompt?: string; projectId?: string };
    const modelId = (body.modelId || 'gemini-4-hydrogen').trim();
    const testPrompt =
      (body.testPrompt || 'Ověř JSON strukturu a YPP pravidla pro wedikcz/video scénář.').trim();
    const t0 = Date.now();

    const state = loadVaultState();
    const refProject = state.projects.find((p) => p.id === body.projectId) ?? state.projects[0];

    const fallbackPayload: Record<string, unknown> = {
      title: refProject?.title || 'Lokální testovací epizoda',
      pipeline_json: {
        series_name: refProject?.pipelineJson.series_name || 'EDC VideoNexus',
        selected_variant: {
          blocks: refProject?.pipelineJson.selected_variant.blocks.slice(0, 2) ?? [
            { block_id: 1, role: 'hook', text: 'Hook do 2 sekund pro maximální retenci' },
            { block_id: 2, role: 'punchline', text: 'Smyčkový konec videa' },
          ],
        },
      },
    };

    const benchmarkInstruction = `Vrať pouze validní JSON objekt přesně ve tvaru:
{"title":"Krátký český titulek","pipeline_json":{"series_name":"EDC-VideoNexus","selected_variant":{"blocks":[{"block_id":1,"role":"hook","text":"Krátký 2s hook"},{"block_id":2,"role":"punchline","text":"Pointa"}]}}}`;

    if (modelId.startsWith('gemini-') && process.env.GEMINI_API_KEY?.trim()) {
      try {
        const ai = getGeminiClient();
        const thinkingLevel = resolveSafeThinkingLevel(modelId, false);
        const response = await ai.models.generateContent({
          model: modelId,
          contents: `${benchmarkInstruction}\n\nZadání benchmarku: ${testPrompt}`,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel },
          },
        });
        const latencyMs = Math.max(1, Date.now() - t0);
        let parsedPayload: Record<string, unknown> = {};
        try {
          const raw = (response.text ?? '{}')
            .replace(/^```json\s*/i, '')
            .replace(/```$/i, '')
            .trim();
          parsedPayload = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          parsedPayload = { title: 'Nevalidní JSON odpověď' };
        }
        circuitBreaker.recordSuccess(modelId);
        const result = evaluateModelPerformance({
          modelId,
          testPrompt,
          responsePayload: parsedPayload,
          latencyMs,
          tokensGeneratedOverride: response.usageMetadata?.totalTokenCount,
          mode: 'live_gemini',
          note: `Živá inference přes Google GenAI (${modelId})`,
        });
        res.json({ result });
        return;
      } catch (err) {
        circuitBreaker.recordFailure(modelId, err);
        const latencyMs = Math.max(1, Date.now() - t0);
        const reason = err instanceof Error ? err.message.slice(0, 90) : 'upstream error';
        const result = evaluateModelPerformance({
          modelId,
          testPrompt,
          responsePayload: fallbackPayload,
          latencyMs,
          mode: 'local_resilient',
          note: `Gemini endpoint selhal (${reason}) — změřena lokální záchranná syntéza.`,
        });
        res.json({ result });
        return;
      }
    }

    if (modelId.startsWith('ollama:')) {
      const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
      const ollamaModel = modelId.replace(/^ollama:/, '');
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      try {
        const resp = await fetch(`${baseUrl}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: ollamaModel,
            stream: false,
            format: 'json',
            messages: [
              { role: 'system', content: benchmarkInstruction },
              { role: 'user', content: testPrompt },
            ],
          }),
        });
        clearTimeout(timeoutId);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as {
          message?: { content?: string };
          eval_count?: number;
        };
        const latencyMs = Math.max(1, Date.now() - t0);
        let parsedPayload: Record<string, unknown> = {};
        try {
          parsedPayload = JSON.parse(data.message?.content ?? '{}') as Record<string, unknown>;
        } catch {
          parsedPayload = { title: 'Ollama JSON parse warning' };
        }
        circuitBreaker.recordSuccess(modelId);
        const result = evaluateModelPerformance({
          modelId,
          testPrompt,
          responsePayload: parsedPayload,
          latencyMs,
          tokensGeneratedOverride: data.eval_count,
          mode: 'live_ollama',
          note: `Živá lokální inference přes Ollama (${ollamaModel})`,
        });
        res.json({ result });
        return;
      } catch (err) {
        clearTimeout(timeoutId);
        circuitBreaker.recordFailure(modelId, err);
        const latencyMs = Math.max(1, Date.now() - t0);
        const result = evaluateModelPerformance({
          modelId,
          testPrompt,
          responsePayload: fallbackPayload,
          latencyMs,
          mode: 'local_resilient',
          note: 'Lokální Ollama daemon není spuštěn — změřena EDC deterministická parita.',
        });
        res.json({ result });
        return;
      }
    }

    // Deterministic Local Parity / Unconfigured Cloud Key honest probe (no Math.random())
    const latencyMs = Math.max(1, Date.now() - t0);
    const result = evaluateModelPerformance({
      modelId,
      testPrompt,
      responsePayload: fallbackPayload,
      latencyMs,
      mode: 'local_resilient',
      note:
        modelId.startsWith('gemini-') && !process.env.GEMINI_API_KEY?.trim()
          ? 'GEMINI_API_KEY není nastaven — změřena lokální deterministická parita.'
          : 'Deterministický lokální EDC engine (0 ms síťové latence).',
    });
    res.json({ result });
  });

  app.get('/api/gateway/capabilities', (_req, res) => {
    res.json(getGatewayCapabilities());
  });

  app.get('/api/gateway/stream', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    registerSseClient(res);
    const initEvent = buildInitEvent(batchWorkerRunning);
    res.write(`event: ${initEvent.type}\ndata: ${JSON.stringify(initEvent)}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': keepalive\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
    });
  });

  app.get('/api/gateway/runs', (req, res) => {
    const state = loadVaultState();
    let runs = state.gatewayRuns;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const taskFilter = typeof req.query.taskType === 'string' ? req.query.taskType : '';
    if (statusFilter) runs = runs.filter((r) => r.status === statusFilter);
    if (taskFilter) runs = runs.filter((r) => r.taskType === taskFilter);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 40));
    res.json({ runs: runs.slice(0, limit), total: runs.length });
  });

  app.get('/api/gateway/runs/:id', (req, res) => {
    const state = loadVaultState();
    const run = state.gatewayRuns.find((r) => r.id === req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Běh API Gateway nebyl nalezen.' });
      return;
    }
    res.json({ run });
  });

  const handleDispatchGateway = (req: express.Request, res: express.Response) => {
    const parsed = normalizeGatewayDispatchInput(req.body);
    if (!parsed.ok) {
      res.status(400).json({ error: parsed.error });
      return;
    }
    const run = enqueueGatewayRun(parsed.value);
    res.status(202).json({
      accepted: true,
      run,
      pollUrl: `/api/gateway/runs/${run.id}`,
      streamUrl: '/api/gateway/stream',
      wsPath: '/ws/gateway',
    });
  };

  app.post('/api/gateway/dispatch', handleDispatchGateway);
  app.post('/api/gateway/runs', handleDispatchGateway);

  app.post('/api/gateway/runs/:id/retry', (req, res) => {
    const run = retryGatewayRun(req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Běh k opakování nebyl nalezen.' });
      return;
    }
    res.status(202).json({ accepted: true, run });
  });

  app.post('/api/gateway/runs/:id/cancel', (req, res) => {
    const run = cancelGatewayRun(req.params.id);
    if (!run) {
      res.status(404).json({ error: 'Běh ke zrušení nebyl nalezen.' });
      return;
    }
    res.json({ run });
  });

  app.delete('/api/gateway/runs/finished', (_req, res) => {
    const state = loadVaultState();
    state.gatewayRuns = state.gatewayRuns.filter(
      (r) => r.status === 'queued' || r.status === 'running' || r.status === 'retrying' || r.status === 'healing'
    );
    saveVaultState(state);
    res.json({ runs: state.gatewayRuns });
  });

  app.post('/api/gateway/probe-models', async (_req, res) => {
    try {
      const probes = await probeGeminiModels();
      const state = loadVaultState();
      state.modelProbes = probes;
      saveVaultState(state);
      broadcastGatewayEvent({ type: 'model:probes', probes });
      res.json({
        probes,
        workingCount: probes.filter((p) => p.ok).length,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Test modelů selhal.';
      res.status(500).json({ error: message });
    }
  });

  app.get('/api/media/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename).replace(/[^a-zA-Z0-9._-]/g, '_');
    const targetPath = path.join(MEDIA_DIR, safeName);
    if (!fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Mediální soubor nebyl nalezen.' });
      return;
    }
    const stat = fs.statSync(targetPath);
    if (stat.size === 0) {
      res.status(404).json({ error: 'Mediální soubor je prázdný (0 B).' });
      return;
    }
    const ext = path.extname(safeName).toLowerCase();
    const contentType =
      ext === '.webm'
        ? 'video/webm'
        : ext === '.mp4'
          ? 'video/mp4'
          : ext === '.mov'
            ? 'video/quicktime'
            : ext === '.gif'
              ? 'image/gif'
              : ext === '.png'
                ? 'image/png'
                : ext === '.wav'
                  ? 'audio/wav'
                  : 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.sendFile(targetPath);
  });

  app.post('/api/studio/video-assets', async (req, res) => {
    const body = req.body as {
      projectId?: string;
      asset?: GeneratedVideoAsset;
      mediaBase64?: string;
      fileExt?: string;
      autoTranscodeMp4?: boolean;
    };
    if (!body.asset || !body.asset.id) {
      res.status(400).json({ error: 'Chybí metadata video assetu.' });
      return;
    }

    let finalAsset: GeneratedVideoAsset = { ...body.asset };
    if (body.mediaBase64 && body.mediaBase64.length > 0) {
      const markerIdx = body.mediaBase64.indexOf(';base64,');
      const cleanB64 =
        markerIdx >= 0 ? body.mediaBase64.slice(markerIdx + 8) : body.mediaBase64;
      const buf = Buffer.from(cleanB64, 'base64');
      if (buf.length < 256) {
        res.status(400).json({ error: 'Vyrenderovaný mediální soubor je prázdný nebo neplatný.' });
        return;
      }
      const ext = (body.fileExt || 'webm').replace(/[^a-z0-9]/gi, '') || 'webm';
      const url = saveMediaFile(`${finalAsset.id}.${ext}`, buf);
      finalAsset = {
        ...finalAsset,
        mediaUrl: url,
        sizeBytes: buf.length,
        variants: [
          {
            format: ext === 'mp4' ? 'mp4' : 'webm',
            quality: 'hq',
            mediaUrl: url,
            mimeType: finalAsset.mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm'),
            sizeBytes: buf.length,
            codecLabel: ext === 'mp4' ? 'H.264 + AAC' : 'WebM',
            resolutionLabel: finalAsset.resolution,
            createdAt: new Date().toISOString(),
          },
        ],
      };

      // Automatically transcode WebM captures to universal H.264 MP4 + low-bitrate Draft preview via FFmpeg
      if (ext !== 'mp4' && body.autoTranscodeMp4 !== false) {
        try {
          finalAsset = await transcodeAssetAndUpdate({
            asset: finalAsset,
            targetFormat: 'mp4',
            quality: 'hq',
          });
        } catch (err) {
          console.warn('[video-assets] MP4 auto-transcode fallback to WebM:', err);
        }
      }
      try {
        finalAsset = await transcodeAssetAndUpdate({
          asset: finalAsset,
          targetFormat: 'mp4',
          quality: 'draft',
        });
      } catch (err) {
        console.warn('[video-assets] Draft preview transcode skipped:', err);
      }
    }

    const state = loadVaultState();
    const targetProjectId = body.projectId || finalAsset.projectId;
    const idx = state.projects.findIndex((p) => p.id === targetProjectId);
    let updatedProject: StudioProject | undefined;
    if (idx >= 0) {
      const existing = state.projects[idx];
      const nextAssets = [
        finalAsset,
        ...(existing.videoAssets ?? []).filter((a) => a.id !== finalAsset.id),
      ].slice(0, 20);
      updatedProject = {
        ...existing,
        updatedAt: new Date().toISOString(),
        videoAssets: nextAssets,
      };
      state.projects[idx] = updatedProject;
      saveVaultState(state);
      broadcastVaultUpdated(state);
    }

    res.status(201).json({
      asset: finalAsset,
      project: updatedProject,
    });
  });

  app.post('/api/studio/video-assets/:assetId/transcode', async (req, res) => {
    const assetId = req.params.assetId;
    const body = req.body as {
      projectId?: string;
      format?: VideoExportFormat;
      quality?: VideoQualityTier;
    };
    const format: VideoExportFormat =
      body.format === 'mov' || body.format === 'gif' || body.format === 'webm'
        ? body.format
        : 'mp4';
    const quality: VideoQualityTier = body.quality === 'draft' ? 'draft' : 'hq';

    const state = loadVaultState();
    const projIdx = state.projects.findIndex((p) =>
      body.projectId
        ? p.id === body.projectId
        : (p.videoAssets ?? []).some((a) => a.id === assetId)
    );
    if (projIdx < 0) {
      res.status(404).json({ error: 'Projekt s tímto videoklipem nebyl nalezen.' });
      return;
    }

    const project = state.projects[projIdx];
    const targetAsset = (project.videoAssets ?? []).find((a) => a.id === assetId);
    if (!targetAsset) {
      res.status(404).json({ error: 'Videoklip pro převod nebyl nalezen.' });
      return;
    }

    try {
      const updatedAsset = await transcodeAssetAndUpdate({
        asset: targetAsset,
        targetFormat: format,
        quality,
      });
      const updatedProject: StudioProject = {
        ...project,
        updatedAt: new Date().toISOString(),
        videoAssets: (project.videoAssets ?? []).map((a) =>
          a.id === assetId ? updatedAsset : a
        ),
      };
      state.projects[projIdx] = updatedProject;
      saveVaultState(state);
      broadcastVaultUpdated(state);
      res.json({ asset: updatedAsset, project: updatedProject });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Převod videa přes FFmpeg selhal.';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/studio/projects/:projectId/chat', (req, res) => {
    const state = loadVaultState();
    const idx = state.projects.findIndex((p) => p.id === req.params.projectId);
    if (idx < 0) {
      res.status(404).json({ error: 'Projekt nebyl nalezen.' });
      return;
    }
    const updated: StudioProject = {
      ...state.projects[idx],
      updatedAt: new Date().toISOString(),
      chatMessages: [],
    };
    state.projects[idx] = updated;
    saveVaultState(state);
    broadcastVaultUpdated(state);
    res.json({ project: updated });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/gateway' });
  wss.on('connection', (ws) => {
    registerWsClient(ws);
    try {
      ws.send(JSON.stringify(buildInitEvent(batchWorkerRunning)));
    } catch {
      // Ignore send failure on immediate disconnect
    }
    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          clientTs?: number;
          requestId?: string;
          projectId?: string;
          message?: string;
          modelId?: string;
          thinkingMode?: boolean;
          streamId?: string;
        };
        if (msg.type === 'ping') {
          ws.send(
            JSON.stringify({
              type: 'pong',
              timestamp: new Date().toISOString(),
              clientTs: typeof msg.clientTs === 'number' ? msg.clientTs : undefined,
            })
          );
        } else if (msg.type === 'sync') {
          ws.send(JSON.stringify(buildInitEvent(batchWorkerRunning)));
        } else if (
          msg.type === 'chat:send' ||
          msg.type === 'chat:cancel' ||
          msg.type === 'chat:clear'
        ) {
          void handleChatWsCommand(
            ws,
            msg as import('./src/types/studio').ChatWsClientCommand
          );
        }
      } catch {
        // Ignore malformed client WS frames
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`EDC-VideoNexus server + WS Gateway running on http://localhost:${PORT}`);
    const bootState = loadVaultState();
    const hadStaleRunning = bootState.batchQueue.some((j) => j.status === 'running');
    if (hadStaleRunning) {
      bootState.batchQueue = recoverStaleRunningJobs(bootState.batchQueue);
      saveVaultState(bootState);
    }
    if (!bootState.queuePaused && bootState.batchQueue.some((j) => j.status === 'queued')) {
      setImmediate(() => {
        void processBatchQueueSequentially();
      });
    }
    recoverGatewayOnBoot();
  });
}

startServer();


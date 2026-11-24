import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildUnifiedVideoPrompt,
  compileLtx25PipelinePayload,
  compileWan22ComfyWorkflow,
  computeGatewayHealthMetrics,
  createDefaultVeoWanSpec,
  validateVeoOmniConstraints,
} from './videoDirectorEngine';
import { SEED_PROJECTS } from '../data/seedProjects';
import type { GatewayRun } from '../types/studio';

test('createDefaultVeoWanSpec derives aspectRatio and prompt from active project', () => {
  const project = SEED_PROJECTS[0];
  const spec = createDefaultVeoWanSpec(project);
  assert.ok(spec.prompt.length > 15);
  assert.equal(spec.aspectRatio, project.shots[0].aspectRatio === '16:9' ? '16:9' : '9:16');
  assert.equal(spec.enableNativeAudio, true);
  assert.ok(spec.dialogueText.length > 0);
});

test('validateVeoOmniConstraints enforces Omni Flash duration, keyframe, and ingredient caps', () => {
  const base = createDefaultVeoWanSpec(SEED_PROJECTS[0]);
  assert.equal(validateVeoOmniConstraints(base).valid, true);

  const flfOver = {
    ...base,
    mode: 'first_last_frame' as const,
    durationSec: 12,
    startKeyframeDataUrl: 'data:image/png;base64,AAA',
    endKeyframeDataUrl: 'data:image/png;base64,BBB',
  };
  const flfRes = validateVeoOmniConstraints(flfOver);
  assert.equal(flfRes.valid, false);
  assert.equal(flfRes.clampedDurationSec, 10);

  const tooManyRefs = {
    ...base,
    mode: 'ingredients' as const,
    referenceImageDataUrls: ['1', '2', '3', '4', '5', '6', '7'],
  };
  assert.equal(validateVeoOmniConstraints(tooManyRefs).valid, false);
});

test('buildUnifiedVideoPrompt and Wan 2.2 / LTX 2.5 workflow compilers embed camera, physics & audio', () => {
  const project = SEED_PROJECTS[0];
  const spec = {
    ...createDefaultVeoWanSpec(project),
    cameraMotion: 'orbit_360' as const,
    physicsPreset: 'fluid_aerodynamic' as const,
    lensFocalMm: 85 as const,
    dialogueText: 'Tenhle středník právě zbořil produkci.',
    foleySfxPrompt: 'glass clink, wind rush',
  };

  const compiled = buildUnifiedVideoPrompt(spec, project);
  assert.match(compiled, /360-degree/);
  assert.match(compiled, /85mm lens/);
  assert.match(compiled, /fluid splashes/);
  assert.match(compiled, /glass clink/);
  assert.match(compiled, /Tenhle středník/);

  const wan = compileWan22ComfyWorkflow(spec, project);
  assert.equal(wan.pipeline, 'Wan2.2_MoE_ComfyUI_Graph');
  assert.equal((wan.optimizations as { tea_cache: boolean }).tea_cache, true);
  assert.equal((wan.sampler as { seed: number }).seed, spec.seed);

  const ltx = compileLtx25PipelinePayload(spec, project);
  assert.equal(ltx.engine, 'LTX-2.5-Turbo-Distilled');
  assert.equal(ltx.camera_path, 'orbit_360');
});

test('computeGatewayHealthMetrics calculates per-active-task latency and overall health', () => {
  const now = Date.parse('2026-11-23T12:00:10.000Z');
  const runs: GatewayRun[] = [
    {
      id: 'run_active',
      taskType: 'veo_director_blueprint',
      label: 'Veo AI Režie',
      status: 'running',
      progressPct: 45,
      currentStage: 'Kompiluji záběr',
      attempt: 1,
      maxAttempts: 3,
      healCount: 0,
      allowModelFallback: true,
      requestedModel: 'gemini-4-hydrogen',
      effectiveModel: 'gemini-4-hydrogen',
      tokensUsed: 0,
      steps: [],
      payload: {},
      createdAt: '2026-11-23T12:00:04.000Z',
      updatedAt: '2026-11-23T12:00:08.000Z',
    },
    {
      id: 'run_done',
      taskType: 'model_probe',
      label: 'Probe',
      status: 'completed',
      progressPct: 100,
      currentStage: 'Dokončeno',
      attempt: 1,
      maxAttempts: 2,
      healCount: 1,
      allowModelFallback: true,
      requestedModel: 'gemini-4-carbon',
      effectiveModel: 'gemini-4-hydrogen',
      tokensUsed: 120,
      latencyMs: 2200,
      steps: [],
      payload: {},
      createdAt: '2026-11-23T11:59:00.000Z',
      updatedAt: '2026-11-23T11:59:02.200Z',
    },
  ];

  const metrics = computeGatewayHealthMetrics(runs, [18, 24, 30], 'websocket', now);
  assert.equal(metrics.healthStatus, 'healthy');
  assert.equal(metrics.activeCount, 1);
  assert.equal(metrics.activeTasks[0].elapsedMs, 6000);
  assert.equal(metrics.activeTasks[0].sinceLastStepMs, 2000);
  assert.equal(metrics.completedCount, 1);
  assert.equal(metrics.totalHeals, 1);
  assert.equal(metrics.avgWsPingMs, 24);
  assert.equal(metrics.maxWsPingMs, 30);
  assert.equal(metrics.avgCompletedLatencyMs, 2200);

  const degraded = computeGatewayHealthMetrics(
    [{ ...runs[0], status: 'healing' }],
    [15],
    'websocket',
    now
  );
  assert.equal(degraded.healthStatus, 'degraded');

  const offline = computeGatewayHealthMetrics(runs, [], 'reconnecting', now);
  assert.equal(offline.healthStatus, 'offline');
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  computeRetryBackoffMs,
  normalizeGatewayDispatchInput,
  recoverStaleGatewayRuns,
  selectRegenerativeFallbackModel,
  shouldRetryUpstreamError,
  upsertGatewayRunIdempotent,
} from './gatewayEngine';
import type { GatewayRun } from '../types/studio';

test('normalizeGatewayDispatchInput validates taskType and blocks private webhook URLs', () => {
  const badType = normalizeGatewayDispatchInput({ taskType: 'unknown_op' });
  assert.equal(badType.ok, false);

  const privateHook = normalizeGatewayDispatchInput({
    taskType: 'model_probe',
    webhookUrl: 'http://127.0.0.1:9000/hook',
  });
  assert.equal(privateHook.ok, false);

  const valid = normalizeGatewayDispatchInput({
    taskType: 'regenerate_block',
    projectId: 'proj_makak_01',
    payload: { blockId: 1, instruction: 'Zostři hook' },
    maxAttempts: 4,
    webhookUrl: 'https://example.com/webhook',
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.value.taskType, 'regenerate_block');
    assert.equal(valid.value.maxAttempts, 4);
    assert.equal(valid.value.projectId, 'proj_makak_01');
    assert.equal(valid.value.webhookUrl, 'https://example.com/webhook');
  }
});

test('selectRegenerativeFallbackModel steps down paid or missing models to gemini-4-hydrogen', () => {
  assert.equal(
    selectRegenerativeFallbackModel('gemini-4-carbon', '429 RESOURCE_EXHAUSTED placený API klíč', true),
    'gemini-4-hydrogen'
  );
  assert.equal(
    selectRegenerativeFallbackModel('gemini-4-carbon', '429 RESOURCE_EXHAUSTED', false),
    null
  );
  assert.equal(
    selectRegenerativeFallbackModel('gemini-4-hydrogen', '503 UNAVAILABLE', true),
    'gemini-3.1-flash-lite'
  );
});

test('computeRetryBackoffMs & shouldRetryUpstreamError handle transient vs fatal errors', () => {
  assert.equal(computeRetryBackoffMs(1), 450);
  assert.equal(computeRetryBackoffMs(2), 900);
  assert.equal(computeRetryBackoffMs(10), 4000);
  assert.equal(shouldRetryUpstreamError('timeout', 502), true);
  assert.equal(shouldRetryUpstreamError('PERMISSION_DENIED', 403), false);
});

test('upsertGatewayRunIdempotent prevents duplicates and stale overwrites', () => {
  const baseRun: GatewayRun = {
    id: 'run_1',
    taskType: 'model_probe',
    label: 'Test probe',
    status: 'completed',
    progressPct: 100,
    currentStage: 'Hotovo',
    attempt: 1,
    maxAttempts: 3,
    healCount: 0,
    allowModelFallback: true,
    requestedModel: 'gemini-4-hydrogen',
    tokensUsed: 120,
    steps: [],
    payload: {},
    createdAt: '2026-11-23T10:00:00.000Z',
    updatedAt: '2026-11-23T10:00:05.000Z',
  };

  let list = upsertGatewayRunIdempotent([], baseRun);
  assert.equal(list.length, 1);

  const staleFrame: GatewayRun = {
    ...baseRun,
    status: 'running',
    progressPct: 40,
    updatedAt: '2026-11-23T10:00:02.000Z',
  };
  list = upsertGatewayRunIdempotent(list, staleFrame);
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'completed');
});

test('recoverStaleGatewayRuns requeues interrupted active runs on server boot', () => {
  const runs: GatewayRun[] = [
    {
      id: 'run_stale',
      taskType: 'auto_ship',
      label: 'Auto-Ship',
      status: 'running',
      progressPct: 50,
      currentStage: 'Generuji',
      attempt: 1,
      maxAttempts: 3,
      healCount: 0,
      allowModelFallback: true,
      requestedModel: 'gemini-4-hydrogen',
      tokensUsed: 0,
      steps: [],
      payload: {},
      createdAt: '2026-11-23T10:00:00.000Z',
      updatedAt: '2026-11-23T10:00:01.000Z',
    },
  ];
  const recovered = recoverStaleGatewayRuns(runs, '2026-11-23T10:05:00.000Z');
  assert.equal(recovered[0].status, 'queued');
  assert.equal(recovered[0].steps.length, 1);
  assert.equal(recovered[0].steps[0].status, 'heal');
});

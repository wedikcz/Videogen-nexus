import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMAT_SPECS,
  INITIAL_SOURCES,
  TEMPLATES,
  VISUAL_STYLES,
  aggregateTraceMetrics,
  auditYppCompliance,
  createStableId,
  estimateAiUsage,
  estimateBatchTotals,
  filterBatchJobs,
  filterProjects,
  parseBatchTopicLines,
  recoverStaleRunningJobs,
  reorderBatchQueueItem,
  resolveEffectiveTheme,
  selectModelTier,
  validateWedikczJson,
} from './studioEngine';
import { SEED_PROJECTS } from '../data/seedProjects';
import type { BatchJobItem } from '../types/studio';

test('contains all 4 formats, 10 visual styles, and 6 monetization templates', () => {
  assert.equal(Object.keys(FORMAT_SPECS).length, 4);
  assert.equal(FORMAT_SPECS.kratky.badge, 'Novinka!');
  assert.equal(VISUAL_STYLES.length, 10);
  assert.equal(TEMPLATES.length, 6);
});

test('routes tiered models (SLM / LLM / LRM) and activates cache discount >= 4096 tokens', () => {
  const slmRoute = selectModelTier({
    format: 'kratky',
    focusMode: 'madlipz_cz',
    thinkingMode: false,
    sourceTokens: 500,
  });
  assert.equal(slmRoute.tier, 'slm');
  assert.equal(slmRoute.modelId, 'gemini-3.1-flash-lite');

  const lrmRoute = selectModelTier({
    format: 'large',
    focusMode: 'expertni_panel',
    thinkingMode: true,
    sourceTokens: 5000,
  });
  assert.equal(lrmRoute.tier, 'lrm');
  assert.equal(lrmRoute.modelId, 'gemini-4-carbon');
  assert.equal(lrmRoute.thinkingLevel, 'HIGH');

  const usage = estimateAiUsage({
    format: 'vysvetleni',
    focusMode: 'expertni_panel',
    thinkingMode: false,
    sources: INITIAL_SOURCES,
    usedTodayTokens: 12000,
  });
  assert.equal(usage.cacheDiscountEligible, true);
  assert.ok(usage.expectedTokens > 0);
});

test('audits YPP 2025-2027 compliance and flags banned AI medical/financial claims', () => {
  const cleanProject = SEED_PROJECTS[0];
  const cleanAudit = auditYppCompliance({
    pipelineJson: cleanProject.pipelineJson,
    style: cleanProject.style,
    topicPrompt: cleanProject.topicPrompt,
  });
  assert.ok(cleanAudit.score >= 85);
  assert.equal(cleanAudit.repetitious_risk, 'low');
  assert.equal(cleanAudit.banned_expert_claim_detected, false);

  const riskyAudit = auditYppCompliance({
    pipelineJson: cleanProject.pipelineJson,
    style: 'klasicky',
    topicPrompt: 'AI lékařská diagnóza vašeho kašle a zaručená investiční rada pro kryptoměny',
  });
  assert.equal(riskyAudit.banned_expert_claim_detected, true);
  assert.equal(riskyAudit.policy_2025_inauthentic_check, 'fail');
  assert.ok(riskyAudit.score < 70);
});

test('validates wedikcz/video pipeline JSON structure and detects overlapping blocks', () => {
  const validResult = validateWedikczJson(SEED_PROJECTS[0].pipelineJson);
  assert.equal(validResult.valid, true);
  assert.equal(validResult.errors.length, 0);

  const broken = structuredClone(SEED_PROJECTS[0].pipelineJson);
  broken.selected_variant.blocks[1].start_sec = 0.5;
  const invalidResult = validateWedikczJson(broken);
  assert.equal(invalidResult.valid, false);
  assert.ok(invalidResult.errors.length > 0);
});

test('filters vault projects by search query and template id', () => {
  const makakOnly = filterProjects(SEED_PROJECTS, '', 'komercni_makak');
  assert.equal(makakOnly.length, 1);
  assert.equal(makakOnly[0].id, 'proj_makak_01');

  const searchJezevce = filterProjects(SEED_PROJECTS, 'jezevce', 'all');
  assert.equal(searchJezevce.length, 1);
  assert.equal(searchJezevce[0].templateId, 'vidlacky_pruvodce');
});

test('aggregates backend trace logs into analytics metrics', () => {
  const summary = aggregateTraceMetrics([
    { modelTier: 'llm', totalTokens: 2000, estimatedCostCzk: 0.09, latencyMs: 1200, yppScore: 96, status: 'success' },
    { modelTier: 'lrm', totalTokens: 4000, estimatedCostCzk: 0.96, latencyMs: 3600, yppScore: 92, status: 'success' },
    { modelTier: 'slm', totalTokens: 500, estimatedCostCzk: 0.01, latencyMs: 600, yppScore: 0, status: 'error' },
  ]);
  assert.equal(summary.totalRuns, 3);
  assert.equal(summary.successfulRuns, 2);
  assert.equal(summary.totalTokens, 6500);
  assert.equal(summary.avgYppScore, 94);
  assert.equal(summary.avgLatencyMs, 1800);
  assert.equal(summary.tierBreakdown.lrm.runs, 1);
});

test('parses multi-line batch topics, creates Firestore-safe IDs, and resolves theme preferences', () => {
  const topics = parseBatchTopicLines('  Téma 1 \n\n x \n  Téma 2 dlouhé  ');
  assert.deepEqual(topics, ['Téma 1', 'Téma 2 dlouhé']);

  const id = createStableId('task');
  assert.match(id, /^[a-zA-Z0-9_-]+$/);

  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
});

test('estimates batch totals, reorders queued items, filters statuses, and recovers stale running jobs', () => {
  const estimate = estimateBatchTotals({
    count: 3,
    format: 'kratky',
    focusMode: 'sablony',
    thinkingMode: false,
    sources: INITIAL_SOURCES,
    usedTodayTokens: 0,
  });
  assert.equal(estimate.itemCount, 3);
  assert.ok(estimate.totalExpectedTokens > 0);
  assert.ok(estimate.totalEstimatedCostCzk > 0);

  const baseJob = (id: string, status: BatchJobItem['status']): BatchJobItem => ({
    id,
    ownerId: 'u1',
    projectId: `p_${id}`,
    title: `Úloha ${id}`,
    topicPrompt: `Téma ${id}`,
    format: 'kratky',
    style: 'vystrihovankovy',
    templateId: 'komercni_makak',
    language: 'cs',
    thinkingMode: false,
    mode: 'full',
    status,
    createdAt: '2026-11-20T09:00:00Z',
    updatedAt: '2026-11-20T09:00:00Z',
  });

  const jobs: BatchJobItem[] = [
    baseJob('j1', 'running'),
    baseJob('j2', 'queued'),
    baseJob('j3', 'completed'),
    baseJob('j4', 'queued'),
    baseJob('j5', 'failed'),
  ];

  const reordered = reorderBatchQueueItem(jobs, 'j4', 'up');
  assert.deepEqual(
    reordered.map((j) => j.id),
    ['j1', 'j4', 'j3', 'j2', 'j5']
  );

  // Moving a running job should be a no-op
  assert.deepEqual(
    reorderBatchQueueItem(jobs, 'j1', 'down').map((j) => j.id),
    ['j1', 'j2', 'j3', 'j4', 'j5']
  );

  assert.equal(filterBatchJobs(jobs, 'active').length, 3);
  assert.equal(filterBatchJobs(jobs, 'completed').length, 1);
  assert.equal(filterBatchJobs(jobs, 'failed').length, 1);

  const recovered = recoverStaleRunningJobs(jobs, '2026-11-20T09:45:00Z');
  assert.equal(recovered[0].status, 'queued');
  assert.equal(recovered[0].updatedAt, '2026-11-20T09:45:00Z');
  assert.equal(recovered[2].status, 'completed');
});


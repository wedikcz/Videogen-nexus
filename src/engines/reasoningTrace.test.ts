import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutonomousPipelineTrace,
  auditTraceForAnomalies,
  filterReasoningTraceSteps,
  exportTraceToMarkdown,
} from './reasoningTrace';

test('buildAutonomousPipelineTrace constructs complete 7-stage trace with high-signal steps', () => {
  const trace = buildAutonomousPipelineTrace({
    directive: 'Testovací scéna: Makak Prime v noční Praze 2184',
    dispatchedJob: {
      id: 'job_test_123',
      projectId: 'proj_1',
      taskType: 'generate',
      provider: 'wan2.2',
      prompt: 'Test prompt',
      status: 'processing',
      progressPercent: 10,
      createdAt: new Date().toISOString(),
    },
  });

  assert.equal(trace.steps.length, 7);
  assert.equal(trace.status, 'completed');
  assert.equal(trace.dispatchedJobId, 'job_test_123');
  assert.ok(trace.overallConfidence >= 0.95);

  const roles = trace.steps.map((s) => s.role);
  assert.deepEqual(roles, [
    'world_keeper',
    'character_keeper',
    'writer',
    'storyboarder',
    'camera',
    'consistency_keeper',
    'producer',
  ]);

  // First step checks world canon
  assert.equal(trace.steps[0].toolInvoked, 'query_pgvector_canon');
  assert.ok(trace.steps[0].thought.includes('Aethelgard'));
  assert.ok(trace.steps[0].anchorsVerified?.includes('world_aethelgard'));

  // Last step dispatches inference job
  assert.equal(trace.steps[6].toolInvoked, 'gpu_cluster_dispatch_scheduler');
  assert.ok(trace.steps[6].decision.includes('job_test_123'));
});

test('auditTraceForAnomalies verifies clean trace and detects low confidence / missing tools', () => {
  const cleanTrace = buildAutonomousPipelineTrace({
    directive: 'Clean test',
  });
  const auditClean = auditTraceForAnomalies(cleanTrace);
  assert.equal(auditClean.passed, true);
  assert.equal(auditClean.healthScore, 100);
  assert.equal(auditClean.warnings.length, 0);

  // Mutated trace with low confidence
  const mutatedTrace = {
    ...cleanTrace,
    steps: cleanTrace.steps.map((s, idx) => (idx === 1 ? { ...s, confidence: 0.72 } : s)),
  };
  const auditWarn = auditTraceForAnomalies(mutatedTrace);
  assert.equal(auditWarn.passed, false);
  assert.ok(auditWarn.healthScore < 100);
  assert.ok(auditWarn.warnings.some((w) => w.includes('nízkou míru')));
});

test('filterReasoningTraceSteps filters by text, role and status', () => {
  const trace = buildAutonomousPipelineTrace({
    directive: 'Makak Prime na Karlově mostě',
  });

  const cameraOnly = filterReasoningTraceSteps(trace.steps, { roleFilter: 'camera' });
  assert.equal(cameraOnly.length, 1);
  assert.equal(cameraOnly[0].role, 'camera');

  const searchCanon = filterReasoningTraceSteps(trace.steps, { query: 'canon' });
  assert.ok(searchCanon.length >= 1);

  const nonexistent = filterReasoningTraceSteps(trace.steps, { query: 'xyznonexistent123' });
  assert.equal(nonexistent.length, 0);
});

test('exportTraceToMarkdown formats markdown report with decision details', () => {
  const trace = buildAutonomousPipelineTrace({
    directive: 'Export Markdown Test',
  });
  const md = exportTraceToMarkdown(trace);
  assert.ok(md.includes('# REASONING TRACE REPORT'));
  assert.ok(md.includes(trace.id));
  assert.ok(md.includes('MadLipz Dialogue Scribe'));
  assert.ok(md.includes('query_pgvector_canon'));
});

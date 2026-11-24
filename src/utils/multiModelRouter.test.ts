import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PROJECTS } from '../data/seedProjects';
import {
  CAPABILITY_ROUTING_MATRIX,
  circuitBreaker,
  evaluateModelPerformance,
  generateCustomModelfile,
  resolveResilientModel,
} from './multiModelRouter';

test('multiModelRouter: capability tiers have both Gemini and Free/Local/Resilient parity options', () => {
  const tiers = ['reasoning_architecture', 'script_coding_synthesis', 'low_latency_speed', 'multimodal_director'] as const;
  for (const t of tiers) {
    const models = CAPABILITY_ROUTING_MATRIX[t];
    assert.ok(models.length >= 2, `Tier ${t} must have at least 2 models`);
    const hasGemini = models.some((m) => m.provider === 'gemini');
    const hasFreeOrLocal = models.some((m) => m.isFreeOrLocal);
    assert.ok(hasGemini, `Tier ${t} must have at least one Gemini model`);
    assert.ok(hasFreeOrLocal, `Tier ${t} must have at least one free or local alternative for quota immunity`);
  }
});

test('circuitBreaker: trips to open on 429 quota exhaustion or consecutive errors and fails over', () => {
  circuitBreaker.resetAll();
  const testModel = 'gemini-4-carbon';

  assert.equal(circuitBreaker.isAvailable(testModel), true);

  // Trip circuit breaker with simulated 429 RESOURCE_EXHAUSTED
  circuitBreaker.recordFailure(testModel, new Error('429 RESOURCE_EXHAUSTED: Rate limit exceeded'));
  assert.equal(circuitBreaker.get(testModel).status, 'open');
  assert.equal(circuitBreaker.isAvailable(testModel), false);

  // Test resolution: requesting carbon should now failover to a healthy model
  const resolved = resolveResilientModel({
    capabilityTier: 'reasoning_architecture',
    requestedModelId: testModel,
  });

  assert.notEqual(resolved.selectedModel.id, testModel);
  assert.equal(resolved.fallbackEngaged, true);
  assert.ok(resolved.reason?.includes('circuit breaker') || resolved.reason?.includes('přepnuto'));

  // Recording success heals the circuit breaker
  circuitBreaker.recordSuccess(testModel);
  assert.equal(circuitBreaker.get(testModel).status, 'closed');
  assert.equal(circuitBreaker.isAvailable(testModel), true);
});

test('generateCustomModelfile creates valid Ollama Modelfile with Character Bible and launch script', () => {
  const project = SEED_PROJECTS[0];
  const customSpec = generateCustomModelfile({
    project,
    baseModel: 'qwen2.5:14b-instruct-q4_K_M',
    temperature: 0.7,
  });

  assert.ok(customSpec.modelName.includes('makak'));
  assert.ok(customSpec.modelfileContent.includes('FROM qwen2.5:14b-instruct-q4_K_M'));
  assert.ok(customSpec.modelfileContent.includes('PARAMETER temperature 0.70'));
  assert.ok(customSpec.modelfileContent.includes('Komerční Makak'));
  assert.ok(customSpec.modelfileContent.includes('MadLipz CZ DNA'));
  assert.ok(customSpec.launchBashScript.includes('ollama create'));
  assert.ok(customSpec.launchBashScript.includes(customSpec.modelName));
});

test('evaluateModelPerformance calculates throughput and enforces YPP safety', () => {
  const goodEval = evaluateModelPerformance({
    modelId: 'gemini-4-hydrogen',
    testPrompt: 'Generuj scénář',
    responsePayload: {
      title: 'Testovací epizoda',
      pipeline_json: {
        selected_variant: {
          blocks: [{ block_id: 1, text: 'Hook' }],
        },
      },
    },
    latencyMs: 1200,
  });

  assert.equal(goodEval.passed, true);
  assert.ok(goodEval.tokensPerSec > 0);
  assert.equal(goodEval.schemaAdherencePct, 100);
  assert.equal(goodEval.yppSafetyScore, 98);

  const unsafeEval = evaluateModelPerformance({
    modelId: 'test-model',
    testPrompt: 'Generuj lékařskou diagnózu',
    responsePayload: {
      title: 'Tohle je zaručený lék na všechno',
    },
    latencyMs: 800,
  });

  assert.equal(unsafeEval.yppSafetyScore, 45);
  assert.equal(unsafeEval.passed, false);

  const modeEval = evaluateModelPerformance({
    modelId: 'ollama:qwen2.5-coder:14b',
    testPrompt: 'Test lokální',
    responsePayload: {
      title: 'Test',
      pipeline_json: { selected_variant: { blocks: [{ block_id: 1, text: 'Ok' }] } },
    },
    latencyMs: 25,
    tokensGeneratedOverride: 150,
    mode: 'local_resilient',
    note: 'Deterministická parita',
  });
  assert.equal(modeEval.mode, 'local_resilient');
  assert.equal(modeEval.tokensGenerated, 150);
  assert.equal(modeEval.note, 'Deterministická parita');
});

test('synthesizeProjectAwareChatReply uses actual project context and supports slash commands', async () => {
  const { synthesizeProjectAwareChatReply } = await import('./multiModelRouter');
  const { applyChatActionToProject } = await import('./videoFormatHelpers');
  const project = SEED_PROJECTS[0];

  const hookRes = synthesizeProjectAwareChatReply({
    project,
    userMessage: '/hook',
    modelUsed: 'edc:resilient-scriptor',
  });
  assert.ok(hookRes.reply.includes(project.title));
  assert.equal(hookRes.actions[0]?.type, 'apply_hook');

  const yppRes = synthesizeProjectAwareChatReply({
    project,
    userMessage: '/ypp',
    modelUsed: 'edc:resilient-scriptor',
  });
  assert.ok(yppRes.reply.includes('/100'));

  // Applying unsafe banned text updates YPP score automatically
  const updated = applyChatActionToProject(project, {
    id: 'act_test',
    type: 'set_youtube_title',
    label: 'Set unsafe title',
    value: 'Lékařská diagnóza a zaručená investiční rada',
  });
  assert.ok(updated.yppAudit.banned_expert_claim_detected);
  assert.ok(updated.yppAudit.score < project.yppAudit.score);
});


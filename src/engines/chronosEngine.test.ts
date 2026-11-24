import test from 'node:test';
import assert from 'node:assert/strict';
import {
  auditCharacterAndWorldConsistency,
  compileChronosPrompt,
  scheduleGpuWorker,
  scoreChronosPrompt,
  syncChronosToStudioProject,
} from './chronosEngine';
import {
  CHRONOS_SEED_CHARACTERS,
  CHRONOS_SEED_GPU_WORKERS,
  CHRONOS_SEED_STORIES,
  CHRONOS_SEED_WORLDS,
} from '../data/chronosSeed';
import { SEED_PROJECTS } from '../data/seedProjects';

test('compileChronosPrompt injects world physics, character seed, location, and props', () => {
  const world = CHRONOS_SEED_WORLDS[0];
  const char = CHRONOS_SEED_CHARACTERS[0];
  const res = compileChronosPrompt({
    basePrompt: 'Makak Prime audits an AI agent live on stage',
    provider: 'wan2.2',
    world,
    location: world.locations[0],
    characters: [char],
    objects: world.objects,
    cameraMotion: 'arc_orbit',
    focalLengthMm: 35,
    aspectRatio: '9:16',
  });

  assert.equal(res.resolvedSeed, char.appearance.seedAnchor);
  assert.ok(res.compiledPrompt.includes('CHARACTER_ANCHOR'));
  assert.ok(res.compiledPrompt.includes(world.locations[0].name));
  assert.ok(res.compiledPrompt.includes('PROP_LOCK'));
  assert.ok(res.injectedAnchors.length >= 4);
});

test('scoreChronosPrompt rewards optical parameters and flags banned YPP claims', () => {
  const strong = scoreChronosPrompt({
    prompt: 'Makak Prime 35mm Arri Alexa dolly_in volumetric 2700K lamp',
    negativePrompt: 'blurry, watermark, extra limbs',
    world: CHRONOS_SEED_WORLDS[0],
    characters: [CHRONOS_SEED_CHARACTERS[0]],
  });
  assert.ok(strong.overallScore >= 90);
  assert.equal(strong.yppPolicySafety, 100);

  const risky = scoreChronosPrompt({
    prompt: 'Get rich overnight with this guaranteed cure',
  });
  assert.equal(risky.yppPolicySafety, 42);
});

test('scheduleGpuWorker selects highest-free-VRAM worker and performs OSS failover when provider disabled', () => {
  const scheduled = scheduleGpuWorker({
    workers: CHRONOS_SEED_GPU_WORKERS,
    provider: 'flux',
    strategy: 'least_vram_load',
    providersEnabled: {
      'wan2.2': true,
      hunyuan: true,
      cogvideox: true,
      comfyui: true,
      flux: false,
      chronos_model: true,
    },
    autoFailoverToOss: true,
  });

  assert.equal(scheduled.resolvedProvider, 'wan2.2');
  assert.ok(scheduled.failoverNote && scheduled.failoverNote.includes('failover'));
  assert.ok(scheduled.worker.id.length > 0);
});

test('auditCharacterAndWorldConsistency warns on seed drift and missing character anchor', () => {
  const audit = auditCharacterAndWorldConsistency({
    prompt: 'Random character walking outside',
    world: CHRONOS_SEED_WORLDS[0],
    characters: [CHRONOS_SEED_CHARACTERS[0]],
    seed: 12345,
  });
  assert.equal(audit.passed, false);
  assert.ok(audit.warnings.length >= 2);
  assert.ok(audit.score < 90);
});

test('syncChronosToStudioProject maps Chronos shots and rendered MP4+Draft asset to StudioProject', () => {
  const synced = syncChronosToStudioProject({
    studioProject: SEED_PROJECTS[0],
    story: CHRONOS_SEED_STORIES[0],
    world: CHRONOS_SEED_WORLDS[0],
    renderedVideoUrl: '/api/media/cf_test.mp4',
    renderedDraftUrl: '/api/media/cf_test_draft.mp4',
    renderedPrompt: 'Test prompt',
    provider: 'wan2.2',
  });

  assert.ok(synced.shots.length >= 2);
  assert.equal(synced.videoAssets?.[0].mediaUrl, '/api/media/cf_test.mp4');
  assert.equal(synced.videoAssets?.[0].variants?.length, 2);
});

test('WorldMemoryEngine preserves canon locks and semantic vectors across exportSnapshot round-trip', async () => {
  const { createInitialWorldMemoryEngine, WorldMemoryEngine } = await import('./worldMemory');
  const original = createInitialWorldMemoryEngine({
    worlds: CHRONOS_SEED_WORLDS,
    characters: CHRONOS_SEED_CHARACTERS,
    stories: CHRONOS_SEED_STORIES,
    studioProjects: SEED_PROJECTS,
  });

  const custom = original.upsertMemory({
    entityType: 'lore',
    entityId: 'lore_persist_check',
    title: 'Perzistence Aethelgardu',
    content: 'Každý snapshot světové paměti přežije restart serveru.',
    canonLocked: true,
    tags: ['persistence', 'canon'],
  });

  const snapshot = original.exportSnapshot();
  const restored = new WorldMemoryEngine(snapshot);
  const found = restored.getEntry(custom.id);
  assert.ok(found);
  assert.equal(found.canonLocked, true);

  const hits = restored.semanticSearch('snapshot světové paměti restart', { limit: 3 });
  assert.ok(hits.some((h) => h.entry.id === custom.id));
});


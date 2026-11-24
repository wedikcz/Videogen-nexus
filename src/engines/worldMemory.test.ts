import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WorldMemoryEngine,
  cosineSimilarity,
  createInitialWorldMemoryEngine,
  generateSemanticVector,
  tokenizeForEmbedding,
} from './worldMemory';
import {
  CHRONOS_SEED_CHARACTERS,
  CHRONOS_SEED_STORIES,
  CHRONOS_SEED_WORLDS,
} from '../data/chronosSeed';
import { SEED_PROJECTS } from '../data/seedProjects';
import type { StudioProject } from '../types/studio';

describe('WorldMemoryEngine semantic vector & embedding utilities', () => {
  it('generates unit L2-normalized vectors deterministically and handles empty strings', () => {
    const empty = generateSemanticVector('   ');
    assert.equal(empty.length, 256);
    assert.ok(empty.every((v) => v === 0));

    const v1 = generateSemanticVector('Žlutá stolní lampička 2700K na dubovém stole');
    const v2 = generateSemanticVector('Žlutá stolní lampička 2700K na dubovém stole');
    assert.deepEqual(v1, v2);

    const norm = Math.sqrt(v1.reduce((acc, n) => acc + n * n, 0));
    assert.ok(Math.abs(norm - 1) < 0.01, `Expected unit norm near 1, got ${norm}`);
  });

  it('preserves high cosine similarity across Czech diacritics and inflections', () => {
    const tokens = tokenizeForEmbedding('Žlutá lampička');
    assert.ok(tokens.includes('zluta'));
    assert.ok(tokens.includes('lampicka'));

    const q = generateSemanticVector('žlutá lampička');
    const target = generateSemanticVector('scéna se žlutou lampičkou a teplým světlem');
    const unrelated = generateSemanticVector('kvantová fyzika protonů ve vesmíru');

    const simRelated = cosineSimilarity(q, target);
    const simUnrelated = cosineSimilarity(q, unrelated);
    assert.ok(
      simRelated > simUnrelated && simRelated > 0.25,
      `Expected related (${simRelated}) > unrelated (${simUnrelated})`
    );
  });
});

describe('WorldMemoryEngine CRUD, evolution, consolidation & conflict detection', () => {
  it('supports upsert, semantic search ranking, evolution, and canon lock toggling', () => {
    const engine = new WorldMemoryEngine();

    const lamp = engine.upsertMemory({
      id: 'mem_lamp',
      entityType: 'object_prop',
      entityId: 'obj_yellow_desk_lamp',
      title: 'Žlutá stolní lampička',
      content: 'Teplé světlo 2700K na dřevěném stole v pracovně Makaka.',
      canonLocked: true,
      tags: ['lampička', '2700K', 'makak'],
      importanceWeight: 0.9,
    });

    engine.upsertMemory({
      id: 'mem_rain',
      entityType: 'lore',
      entityId: 'lore_rain',
      title: 'Déšť nad Žižkovem',
      content: 'Kyselý déšť v noci odráží neonové poutače.',
      canonLocked: false,
      tags: ['déšť', 'neon'],
      importanceWeight: 0.7,
    });

    assert.equal(engine.listEntries('all').length, 2);
    assert.equal(engine.listEntries('object_prop').length, 1);

    const search = engine.semanticSearch('žlutou lampičkou', { limit: 2 });
    assert.ok(search.length >= 1);
    assert.equal(search[0].entry.id, lamp.id);

    const evolved = engine.evolveMemory(lamp.id, 'Potvrzeno v záběru #2', 0.05, 'Odlesk v brýlích.');
    assert.ok(evolved);
    assert.equal(evolved.importanceWeight, 0.95);
    assert.equal(evolved.evolutionHistory.length, 2);
    assert.ok(evolved.content.includes('Odlesk v brýlích.'));

    const unlocked = engine.toggleCanonLock(lamp.id);
    assert.equal(unlocked?.canonLocked, false);
    assert.equal(unlocked?.decayRate, 0.02);

    const relocked = engine.toggleCanonLock(lamp.id);
    assert.equal(relocked?.canonLocked, true);
    assert.equal(relocked?.decayRate, 0.005);
  });

  it('consolidates duplicate non-locked entries while keeping canonLocked anchor', () => {
    const engine = new WorldMemoryEngine();
    engine.upsertMemory({
      id: 'locked_anchor',
      entityType: 'character',
      entityId: 'char_makak_prime',
      title: 'Makak Prime kotva',
      content: 'Sako antracitové barvy, kulaté drátěné brýle a hrnek PROD.',
      canonLocked: true,
      importanceWeight: 0.85,
    });
    engine.upsertMemory({
      id: 'dup_unlocked',
      entityType: 'character',
      entityId: 'char_makak_dup',
      title: 'Makak Prime kotva',
      content: 'Sako antracitové barvy, kulaté drátěné brýle a hrnek PROD.',
      canonLocked: false,
      importanceWeight: 0.99,
      tags: ['extra-tag'],
    });

    const report = engine.consolidateMemories(0.85);
    assert.equal(report.mergedCount, 1);
    assert.equal(report.retainedCount, 1);
    const kept = engine.getEntry('locked_anchor');
    assert.ok(kept);
    assert.ok(kept.tags.includes('extra-tag'));
    assert.equal(engine.getEntry('dup_unlocked'), undefined);
  });

  it('ingests Chronos domain + StudioProjects and detects narrative continuity conflicts', () => {
    const engine = createInitialWorldMemoryEngine({
      worlds: CHRONOS_SEED_WORLDS,
      characters: CHRONOS_SEED_CHARACTERS,
      stories: CHRONOS_SEED_STORIES,
      studioProjects: SEED_PROJECTS,
    });

    assert.ok(engine.listEntries('all').length >= 9);
    assert.ok(engine.listEntries('character').length >= 2);
    for (const entry of engine.listEntries('all')) {
      assert.equal(new Set(entry.tags).size, entry.tags.length, `Duplicate tags found in ${entry.id}`);
    }

    const brokenProject: StudioProject = {
      ...structuredClone(SEED_PROJECTS[0]),
      templateId: 'komercni_makak',
      format: 'kratky',
      shots: [
        {
          shotNumber: 1,
          timecode: '0:00-0:03',
          framing: 'Close-Up',
          cameraMovement: 'static',
          aspectRatio: '9:16',
          visualPrompt: 'Antropomorfní makak sedí v prázdné bílé laboratoři bez rekvizit.',
          prosodyMarkup: 'suchý tón',
          sfxLayer: 'ticho',
        },
        {
          shotNumber: 2,
          timecode: '0:03-0:08',
          framing: 'Wide',
          cameraMovement: 'drone_flythrough',
          aspectRatio: '9:16',
          visualPrompt: 'Zasněžený vrchol Everestu pod polární září bez postav a nábytku.',
          prosodyMarkup: 'rychlý spád',
          sfxLayer: 'vítr',
        },
      ],
    };
    brokenProject.pipelineJson.selected_variant.blocks[0].text =
      'Toto je extrémně dlouhá úvodní věta schválně přesahující limit sto třicet pět znaků, aby simulovala chybu synchronizace českého dabingu na rty v úvodních dvou sekundách krátkého videa.';

    const conflicts = engine.detectContinuityConflicts(brokenProject);
    const ids = conflicts.map((c) => c.id);
    assert.ok(ids.includes('conflict_missing_lamp_anchor'));
    assert.ok(ids.includes('conflict_shorts_loop_drift'));
    assert.ok(ids.includes('conflict_hook_too_long'));
  });
});

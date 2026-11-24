import test from 'node:test';
import assert from 'node:assert/strict';
import { CHRONOS_SEED_CHARACTERS, CHRONOS_SEED_STORIES, CHRONOS_SEED_WORLDS } from '../data/chronosSeed';
import { SEED_PROJECTS } from '../data/seedProjects';
import { createInitialWorldMemoryEngine } from './worldMemory';
import { buildWorldMemoryGraph } from './worldMemoryGraph';

test('buildWorldMemoryGraph constructs categorized nodes and vector-similarity edges cleanly', () => {
  const engine = createInitialWorldMemoryEngine({
    worlds: CHRONOS_SEED_WORLDS,
    characters: CHRONOS_SEED_CHARACTERS,
    stories: CHRONOS_SEED_STORIES,
    studioProjects: SEED_PROJECTS,
  });
  const entries = engine.listEntries('all');

  const graph = buildWorldMemoryGraph({
    entries,
    characters: CHRONOS_SEED_CHARACTERS,
    worlds: CHRONOS_SEED_WORLDS,
    activeProject: SEED_PROJECTS[0],
    minSimilarity: 0.14,
  });

  assert.ok(graph.nodes.length >= 6, 'Should include character, lore, prop, and narrative nodes');
  assert.ok(graph.stats.characterNodes >= 2, 'Should include character trait nodes');
  assert.ok(graph.stats.loreNodes >= 2, 'Should include location/world lore nodes');
  assert.ok(graph.stats.narrativeNodes >= 2, 'Should include narrative history nodes');
  assert.ok(graph.edges.length >= 1, 'Should link related entries via vector cosine similarity');

  const makakNode = graph.nodes.find((n) => n.entityId === 'char_makak_prime');
  assert.ok(makakNode, 'Should expose Makak Prime node');
  assert.ok(makakNode.traits.length > 0, 'Character node should extract character traits');

  // Verify deterministic coordinates within bounds
  for (const node of graph.nodes) {
    assert.ok(node.x >= 70 && node.x <= 890);
    assert.ok(node.y >= 60 && node.y <= 500);
  }
});

test('buildWorldMemoryGraph respects category filtering and similarity threshold', () => {
  const engine = createInitialWorldMemoryEngine({
    worlds: CHRONOS_SEED_WORLDS,
    characters: CHRONOS_SEED_CHARACTERS,
    stories: CHRONOS_SEED_STORIES,
  });
  const entries = engine.listEntries('all');

  const loreOnly = buildWorldMemoryGraph({
    entries,
    categoryFilter: 'lore',
    minSimilarity: 0.55,
  });

  assert.ok(loreOnly.nodes.every((n) => n.category === 'lore'));
  assert.ok(loreOnly.edges.every((e) => e.similarity >= 0.55 || e.kind === 'shared_tag'));
});

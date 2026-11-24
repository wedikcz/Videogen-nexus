import { cosineSimilarity, type MemoryEntityType, type WorldMemoryEntry } from './worldMemory';
import type { ChronosCharacter, WorldModel } from '../types/chronos';
import type { StudioProject } from '../types/studio';

export type MemoryGraphCategory = 'character' | 'lore' | 'object_prop' | 'narrative_history';

export interface MemoryGraphNode {
  id: string;
  entryId: string;
  entityId: string;
  entityType: MemoryEntityType;
  category: MemoryGraphCategory;
  title: string;
  summary: string;
  x: number;
  y: number;
  radius: number;
  canonLocked: boolean;
  importanceWeight: number;
  tags: string[];
  traits: string[];
  locationRefs: string[];
  evolutionHistory: WorldMemoryEntry['evolutionHistory'];
  vectorSample: number[];
  degree: number;
}

export interface MemoryGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  similarity: number;
  kind: 'vector_similarity' | 'canon_anchor' | 'narrative_flow' | 'shared_tag';
  label: string;
}

export interface WorldMemoryGraphData {
  nodes: MemoryGraphNode[];
  edges: MemoryGraphEdge[];
  stats: {
    totalNodes: number;
    totalEdges: number;
    characterNodes: number;
    loreNodes: number;
    propNodes: number;
    narrativeNodes: number;
  };
}

export function mapEntityTypeToGraphCategory(entityType: MemoryEntityType): MemoryGraphCategory {
  switch (entityType) {
    case 'character':
      return 'character';
    case 'lore':
    case 'world_rule':
      return 'lore';
    case 'object_prop':
      return 'object_prop';
    case 'scene':
    case 'temporal_arc':
      return 'narrative_history';
  }
}

function extractTraitLabels(
  entry: WorldMemoryEntry,
  characters: ChronosCharacter[],
  activeProject?: StudioProject
): string[] {
  const traits: string[] = [];
  const charMatch = characters.find(
    (c) => c.id === entry.entityId || entry.title.toLowerCase().includes(c.name.toLowerCase())
  );
  if (charMatch) {
    for (const t of charMatch.traits) {
      traits.push(`${t.name} (${Math.round(t.strength * 100)}%)`);
    }
    if (charMatch.appearance.signatureOutfit) {
      traits.push(charMatch.appearance.signatureOutfit.split(',')[0].trim());
    }
  } else if (entry.entityType === 'character') {
    for (const seg of entry.content.split('.').slice(0, 3)) {
      const clean = seg.trim();
      if (clean.length > 4) traits.push(clean);
    }
  } else if (activeProject?.characterBible && entry.title.includes(activeProject.characterBible.name)) {
    traits.push(activeProject.characterBible.voicePersona);
  }
  return Array.from(new Set(traits)).slice(0, 4);
}

function extractLocationRefs(entry: WorldMemoryEntry, worlds: WorldModel[]): string[] {
  const refs: string[] = [];
  const lower = `${entry.title} ${entry.content}`.toLowerCase();
  for (const w of worlds) {
    for (const loc of w.locations) {
      if (
        loc.id === entry.entityId ||
        lower.includes(loc.name.toLowerCase()) ||
        lower.includes(loc.name.split('(')[0].trim().toLowerCase())
      ) {
        refs.push(loc.name);
      }
    }
  }
  return Array.from(new Set(refs));
}

const CLUSTER_CENTERS: Record<MemoryGraphCategory, { cx: number; cy: number }> = {
  character: { cx: 240, cy: 170 },
  lore: { cx: 710, cy: 170 },
  object_prop: { cx: 480, cy: 265 },
  narrative_history: { cx: 480, cy: 400 },
};

export const GRAPH_WIDTH = 960;
export const GRAPH_HEIGHT = 560;

export function buildWorldMemoryGraph(params: {
  entries: WorldMemoryEntry[];
  characters?: ChronosCharacter[];
  worlds?: WorldModel[];
  activeProject?: StudioProject;
  minSimilarity?: number;
  categoryFilter?: MemoryGraphCategory | 'all';
}): WorldMemoryGraphData {
  const characters = params.characters ?? [];
  const worlds = params.worlds ?? [];
  const minSimilarity = params.minSimilarity ?? 0.14;
  const categoryFilter = params.categoryFilter ?? 'all';

  const filteredEntries = params.entries.filter((e) =>
    categoryFilter === 'all' ? true : mapEntityTypeToGraphCategory(e.entityType) === categoryFilter
  );

  // Group by category for initial deterministic orbital cluster placement
  const buckets: Record<MemoryGraphCategory, WorldMemoryEntry[]> = {
    character: [],
    lore: [],
    object_prop: [],
    narrative_history: [],
  };
  for (const entry of filteredEntries) {
    buckets[mapEntityTypeToGraphCategory(entry.entityType)].push(entry);
  }

  const rawNodes: MemoryGraphNode[] = [];
  (Object.keys(buckets) as MemoryGraphCategory[]).forEach((cat) => {
    const group = buckets[cat];
    const center = CLUSTER_CENTERS[cat];
    const count = Math.max(1, group.length);
    group.forEach((entry, idx) => {
      const angle = (idx / count) * Math.PI * 2 - Math.PI / 2;
      const spreadX = count === 1 ? 0 : Math.min(185, 72 + count * 22);
      const spreadY = count === 1 ? 0 : Math.min(115, 48 + count * 14);
      const x = Math.max(86, Math.min(GRAPH_WIDTH - 86, center.cx + Math.cos(angle) * spreadX));
      const y = Math.max(64, Math.min(GRAPH_HEIGHT - 84, center.cy + Math.sin(angle) * spreadY));
      const radius = Math.round(18 + entry.importanceWeight * 10);

      rawNodes.push({
        id: entry.id,
        entryId: entry.id,
        entityId: entry.entityId,
        entityType: entry.entityType,
        category: cat,
        title: entry.title,
        summary: entry.content,
        x,
        y,
        radius,
        canonLocked: entry.canonLocked,
        importanceWeight: entry.importanceWeight,
        tags: entry.tags,
        traits: extractTraitLabels(entry, characters, params.activeProject),
        locationRefs: extractLocationRefs(entry, worlds),
        evolutionHistory: entry.evolutionHistory,
        vectorSample: entry.vector.slice(0, 12),
        degree: 0,
      });
    });
  });

  // Deterministic pairwise edge construction from vector cosine similarities + semantic anchors
  const entryById = new Map(filteredEntries.map((e) => [e.id, e]));
  const edges: MemoryGraphEdge[] = [];
  const edgeKeys = new Set<string>();

  for (let i = 0; i < rawNodes.length; i++) {
    for (let j = i + 1; j < rawNodes.length; j++) {
      const a = rawNodes[i];
      const b = rawNodes[j];
      const ea = entryById.get(a.id);
      const eb = entryById.get(b.id);
      if (!ea || !eb) continue;

      const sim = Math.max(0, cosineSimilarity(ea.vector, eb.vector));
      const sharedTags = ea.tags.filter(
        (t) => t !== 'prop' && t !== 'lore' && t !== 'character' && eb.tags.includes(t)
      );
      const sharesLocation =
        a.locationRefs.length > 0 && a.locationRefs.some((loc) => b.locationRefs.includes(loc));
      const bothNarrative = a.category === 'narrative_history' && b.category === 'narrative_history';
      const characterToPropOrLore =
        (a.category === 'character' && (b.category === 'object_prop' || b.category === 'lore')) ||
        (b.category === 'character' && (a.category === 'object_prop' || a.category === 'lore'));

      let kind: MemoryGraphEdge['kind'] | null = null;
      let label = '';

      if (sim >= minSimilarity) {
        kind = bothNarrative
          ? 'narrative_flow'
          : characterToPropOrLore && (ea.canonLocked || eb.canonLocked)
            ? 'canon_anchor'
            : 'vector_similarity';
        label = `${Math.round(sim * 100)}% shoda`;
      } else if (sharedTags.length > 0 || sharesLocation) {
        kind = 'shared_tag';
        label = sharesLocation ? a.locationRefs[0] : `#${sharedTags[0]}`;
      }

      if (kind) {
        const key = `${a.id}__${b.id}`;
        if (!edgeKeys.has(key)) {
          edgeKeys.add(key);
          edges.push({
            id: `edge_${a.id}_${b.id}`,
            sourceId: a.id,
            targetId: b.id,
            similarity: Math.round(sim * 1000) / 1000,
            kind,
            label,
          });
          a.degree += 1;
          b.degree += 1;
        }
      }
    }
  }

  // Deterministic force relaxation to prevent node overlaps while keeping category grouping clean
  for (let iter = 0; iter < 36; iter++) {
    for (let i = 0; i < rawNodes.length; i++) {
      for (let j = i + 1; j < rawNodes.length; j++) {
        const a = rawNodes[i];
        const b = rawNodes[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 0.01;
        const minDist = a.radius + b.radius + 54;
        if (dist < minDist) {
          const push = (minDist - dist) * 0.28;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x = Math.max(86, Math.min(GRAPH_WIDTH - 86, a.x - ux * push));
          a.y = Math.max(64, Math.min(GRAPH_HEIGHT - 84, a.y - uy * push));
          b.x = Math.max(86, Math.min(GRAPH_WIDTH - 86, b.x + ux * push));
          b.y = Math.max(64, Math.min(GRAPH_HEIGHT - 84, b.y + uy * push));
        }
      }
    }
  }

  return {
    nodes: rawNodes,
    edges: edges.sort((x, y) => y.similarity - x.similarity).slice(0, 64),
    stats: {
      totalNodes: rawNodes.length,
      totalEdges: Math.min(edges.length, 64),
      characterNodes: rawNodes.filter((n) => n.category === 'character').length,
      loreNodes: rawNodes.filter((n) => n.category === 'lore').length,
      propNodes: rawNodes.filter((n) => n.category === 'object_prop').length,
      narrativeNodes: rawNodes.filter((n) => n.category === 'narrative_history').length,
    },
  };
}

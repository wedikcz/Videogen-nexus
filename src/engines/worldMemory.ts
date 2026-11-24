import type {
  ChronosCharacter,
  ChronosStoryArc,
  WorldModel,
} from '../types/chronos';
import type { StudioProject } from '../types/studio';

export type MemoryEntityType =
  | 'lore'
  | 'character'
  | 'scene'
  | 'temporal_arc'
  | 'world_rule'
  | 'object_prop';

export interface WorldMemoryEntry {
  id: string;
  entityType: MemoryEntityType;
  entityId: string;
  title: string;
  content: string;
  canonLocked: boolean;
  tags: string[];
  /** Normalized semantic feature vector (64 dimensions for real-time cosine math, mirrored to 1536d in pgvector) */
  vector: number[];
  vectorDimensions: number;
  importanceWeight: number; // 0.1 - 1.0
  decayRate: number; // 0.0 - 0.1
  evolutionHistory: Array<{
    timestamp: string;
    note: string;
    confidenceDelta: number;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface MemorySearchMatch {
  entry: WorldMemoryEntry;
  cosineSimilarity: number;
  effectiveScore: number;
  matchedTerms: string[];
  suggestedAction: string;
}

export interface ContinuityConflict {
  id: string;
  severity: 'high' | 'medium' | 'low';
  category: 'character_anchor' | 'world_physics' | 'prop_lock' | 'lore_canon';
  title: string;
  description: string;
  affectedShotId?: string;
  memoryReferenceId: string;
  recommendedFix: string;
}

export interface ConsolidationReport {
  mergedCount: number;
  retainedCount: number;
  mergedPairs: Array<{ keptId: string; absorbedId: string; similarity: number }>;
  timestamp: string;
}

export const DEFAULT_VECTOR_DIMS = 256;

/**
 * Normalizes Czech/English text into lowercase ASCII-folded tokens + character 3-grams
 * so morphological inflections (e.g., "lampička" / "lampičkou" / "lampičky") retain high cosine similarity.
 */
const EMBEDDING_STOPWORDS = new Set([
  'bez', 'pod', 'nad', 'pro', 'pri', 'jako', 'nebo', 'ktery', 'ktera', 'ktere',
  'the', 'and', 'with', 'for', 'from', 'into', 'that', 'this',
]);

export function tokenizeForEmbedding(text: string): string[] {
  const folded = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  const words = folded
    .replace(/[^a-z0-9\s_]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !EMBEDDING_STOPWORDS.has(w));

  const tokens: string[] = [];
  for (const w of words) {
    tokens.push(w);
    // Fixed-length root stems so Czech declensions (lampička / lampičkou, žlutá / žlutou) match reliably
    if (w.length >= 5) {
      tokens.push(`^${w.slice(0, 4)}`);
    }
    if (w.length >= 6) {
      tokens.push(`^${w.slice(0, 5)}`);
    }
    // Character 3-grams for fuzzy semantic overlap
    for (let i = 0; i <= w.length - 3; i++) {
      tokens.push(`~${w.slice(i, i + 3)}`);
    }
  }
  return tokens;
}

function fnv1aHash(str: string, seed = 2166136261): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Generates an L2-normalized dense semantic embedding vector using signed feature hashing.
 * Guarantees deterministic, language-agnostic cosine similarity without external API failure.
 */
export function generateSemanticVector(text: string, dims = DEFAULT_VECTOR_DIMS): number[] {
  const vec = new Float64Array(dims);
  const tokens = tokenizeForEmbedding(text);
  if (tokens.length === 0) {
    return Array.from(vec);
  }

  for (const tok of tokens) {
    const weight = tok.startsWith('~') ? 0.35 : tok.startsWith('^') ? 1.8 : 2.2;
    const h1 = fnv1aHash(tok, 2166136261);
    const h2 = fnv1aHash(tok, 0x9e3779b9);
    const idx1 = h1 % dims;
    const idx2 = h2 % dims;
    const sign1 = (h1 & 1) === 0 ? 1 : -1;
    const sign2 = (h2 & 1) === 0 ? 1 : -1;
    vec[idx1] += sign1 * weight;
    vec[idx2] += sign2 * weight * 0.7;
  }

  let normSq = 0;
  for (let i = 0; i < dims; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq) || 1;
  return Array.from(vec, (v) => Math.round((v / norm) * 10000) / 10000);
}

/**
 * Computes cosine similarity in [-1, 1] between two equal-length vectors.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export class WorldMemoryEngine {
  private entries: Map<string, WorldMemoryEntry> = new Map();

  constructor(initialEntries: WorldMemoryEntry[] = []) {
    for (const entry of initialEntries) {
      this.entries.set(entry.id, entry);
    }
  }

  listEntries(filterType?: MemoryEntityType | 'all'): WorldMemoryEntry[] {
    const all = Array.from(this.entries.values());
    const filtered =
      !filterType || filterType === 'all'
        ? all
        : all.filter((e) => e.entityType === filterType);
    return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getEntry(id: string): WorldMemoryEntry | undefined {
    return this.entries.get(id);
  }

  upsertMemory(input: {
    id?: string;
    entityType: MemoryEntityType;
    entityId: string;
    title: string;
    content: string;
    canonLocked?: boolean;
    tags?: string[];
    importanceWeight?: number;
    decayRate?: number;
  }): WorldMemoryEntry {
    const now = new Date().toISOString();
    const id = input.id || `wmem_${input.entityType}_${input.entityId}_${Date.now()}`;
    const existing = this.entries.get(id);
    const fullText = `${input.title} ${input.content} ${(input.tags || []).join(' ')}`;
    const vector = generateSemanticVector(fullText, DEFAULT_VECTOR_DIMS);

    const cleanTags = Array.from(
      new Set((input.tags ?? existing?.tags ?? []).map((t) => t.trim()).filter(Boolean))
    );

    const record: WorldMemoryEntry = {
      id,
      entityType: input.entityType,
      entityId: input.entityId,
      title: input.title.trim(),
      content: input.content.trim(),
      canonLocked: input.canonLocked ?? existing?.canonLocked ?? false,
      tags: cleanTags,
      vector,
      vectorDimensions: 1536, // PgVector schema parity
      importanceWeight: Math.max(0.1, Math.min(1, input.importanceWeight ?? existing?.importanceWeight ?? 0.85)),
      decayRate: Math.max(0, Math.min(0.1, input.decayRate ?? existing?.decayRate ?? (input.canonLocked ? 0.005 : 0.02))),
      evolutionHistory: existing?.evolutionHistory ?? [
        {
          timestamp: now,
          note: 'Počáteční vektorizace do světové paměti',
          confidenceDelta: 0,
        },
      ],
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    this.entries.set(id, record);
    return record;
  }

  removeMemory(id: string): boolean {
    return this.entries.delete(id);
  }

  toggleCanonLock(id: string): WorldMemoryEntry | undefined {
    const existing = this.entries.get(id);
    if (!existing) return undefined;
    const updated: WorldMemoryEntry = {
      ...existing,
      canonLocked: !existing.canonLocked,
      decayRate: !existing.canonLocked ? 0.005 : 0.02,
      updatedAt: new Date().toISOString(),
    };
    this.entries.set(id, updated);
    return updated;
  }

  evolveMemory(id: string, note: string, confidenceDelta = 0.04, appendedContent?: string): WorldMemoryEntry | undefined {
    const existing = this.entries.get(id);
    if (!existing) return undefined;
    const nextContent = appendedContent ? `${existing.content}\n${appendedContent}` : existing.content;
    const nextVector = appendedContent
      ? generateSemanticVector(`${existing.title} ${nextContent} ${existing.tags.join(' ')}`)
      : existing.vector;
    const now = new Date().toISOString();

    const updated: WorldMemoryEntry = {
      ...existing,
      content: nextContent,
      vector: nextVector,
      importanceWeight: Math.round(Math.max(0.1, Math.min(1, existing.importanceWeight + confidenceDelta)) * 10000) / 10000,
      evolutionHistory: [
        {
          timestamp: now,
          note: note.trim() || 'Konzistenční aktualizace záznamu',
          confidenceDelta,
        },
        ...existing.evolutionHistory,
      ],
      updatedAt: now,
    };
    this.entries.set(id, updated);
    return updated;
  }

  semanticSearch(
    query: string,
    options?: {
      limit?: number;
      entityType?: MemoryEntityType | 'all';
      minSimilarity?: number;
    }
  ): MemorySearchMatch[] {
    const limit = options?.limit ?? 8;
    const minSimilarity = options?.minSimilarity ?? 0.05;
    const candidates = this.listEntries(options?.entityType);
    if (!query.trim()) {
      return candidates.slice(0, limit).map((entry) => ({
        entry,
        cosineSimilarity: 1,
        effectiveScore: entry.importanceWeight,
        matchedTerms: entry.tags.slice(0, 3),
        suggestedAction: entry.canonLocked
          ? 'Uzamčený kánon: vložit jako pevnou kotvu do promptu.'
          : 'Konzistenční kontext připraven pro scénáristické agenty.',
      }));
    }

    const qVec = generateSemanticVector(query, DEFAULT_VECTOR_DIMS);
    const qWords = new Set(tokenizeForEmbedding(query).filter((t) => !t.startsWith('~')));

    const scored: MemorySearchMatch[] = [];
    for (const entry of candidates) {
      const sim = cosineSimilarity(qVec, entry.vector);
      const entryWords = tokenizeForEmbedding(`${entry.title} ${entry.content} ${entry.tags.join(' ')}`);
      const matchedTerms = Array.from(
        new Set(entryWords.filter((w) => !w.startsWith('~') && !w.startsWith('^') && qWords.has(w)))
      ).slice(0, 5);

      const canonBonus = entry.canonLocked ? 0.06 : 0;
      const effectiveScore = Math.max(0, Math.min(1, sim * 0.8 + entry.importanceWeight * 0.14 + canonBonus));

      if (sim >= minSimilarity || matchedTerms.length > 0) {
        scored.push({
          entry,
          cosineSimilarity: Math.round(Math.max(0, sim) * 1000) / 1000,
          effectiveScore: Math.round(effectiveScore * 1000) / 1000,
          matchedTerms,
          suggestedAction:
            entry.entityType === 'character'
              ? 'Aplikovat Character Bible seed kotvu a vizuální rysy do generátoru.'
              : entry.entityType === 'object_prop'
                ? 'Zajistit přítomnost rekvizity v prvním snímku záběru.'
                : 'Zahrnout světové pravidlo do systémového promptu scény.',
        });
      }
    }

    return scored
      .sort((a, b) => b.effectiveScore - a.effectiveScore || b.cosineSimilarity - a.cosineSimilarity)
      .slice(0, limit);
  }

  consolidateMemories(similarityThreshold = 0.9): ConsolidationReport {
    const entries = this.listEntries('all');
    const absorbedIds = new Set<string>();
    const mergedPairs: ConsolidationReport['mergedPairs'] = [];

    for (let i = 0; i < entries.length; i++) {
      const primary = entries[i];
      if (absorbedIds.has(primary.id)) continue;

      for (let j = i + 1; j < entries.length; j++) {
        const candidate = entries[j];
        if (absorbedIds.has(candidate.id)) continue;
        if (primary.entityType !== candidate.entityType) continue;

        const sim = cosineSimilarity(primary.vector, candidate.vector);
        if (sim >= similarityThreshold) {
          // Keep the canon-locked or higher-importance entry
          const keepPrimary =
            primary.canonLocked && !candidate.canonLocked
              ? true
              : !primary.canonLocked && candidate.canonLocked
                ? false
                : primary.importanceWeight >= candidate.importanceWeight;

          const kept = keepPrimary ? primary : candidate;
          const absorbed = keepPrimary ? candidate : primary;

          const mergedTags = Array.from(new Set([...kept.tags, ...absorbed.tags]));
          const updatedKept: WorldMemoryEntry = {
            ...kept,
            tags: mergedTags,
            importanceWeight: Math.min(1, Math.max(kept.importanceWeight, absorbed.importanceWeight) + 0.03),
            evolutionHistory: [
              {
                timestamp: new Date().toISOString(),
                note: `Konsolidováno se záznamem „${absorbed.title}“ (shoda ${(sim * 100).toFixed(1)} %)`,
                confidenceDelta: 0.03,
              },
              ...kept.evolutionHistory,
            ],
            updatedAt: new Date().toISOString(),
          };
          this.entries.set(kept.id, updatedKept);
          this.entries.delete(absorbed.id);
          absorbedIds.add(absorbed.id);
          mergedPairs.push({
            keptId: kept.id,
            absorbedId: absorbed.id,
            similarity: Math.round(sim * 1000) / 1000,
          });
        }
      }
    }

    return {
      mergedCount: mergedPairs.length,
      retainedCount: this.entries.size,
      mergedPairs,
      timestamp: new Date().toISOString(),
    };
  }

  ingestChronosDomain(params: {
    worlds: WorldModel[];
    characters: ChronosCharacter[];
    stories: ChronosStoryArc[];
    studioProjects?: StudioProject[];
  }): number {
    let added = 0;
    for (const world of params.worlds) {
      this.upsertMemory({
        id: `wmem_world_${world.id}`,
        entityType: 'world_rule',
        entityId: world.id,
        title: `${world.name} — Fyzika a atmosféra`,
        content: `${world.description} Atmosféra: ${world.atmosphereTone}. Fyzika: ${world.physicsRules}`,
        canonLocked: true,
        tags: ['world', world.genre, 'physics'],
        importanceWeight: 0.96,
      });
      added++;

      for (const lore of world.loreArchive) {
        this.upsertMemory({
          id: `wmem_lore_${lore.id}`,
          entityType: 'lore',
          entityId: lore.id,
          title: lore.title,
          content: lore.content,
          canonLocked: lore.canonStatus === 'immutable_canon',
          tags: ['lore', lore.category, lore.canonStatus],
          importanceWeight: lore.canonStatus === 'immutable_canon' ? 0.95 : 0.78,
        });
        added++;
      }

      for (const obj of world.objects) {
        this.upsertMemory({
          id: `wmem_obj_${obj.id}`,
          entityType: 'object_prop',
          entityId: obj.id,
          title: obj.name,
          content: `${obj.visualDescription} Pravidlo: ${obj.functionalRule} Token: ${obj.consistencyPromptToken}`,
          canonLocked: true,
          tags: Array.from(new Set(['prop', obj.category])),
          importanceWeight: 0.92,
        });
        added++;
      }
    }

    for (const char of params.characters) {
      this.upsertMemory({
        id: `wmem_char_${char.id}`,
        entityType: 'character',
        entityId: char.id,
        title: `${char.name} (${char.archetype})`,
        content: `Podoba: ${char.appearance.facialStructure}. Kostým: ${char.appearance.signatureOutfit}. Rekvizity: ${char.appearance.accessories.join(', ')}. Hlas: ${char.voice.accent}. Seed: ${char.appearance.seedAnchor}.`,
        canonLocked: true,
        tags: ['character', char.role, `seed:${char.appearance.seedAnchor}`],
        importanceWeight: 0.98,
      });
      added++;
    }

    for (const story of params.stories) {
      this.upsertMemory({
        id: `wmem_arc_${story.id}`,
        entityType: 'temporal_arc',
        entityId: story.id,
        title: `Dějový oblouk: ${story.title}`,
        content: `${story.synopsis} Poznámky kontinuity: ${story.narrativeMemoryNotes.join(' ')}`,
        canonLocked: true,
        tags: ['story_arc', 'narrative'],
        importanceWeight: 0.9,
      });
      added++;

      for (const act of story.acts) {
        for (const sub of act.subscenes) {
          for (const shot of sub.shots) {
            this.upsertMemory({
              id: `wmem_scene_${shot.id}`,
              entityType: 'scene',
              entityId: shot.id,
              title: `Záběr #${shot.sequenceIndex}: ${shot.title}`,
              content: `${shot.visualPrompt} Kamera: ${shot.camera.type} (${shot.camera.focalLengthMm}mm). Osvětlení: ${shot.lightingCue}. Replika: ${shot.dialogueScript || ''}`,
              canonLocked: false,
              tags: ['shot', shot.targetProvider, act.dramaticBeat],
              importanceWeight: 0.86,
            });
            added++;
          }
        }
      }
    }

    if (params.studioProjects) {
      for (const proj of params.studioProjects.slice(0, 6)) {
        const firstBlock =
          proj.pipelineJson?.selected_variant?.blocks?.[0]?.text || proj.topicPrompt;
        const charInfo = proj.characterBible
          ? `${proj.characterBible.name}: ${proj.characterBible.continuityLock}`
          : proj.templateId;
        this.upsertMemory({
          id: `wmem_studio_${proj.id}`,
          entityType: 'scene',
          entityId: proj.id,
          title: `VideoNexus Scénář: ${proj.title}`,
          content: `Character Bible: ${charInfo}. Hook: ${firstBlock}. Zámek rekvizit a prostředí aktivní.`,
          canonLocked: false,
          tags: ['videonexus', proj.templateId, proj.format],
          importanceWeight: 0.84,
        });
        added++;
      }
    }

    return added;
  }

  /**
   * Detects narrative, character, prop, and lighting continuity conflicts between
   * an active VideoNexus StudioProject and locked WorldMemory canons.
   */
  detectContinuityConflicts(project: StudioProject): ContinuityConflict[] {
    const conflicts: ContinuityConflict[] = [];
    const shots = project.shots || [];
    const combinedStoryboardText = shots
      .map((s) => `${s.visualPrompt} ${s.cameraMovement} ${s.prosodyMarkup || ''} ${s.sfxLayer || ''}`)
      .join(' ')
      .toLowerCase();

    const lockedEntries = this.listEntries('all').filter((e) => e.canonLocked);

    // 1. Check Character Anchor Lock (e.g. Makak -> lampa / stůl / brýle)
    if (project.templateId === 'komercni_makak') {
      const hasLamp =
        combinedStoryboardText.includes('lamp') || combinedStoryboardText.includes('lampa');
      if (!hasLamp && shots.length > 0) {
        const propMem = lockedEntries.find((e) => e.entityType === 'object_prop');
        conflicts.push({
          id: 'conflict_missing_lamp_anchor',
          severity: 'high',
          category: 'prop_lock',
          title: 'Chybějící světelný zámek (Žlutá stolní lampička)',
          description:
            'Character Bible pro Komerčního Makaka vyžaduje přítomnost teplé stolní lampičky (2700K) pro zachování konzistence tváře napříč záběry.',
          affectedShotId: `shot_${shots[0].shotNumber}`,
          memoryReferenceId: propMem?.id || 'wmem_obj_obj_yellow_desk_lamp',
          recommendedFix:
            'Doplnit token „signature yellow gooseneck desk lamp, 2700K warm rim light“ do prvního záběru.',
        });
      }
    }

    // 2. Check Loop Continuity between Shot #1 and Final Shot
    if (shots.length >= 2 && project.format === 'kratky') {
      const first = shots[0];
      const last = shots[shots.length - 1];
      const sim = cosineSimilarity(
        generateSemanticVector(first.visualPrompt),
        generateSemanticVector(last.visualPrompt)
      );
      if (sim < 0.22) {
        conflicts.push({
          id: 'conflict_shorts_loop_drift',
          severity: 'medium',
          category: 'character_anchor',
          title: 'Riziko rozpadu Shorts smyčky (0:00 ↔ konec)',
          description: `Vizuální podobnost úvodního záběru #1 a závěrečného záběru #${shots.length} klesla na ${(sim * 100).toFixed(0)} %. Divák ucítí tvrdý střih místo plynulé smyčky.`,
          affectedShotId: `shot_${last.shotNumber}`,
          memoryReferenceId: lockedEntries[0]?.id || 'wmem_arc_arc_singularity',
          recommendedFix:
            'Sjednotit ohniskovou vzdálenost a barevnou teplotu posledního záběru s úvodním frame 001.',
        });
      }
    }

    // 3. Check 0-2s Hook rule on script blocks
    const firstBlock = project.pipelineJson?.selected_variant?.blocks?.[0];
    if (firstBlock && firstBlock.text.length > 135) {
      conflicts.push({
        id: 'conflict_hook_too_long',
        severity: 'medium',
        category: 'lore_canon',
        title: 'Příliš dlouý úvodní hook pro 2s dabing',
        description: `První blok má ${firstBlock.text.length} znaků; pro synchronní český dabing na rty v okně 0:00–0:02 s se doporučuje zkrácení pod 115 znaků.`,
        memoryReferenceId: lockedEntries[0]?.id || 'wmem_char_char_makak_prime',
        recommendedFix: 'Zkrátit úvodní repliku o 15 % v ChatOS nebo Storyboardu.',
      });
    }

    return conflicts;
  }

  exportSnapshot(): WorldMemoryEntry[] {
    return this.listEntries('all');
  }
}

export function createInitialWorldMemoryEngine(params: {
  worlds: WorldModel[];
  characters: ChronosCharacter[];
  stories: ChronosStoryArc[];
  studioProjects?: StudioProject[];
}): WorldMemoryEngine {
  const engine = new WorldMemoryEngine();
  engine.ingestChronosDomain(params);
  return engine;
}

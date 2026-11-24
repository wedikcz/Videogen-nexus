import fs from 'fs';
import path from 'path';
import {
  INITIAL_MEMORY_SNAPSHOT,
  SEED_PROJECTS,
} from '../data/seedProjects';
import {
  INITIAL_SOURCES,
  estimateTraceCostCzk,
} from '../utils/studioEngine';
import type {
  BatchJobItem,
  GatewayRun,
  MemoryTierSnapshot,
  ModelProbeEntry,
  SourceItem,
  StudioProject,
  TraceLogEntry,
} from '../types/studio';

export interface VaultState {
  projects: StudioProject[];
  sources: SourceItem[];
  memory: MemoryTierSnapshot;
  usedTodayTokens: number;
  traceLogs: TraceLogEntry[];
  batchQueue: BatchJobItem[];
  queuePaused: boolean;
  gatewayRuns: GatewayRun[];
  modelProbes: ModelProbeEntry[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const VAULT_FILE = path.join(DATA_DIR, 'vault.json');

const SEED_TRACE_LOGS: TraceLogEntry[] = [
  {
    id: 'trace_makak_01',
    timestamp: '2026-11-19T14:20:04Z',
    projectId: 'proj_makak_01',
    projectTitle: 'Komerční Makak: Autonomní agent a středník',
    modelUsed: 'gemini-4-hydrogen',
    modelTier: 'llm',
    thinkingUsed: true,
    promptTokens: 1620,
    completionTokens: 1220,
    totalTokens: 2840,
    estimatedCostCzk: estimateTraceCostCzk('gemini-4-hydrogen', 2840),
    latencyMs: 2450,
    yppScore: 100,
    status: 'success',
  },
  {
    id: 'trace_meme_02',
    timestamp: '2026-11-18T19:05:12Z',
    projectId: 'proj_meme_02',
    projectTitle: 'MadLipz CZ: Jen jedno malé tlačítko navíc',
    modelUsed: 'gemini-4-hydrogen',
    modelTier: 'llm',
    thinkingUsed: false,
    promptTokens: 1080,
    completionTokens: 840,
    totalTokens: 1920,
    estimatedCostCzk: estimateTraceCostCzk('gemini-4-hydrogen', 1920),
    latencyMs: 1380,
    yppScore: 100,
    status: 'success',
  },
  {
    id: 'trace_vidlak_03',
    timestamp: '2026-11-17T11:30:21Z',
    projectId: 'proj_vidlak_03',
    projectTitle: 'Vidlácký průvodce: Proč se nebát jezevce',
    modelUsed: 'gemini-4-hydrogen',
    modelTier: 'llm',
    thinkingUsed: true,
    promptTokens: 2150,
    completionTokens: 1500,
    totalTokens: 3650,
    estimatedCostCzk: estimateTraceCostCzk('gemini-4-hydrogen', 3650),
    latencyMs: 3120,
    yppScore: 100,
    status: 'success',
  },
];

function createInitialState(): VaultState {
  return {
    projects: structuredClone(SEED_PROJECTS),
    sources: structuredClone(INITIAL_SOURCES),
    memory: structuredClone(INITIAL_MEMORY_SNAPSHOT),
    usedTodayTokens: 8410,
    traceLogs: structuredClone(SEED_TRACE_LOGS),
    batchQueue: [],
    queuePaused: false,
    gatewayRuns: [],
    modelProbes: [],
  };
}

export function loadVaultState(): VaultState {
  try {
    if (fs.existsSync(VAULT_FILE)) {
      const raw = fs.readFileSync(VAULT_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<VaultState>;
      if (Array.isArray(parsed.projects) && Array.isArray(parsed.sources) && parsed.memory) {
        return {
          projects: parsed.projects,
          sources: parsed.sources,
          memory: parsed.memory,
          usedTodayTokens: typeof parsed.usedTodayTokens === 'number' ? parsed.usedTodayTokens : 8410,
          traceLogs: Array.isArray(parsed.traceLogs) ? parsed.traceLogs : structuredClone(SEED_TRACE_LOGS),
          batchQueue: Array.isArray(parsed.batchQueue) ? parsed.batchQueue : [],
          queuePaused: Boolean(parsed.queuePaused),
          gatewayRuns: Array.isArray(parsed.gatewayRuns) ? parsed.gatewayRuns : [],
          modelProbes: Array.isArray(parsed.modelProbes) ? parsed.modelProbes : [],
        };
      }
    }
  } catch (err) {
    console.warn('[vaultStore] Nepodařilo se načíst vault.json, používám výchozí seed:', err);
  }
  const initial = createInitialState();
  saveVaultState(initial);
  return initial;
}

export function saveVaultState(state: VaultState): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(VAULT_FILE, JSON.stringify(state, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[vaultStore] Nepodařilo se zapsat vault.json:', err);
  }
}

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Database,
  Download,
  History,
  LayoutGrid,
  Lock,
  Network,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import type { StudioProject } from '../types/studio';
import type {
  ContinuityConflict,
  MemoryEntityType,
  MemorySearchMatch,
  WorldMemoryEntry,
} from '../engines/worldMemory';
import { chronosApi } from '../services/chronosApi';
import { WorldMemoryGraphView } from './WorldMemoryGraphView';

interface MemoryExplorerProps {
  activeProject?: StudioProject;
  onUpdateProject?: (updated: StudioProject) => Promise<void> | void;
  onOpenStoryboard?: () => void;
  compact?: boolean;
}

const ENTITY_TYPE_LABELS: Array<{ id: MemoryEntityType | 'all'; label: string }> = [
  { id: 'all', label: 'Vše' },
  { id: 'world_rule', label: 'Světová pravidla' },
  { id: 'lore', label: 'Lore & Kánon' },
  { id: 'character', label: 'Postavy' },
  { id: 'object_prop', label: 'Rekvizity' },
  { id: 'scene', label: 'Scény & Záběry' },
  { id: 'temporal_arc', label: 'Dějové oblouky' },
];

const ENTITY_BADGE_MAP: Record<MemoryEntityType, string> = {
  world_rule: 'Světové pravidlo',
  lore: 'Lore',
  character: 'Postava',
  object_prop: 'Rekvizita',
  scene: 'Scéna',
  temporal_arc: 'Dějový oblouk',
};

export function MemoryExplorer({
  activeProject,
  onUpdateProject,
  onOpenStoryboard,
  compact = false,
}: MemoryExplorerProps) {
  const [entries, setEntries] = useState<WorldMemoryEntry[]>([]);
  const [viewMode, setViewMode] = useState<'cards' | 'graph'>('graph');
  const [searchMatches, setSearchMatches] = useState<MemorySearchMatch[] | null>(null);
  const [entityFilter, setEntityFilter] = useState<MemoryEntityType | 'all'>('all');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newType, setNewType] = useState<MemoryEntityType>('lore');
  const [newEntityId, setNewEntityId] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newTags, setNewTags] = useState('');
  const [newCanonLocked, setNewCanonLocked] = useState(true);
  const [savingEntry, setSavingEntry] = useState(false);

  // Evolution input per entry
  const [evolveDrafts, setEvolveDrafts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Conflict audit state
  const [conflicts, setConflicts] = useState<ContinuityConflict[]>([]);
  const [auditingConflicts, setAuditingConflicts] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadMemories = useCallback(async (typeFilter: MemoryEntityType | 'all') => {
    setLoading(true);
    try {
      const data = await chronosApi.listWorldMemories(typeFilter);
      setEntries(data.entries);
    } finally {
      setLoading(false);
    }
  }, []);

  const runConflictAudit = useCallback(async () => {
    if (!activeProject) return;
    setAuditingConflicts(true);
    try {
      const detected = await chronosApi.detectProjectConflicts(activeProject);
      setConflicts(detected);
    } finally {
      setAuditingConflicts(false);
    }
  }, [activeProject]);

  useEffect(() => {
    void loadMemories(entityFilter);
  }, [entityFilter, loadMemories]);

  useEffect(() => {
    void runConflictAudit();
  }, [runConflictAudit]);

  async function handleSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    if (!query.trim()) {
      setSearchMatches(null);
      await loadMemories(entityFilter);
      return;
    }
    setSearching(true);
    try {
      const matches = await chronosApi.searchWorldMemory(query, {
        limit: 16,
        entityType: entityFilter,
      });
      setSearchMatches(matches);
    } finally {
      setSearching(false);
    }
  }

  async function handleCreateEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    setSavingEntry(true);
    setNotice(null);
    try {
      const parsedTags = newTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const created = await chronosApi.upsertWorldMemory({
        title: newTitle.trim(),
        entityType: newType,
        entityId: newEntityId.trim() || `${newType}_${Date.now()}`,
        content: newContent.trim(),
        tags: parsedTags,
        canonLocked: newCanonLocked,
      });
      setNewTitle('');
      setNewEntityId('');
      setNewContent('');
      setNewTags('');
      setShowCreateForm(false);
      setSearchMatches(null);
      await loadMemories(entityFilter);
      setNotice(`Záznam „${created.title}“ byl vektorizován a uložen do světové paměti.`);
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleToggleLock(id: string) {
    setBusyId(id);
    try {
      const updated = await chronosApi.toggleWorldMemoryLock(id);
      if (updated) {
        setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
        setSearchMatches((prev) =>
          prev ? prev.map((m) => (m.entry.id === id ? { ...m, entry: updated } : m)) : null
        );
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleEvolve(id: string) {
    const note = (evolveDrafts[id] || '').trim();
    if (!note) return;
    setBusyId(id);
    try {
      const updated = await chronosApi.evolveWorldMemory(id, note);
      if (updated) {
        setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
        setSearchMatches((prev) =>
          prev ? prev.map((m) => (m.entry.id === id ? { ...m, entry: updated } : m)) : null
        );
        setEvolveDrafts((prev) => ({ ...prev, [id]: '' }));
        setNotice(`Paměť „${updated.title}“ byla aktualizována s novou evoluční poznámkou.`);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    try {
      const ok = await chronosApi.deleteWorldMemory(id);
      if (ok) {
        setEntries((prev) => prev.filter((e) => e.id !== id));
        setSearchMatches((prev) => (prev ? prev.filter((m) => m.entry.id !== id) : null));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleConsolidate() {
    setNotice(null);
    const { report, entries: updatedEntries } = await chronosApi.consolidateWorldMemories(0.86);
    setEntries(
      entityFilter === 'all'
        ? updatedEntries
        : updatedEntries.filter((e) => e.entityType === entityFilter)
    );
    setSearchMatches(null);
    setNotice(
      report.mergedCount > 0
        ? `Konsolidace sloučila ${report.mergedCount} duplicitních záznamů. Uzamčené kánony zůstaly nedotčeny.`
        : `Paměť je čistá (${report.retainedCount} unikátních záznamů, 0 duplicit ke sloučení).`
    );
  }

  async function handleApplyConflictFix(conflict: ContinuityConflict) {
    if (!activeProject || !onUpdateProject) return;
    const cloned = structuredClone(activeProject);

    if (conflict.id === 'conflict_missing_lamp_anchor' && cloned.shots.length > 0) {
      cloned.shots[0] = {
        ...cloned.shots[0],
        visualPrompt: `${cloned.shots[0].visualPrompt}, signature yellow gooseneck desk lamp, 2700K warm rim light`,
      };
    } else if (conflict.id === 'conflict_shorts_loop_drift' && cloned.shots.length >= 2) {
      const firstShot = cloned.shots[0];
      const lastIdx = cloned.shots.length - 1;
      cloned.shots[lastIdx] = {
        ...cloned.shots[lastIdx],
        visualPrompt: `${cloned.shots[lastIdx].visualPrompt} — loop bridge matching frame 001: ${firstShot.visualPrompt.slice(0, 120)}`,
      };
    } else if (conflict.id === 'conflict_hook_too_long') {
      const firstBlock = cloned.pipelineJson?.selected_variant?.blocks?.[0];
      if (firstBlock) {
        firstBlock.text = `${firstBlock.text.slice(0, 108).trimEnd()}…`;
      }
    }

    await onUpdateProject(cloned);
    setNotice(`Oprava pro „${conflict.title}“ byla aplikována na aktivní projekt.`);
    const refreshed = await chronosApi.detectProjectConflicts(cloned);
    setConflicts(refreshed);
  }

  function handleExportJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      schema: 'chronosforge-world-memory-v1',
      totalEntries: entries.length,
      entries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'chronosforge_world_memory.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  const displayedItems: Array<{
    entry: WorldMemoryEntry;
    cosineSimilarity?: number;
    matchedTerms?: string[];
    suggestedAction?: string;
  }> = searchMatches
    ? searchMatches.map((m) => ({
        entry: m.entry,
        cosineSimilarity: m.cosineSimilarity,
        matchedTerms: m.matchedTerms,
        suggestedAction: m.suggestedAction,
      }))
    : entries.map((entry) => ({ entry }));

  const lockedCount = entries.filter((e) => e.canonLocked).length;

  return (
    <div
      className={compact ? 'space-y-6' : 'mx-auto max-w-[1280px] px-4 py-6 sm:px-6 lg:py-8 space-y-6'}
      data-testid="memory-explorer-view"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2.5">
            <Brain className="h-6 w-6 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span>MemoryExplorer: Sémantická paměť světa</span>
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Vektorové uložení lore, charakterových kotev, rekvizit a dějových oblouků pro dlouhodobou kontinuitu napříč epizodami
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
            <span>Záznamů: {entries.length}</span>
            <span>·</span>
            <span>Uzamčený kánon: {lockedCount}</span>
            <span>·</span>
            <span>Index: HNSW Cosine · 1536d pgvector parity</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Režim zobrazení světové paměti"
            className="inline-flex items-center rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B0E14] p-0.5 text-xs"
          >
            <button
              type="button"
              data-testid="memory-view-graph-btn"
              onClick={() => setViewMode('graph')}
              aria-pressed={viewMode === 'graph'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                viewMode === 'graph'
                  ? 'bg-white dark:bg-[#1E2534] text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Network className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Graf vztahů</span>
            </button>
            <button
              type="button"
              data-testid="memory-view-cards-btn"
              onClick={() => setViewMode('cards')}
              aria-pressed={viewMode === 'cards'}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-[#1E2534] text-indigo-700 dark:text-indigo-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Karty</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Nový paměťový záznam</span>
          </button>
          <button
            type="button"
            onClick={() => void handleConsolidate()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span>Konsolidovat duplicity</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
        </div>
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-semibold hover:underline shrink-0"
          >
            Zavřít
          </button>
        </div>
      )}

      {/* Consistency Conflict Audit Panel */}
      {activeProject && (
        <section className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm sm:text-base font-bold text-slate-900 dark:text-slate-50 flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Audit narativní kontinuity: {activeProject.title}</span>
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                Automatické porovnání aktivních záběrů a 2s hooku vůči uzamčeným kánonům ve World Memory.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void runConflictAudit()}
                disabled={auditingConflicts}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500/40"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${auditingConflicts ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Prověřit kontinuitu</span>
              </button>
              {onOpenStoryboard && (
                <button
                  type="button"
                  onClick={onOpenStoryboard}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500/40"
                >
                  Otevřít Storyboard
                </button>
              )}
            </div>
          </div>

          {conflicts.length === 0 ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Všechny záběry a rekvizity aktivního projektu splňují uzamčené kánony světové paměti.
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {conflicts.map((conflict) => (
                <div
                  key={conflict.id}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/5 dark:bg-amber-500/10 p-3.5 text-xs space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                      <span>{conflict.title}</span>
                    </div>
                    <span className="rounded px-1.5 py-0.5 font-mono text-[10px] uppercase bg-amber-500/20 text-amber-800 dark:text-amber-300 shrink-0">
                      {conflict.severity}
                    </span>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300">{conflict.description}</p>
                  <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                    Doporučení: {conflict.recommendedFix}
                  </div>
                  {onUpdateProject && (
                    <button
                      type="button"
                      onClick={() => void handleApplyConflictFix(conflict)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-500 transition-colors"
                    >
                      <Wrench className="h-3 w-3" aria-hidden="true" />
                      <span>Aplikovat opravu ve Storyboardu</span>
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Create Memory Form */}
      {showCreateForm && (
        <form
          onSubmit={(e) => void handleCreateEntry(e)}
          className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-slate-50">
              Přidat kánon nebo vzpomínku do vektorové paměti
            </h2>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-slate-200"
            >
              Zrušit
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="mem-title" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Název záznamu
              </label>
              <input
                id="mem-title"
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Např. Neonová tramvaj č. 22"
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="mem-type" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Typ entity
              </label>
              <select
                id="mem-type"
                value={newType}
                onChange={(e) => setNewType(e.target.value as MemoryEntityType)}
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              >
                {ENTITY_TYPE_LABELS.filter((t) => t.id !== 'all').map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="mem-entity-id" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                ID entity (volitelné)
              </label>
              <input
                id="mem-entity-id"
                type="text"
                value={newEntityId}
                onChange={(e) => setNewEntityId(e.target.value)}
                placeholder="např. loc_tram_22"
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="mem-content" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Popis pro vektorizaci (lore, vzhled, fyzikální pravidlo)
            </label>
            <textarea
              id="mem-content"
              rows={3}
              required
              value={newContent}
              onChange={(e) => setNewContent(e.target.value)}
              placeholder="Detailní popis pravidla, vizuální kotvy nebo dějové události…"
              className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="Tagy oddělené čárkou (např. neon, rekvizita)"
                aria-label="Tagy záznamu"
                className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newCanonLocked}
                  onChange={(e) => setNewCanonLocked(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Uzamknout jako neměnný kánon</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingEntry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{savingEntry ? 'Vektorizuji…' : 'Vektorizovat a uložit'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <form onSubmit={(e) => void handleSearch(e)} className="flex flex-col gap-2.5 sm:flex-row">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Sémantické kosinusové vyhledávání (např. „žlutá lampička“, „Charles Bridge“, „antracitové sako“)…"
              aria-label="Hledat ve světové paměti"
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] py-2.5 pl-9 pr-3 text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Database className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{searching ? 'Hledám…' : 'Kosinusové vyhledávání'}</span>
            </button>
            {searchMatches && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setSearchMatches(null);
                }}
                className="rounded-xl border border-slate-300 dark:border-white/10 px-3 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500/40"
              >
                Vymazat filtr
              </button>
            )}
          </div>
        </form>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 studio-scroll" role="tablist" aria-label="Filtr typu paměti">
          {ENTITY_TYPE_LABELS.map((tab) => {
            const active = entityFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setEntityFilter(tab.id);
                  setSearchMatches(null);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white font-semibold'
                    : 'border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] text-slate-700 dark:text-slate-300 hover:border-indigo-500/40'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* World Memory Visualization: Node Graph or Cards Grid */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-8 text-center text-xs text-slate-500">
          Načítám vektorové záznamy světové paměti…
        </div>
      ) : viewMode === 'graph' ? (
        <WorldMemoryGraphView
          entries={searchMatches ? searchMatches.map((m) => m.entry) : entries}
          activeProject={activeProject}
          onToggleLock={(id) => void handleToggleLock(id)}
          onEvolve={async (id, note) => {
            const updated = await chronosApi.evolveWorldMemory(id, note);
            if (updated) {
              setEntries((prev) => prev.map((e) => (e.id === id ? updated : e)));
              setNotice(`Paměť „${updated.title}“ byla aktualizována v grafu vztahů.`);
            }
          }}
        />
      ) : displayedItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 bg-white dark:bg-[#121622] p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          Pro zadaný dotaz nebo filtr nebyl nalezen žádný paměťový záznam.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {displayedItems.map(({ entry, cosineSimilarity, matchedTerms, suggestedAction }) => {
            const vecSample = entry.vector.slice(0, 12);
            return (
              <article
                key={entry.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 space-y-4"
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
                        <span className="rounded bg-indigo-500/15 px-2 py-0.5 font-semibold text-indigo-700 dark:text-indigo-300">
                          {ENTITY_BADGE_MAP[entry.entityType]}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">{entry.entityId}</span>
                        {entry.canonLocked && (
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Kánon zamčen
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
                        {entry.title}
                      </h3>
                    </div>

                    {typeof cosineSimilarity === 'number' ? (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-right font-mono tabular-nums">
                        <span className="block text-[10px] text-slate-500 dark:text-slate-400">Shoda</span>
                        <strong className="text-xs text-emerald-700 dark:text-emerald-300">
                          {Math.round(cosineSimilarity * 100)} %
                        </strong>
                      </div>
                    ) : (
                      <div className="text-right font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        Váha {Math.round(entry.importanceWeight * 100)} %
                      </div>
                    )}
                  </div>

                  <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                    {entry.content}
                  </p>

                  {suggestedAction && (
                    <div className="rounded-lg border border-indigo-500/20 bg-indigo-500/5 px-3 py-1.5 text-[11px] text-indigo-800 dark:text-indigo-200">
                      Akce pro agenty: {suggestedAction}
                      {matchedTerms && matchedTerms.length > 0 && (
                        <span className="font-mono text-slate-500 dark:text-slate-400">
                          {' '}· Shodné kořeny: {matchedTerms.join(', ')}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Vector Signature Preview */}
                  <div className="rounded-lg border border-slate-200 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0E121B] p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      <span>Vektorový podpis (256d → {entry.vectorDimensions}d pgvector)</span>
                      <span className="tabular-nums">Decay: {entry.decayRate}/cyklus</span>
                    </div>
                    <div className="flex items-end gap-1 h-5" aria-hidden="true">
                      {vecSample.map((val, idx) => {
                        const heightPct = Math.max(15, Math.min(100, Math.round(Math.abs(val) * 320)));
                        return (
                          <div
                            key={idx}
                            className={`flex-1 rounded-xs ${
                              val >= 0
                                ? 'bg-indigo-500/75 dark:bg-indigo-400/80'
                                : 'bg-amber-500/65 dark:bg-amber-400/75'
                            }`}
                            style={{ height: `${heightPct}%` }}
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Evolution history */}
                  {entry.evolutionHistory.length > 0 && (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 space-y-1">
                      <div className="flex items-center gap-1 font-mono text-[10px] uppercase text-slate-500">
                        <History className="h-3 w-3" aria-hidden="true" />
                        <span>Historie kontinuity ({entry.evolutionHistory.length})</span>
                      </div>
                      <div className="truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
                        {entry.evolutionHistory[0].note}
                      </div>
                    </div>
                  )}
                </div>

                {/* Card Controls */}
                <div className="space-y-2.5 border-t border-slate-200 dark:border-white/[0.06] pt-3">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={evolveDrafts[entry.id] || ''}
                      onChange={(e) =>
                        setEvolveDrafts((prev) => ({ ...prev, [entry.id]: e.target.value }))
                      }
                      placeholder="Doplnit poznámku kontinuity (např. Záběr #3: hrnek vlevo)…"
                      aria-label={`Poznámka kontinuity pro ${entry.title}`}
                      className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busyId === entry.id || !(evolveDrafts[entry.id] || '').trim()}
                      onClick={() => void handleEvolve(entry.id)}
                      className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-100 dark:bg-[#192030] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-indigo-500/50 disabled:opacity-50 shrink-0"
                    >
                      Evoluovat
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-1.5 font-mono text-[10px] text-slate-500 dark:text-slate-400">
                      {entry.tags.slice(0, 4).map((tag, tagIdx) => (
                        <span
                          key={`${entry.id}_tag_${tag}_${tagIdx}`}
                          className="rounded border border-slate-200 dark:border-white/10 px-1.5 py-0.5"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === entry.id}
                        onClick={() => void handleToggleLock(entry.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/10 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-500/40"
                      >
                        {entry.canonLocked ? (
                          <>
                            <Unlock className="h-3 w-3" aria-hidden="true" />
                            <span>Odemknout</span>
                          </>
                        ) : (
                          <>
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            <span>Zamknout</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === entry.id}
                        onClick={() => void handleDelete(entry.id)}
                        aria-label={`Odstranit záznam ${entry.title}`}
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

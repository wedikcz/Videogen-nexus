import { useState } from 'react';
import {
  Search,
  Trash2,
  ArrowUpRight,
  Database,
  HardDrive,
  History,
  Sparkles,
  CopyPlus,
  RefreshCw,
  Plus,
  Download,
  Loader2,
} from 'lucide-react';
import type {
  GatewayRun,
  MemoryTierSnapshot,
  StudioProject,
  TemplateId,
} from '../types/studio';
import type { GatewayDispatchOptions } from '../hooks/useGatewayRealtime';
import { TEMPLATES, createStableId, filterProjects, getTemplateById } from '../utils/studioEngine';

interface VaultMemoryViewProps {
  projects: StudioProject[];
  activeProjectId: string;
  memory: MemoryTierSnapshot;
  onLoadProject: (project: StudioProject) => void;
  onDeleteProject: (id: string) => void;
  onCloneProject?: (project: StudioProject) => void;
  onUpdateMemory?: (nextMemory: MemoryTierSnapshot) => void;
  onDispatchAndWait?: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
}

export function VaultMemoryView({
  projects,
  activeProjectId,
  memory,
  onLoadProject,
  onDeleteProject,
  onCloneProject,
  onUpdateMemory,
  onDispatchAndWait,
}: VaultMemoryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [templateFilter, setTemplateFilter] = useState<TemplateId | 'all'>('all');
  const [busyProjectId, setBusyProjectId] = useState<string | null>(null);
  const [memoryBusy, setMemoryBusy] = useState(false);
  const [newHookText, setNewHookText] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const visibleProjects = filterProjects(projects, searchQuery, templateFilter);

  async function handleGenerateNextEpisode(proj: StudioProject) {
    if (!onDispatchAndWait) return;
    setBusyProjectId(proj.id);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'next_episode',
        label: `Další díl: ${proj.title.slice(0, 42)}`,
        projectId: proj.id,
        payload: { projectId: proj.id },
      });
      const created = completed.result?.project as StudioProject | undefined;
      if (created) {
        onLoadProject(created);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Vygenerování dalšího dílu selhalo.');
    } finally {
      setBusyProjectId(null);
    }
  }

  function handleDuplicateProject(proj: StudioProject) {
    if (!onCloneProject) return;
    const cloned: StudioProject = {
      ...structuredClone(proj),
      id: createStableId('proj'),
      title: `${proj.title} (Kopie)`,
      createdAt: new Date().toISOString(),
    };
    onCloneProject(cloned);
    setStatusMessage(`Projekt „${proj.title}“ byl naklonován do Trezoru.`);
  }

  async function handleRefreshCachePrefix() {
    setMemoryBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/memory/cache/refresh', { method: 'POST' });
      const data = (await res.json()) as { memory?: MemoryTierSnapshot; error?: string };
      if (!res.ok || !data.memory) throw new Error(data.error || 'Přepočet cache selhal.');
      onUpdateMemory?.(data.memory);
      setStatusMessage(
        `Cache prefix přepočítán: ${data.memory.cache.activePrefixTokens.toLocaleString('cs-CZ')} tok. (sleva ${data.memory.cache.discountPercent} %).`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Chyba při přepočtu cache.');
    } finally {
      setMemoryBusy(false);
    }
  }

  async function handleAddEpisodicHook(e: React.FormEvent) {
    e.preventDefault();
    if (!newHookText.trim()) return;
    setMemoryBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/memory/episodic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hookUsed: newHookText.trim() }),
      });
      const data = (await res.json()) as { memory?: MemoryTierSnapshot; error?: string };
      if (!res.ok || !data.memory) throw new Error(data.error || 'Přidání záznamu selhalo.');
      onUpdateMemory?.(data.memory);
      setNewHookText('');
      setStatusMessage('Anti-repetiční hook byl přidán do epizodické paměti.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Chyba při ukládání hooku.');
    } finally {
      setMemoryBusy(false);
    }
  }

  async function handleDeleteEpisodicHook(id: string) {
    try {
      const res = await fetch(`/api/memory/episodic/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json()) as { memory?: MemoryTierSnapshot };
      if (res.ok && data.memory) onUpdateMemory?.(data.memory);
    } catch {
      // Ignore
    }
  }

  async function handleSnapshotActiveToFileVault() {
    setMemoryBusy(true);
    setErrorMessage(null);
    try {
      const res = await fetch('/api/memory/file-vault/snapshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: activeProjectId }),
      });
      const data = (await res.json()) as { memory?: MemoryTierSnapshot; error?: string };
      if (!res.ok || !data.memory) throw new Error(data.error || 'Snímek selhal.');
      onUpdateMemory?.(data.memory);
      setStatusMessage('Aktivní projekt uložen jako snímek do Souborové paměti (R2).');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Snímek do R2 selhal.');
    } finally {
      setMemoryBusy(false);
    }
  }

  function handleDownloadBiblesBundle() {
    const bundle = {
      exportedAt: new Date().toISOString(),
      characterBibles: TEMPLATES.map((t) => ({
        templateId: t.id,
        title: t.title,
        characterBible: t.characterBible,
      })),
      memory,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'edc_character_bibles_memory.json';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8 space-y-8">
      {/* Media Trezor */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
              Media Trezor & Třívrstvá paměť
            </h1>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Uložené scénáře, storyboardy a historie hooků bránící opakování vtipů napříč sériemi
            </p>
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Celkem projektů: {projects.length}
          </div>
        </div>

        {statusMessage && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
            {statusMessage}
          </div>
        )}
        {errorMessage && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200">
            {errorMessage}
          </div>
        )}

        {/* Search and template filter */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Hledat v trezoru podle názvu, série nebo tématu…"
              aria-label="Hledat projekty v trezoru"
              className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] py-2 pl-9 pr-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="vault-tpl-filter" className="text-xs text-slate-500 dark:text-slate-400">
              Šablona:
            </label>
            <select
              id="vault-tpl-filter"
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value as TemplateId | 'all')}
              className="rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-800 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="all">Všech 6 šablon</option>
              {TEMPLATES.map((tpl) => (
                <option key={tpl.id} value={tpl.id}>
                  {tpl.order}. {tpl.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Projects list */}
        {visibleProjects.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Žádný projekt neodpovídá zadanému filtru.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {visibleProjects.map((proj) => {
              const tpl = getTemplateById(proj.templateId);
              const isCurrent = proj.id === activeProjectId;
              const isGeneratingNext = busyProjectId === proj.id;
              return (
                <div
                  key={proj.id}
                  className={`flex flex-col justify-between rounded-2xl border p-4 transition-colors ${
                    isCurrent
                      ? 'border-blue-500/60 bg-blue-600/10'
                      : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822]'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {proj.title}
                      </h2>
                      <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0">
                        YPP {proj.yppAudit.score}/100
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {tpl.title} · {proj.format} · {proj.modelUsed} ·{' '}
                      <span className="font-mono tabular-nums">{proj.tokensUsed} tok.</span>
                    </div>
                    <p className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">{proj.topicPrompt}</p>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 dark:border-white/[0.06] pt-3">
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {proj.createdAt.slice(0, 10)}
                    </span>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onDeleteProject(proj.id)}
                        aria-label={`Smazat projekt ${proj.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>

                      {onCloneProject && (
                        <button
                          type="button"
                          onClick={() => handleDuplicateProject(proj)}
                          title="Naklonovat projekt"
                          aria-label={`Klonovat projekt ${proj.title}`}
                          className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
                        >
                          <CopyPlus className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}

                      {onDispatchAndWait && (
                        <button
                          type="button"
                          disabled={busyProjectId !== null}
                          onClick={() => void handleGenerateNextEpisode(proj)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
                        >
                          {isGeneratingNext ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{isGeneratingNext ? 'Generuji…' : 'Další díl AI'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onLoadProject(proj)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                      >
                        <span>Otevřít v režii</span>
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3-Tier Agentic Memory */}
      <section className="space-y-4">
        <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-50">
          Třívrstvá paměť autonomního agenta
        </h2>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {/* Tier 1: Cache */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Database className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>1. Cache vrstva (Prefixy)</span>
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Udržuje rozpracované storyboardy a sdílený kontext zdrojů pro rychlé iterace.
              </p>
              <div className="pt-2 space-y-1 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                <div>Aktivní prefix: {memory.cache.activePrefixTokens.toLocaleString('cs-CZ')} tok.</div>
                <div>Sleva nad 4 096 tok.: {memory.cache.discountPercent} %</div>
                <div>Poslední koncept: {memory.cache.lastDraftId}</div>
              </div>
            </div>

            <button
              type="button"
              disabled={memoryBusy}
              onClick={() => void handleRefreshCachePrefix()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${memoryBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Přepočítat aktivní prefix</span>
            </button>
          </div>

          {/* Tier 2: Episodic */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <History className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>2. Epizodická paměť (Anti-repetice)</span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Předávané minulé hooky do promptu zabraňují opakování stejného vtipu v sérii.
            </p>
            <form onSubmit={(e) => void handleAddEpisodicHook(e)} className="flex gap-1.5">
              <input
                type="text"
                value={newHookText}
                onChange={(e) => setNewHookText(e.target.value)}
                placeholder="Zakázat / přidat použitý hook…"
                aria-label="Nový záznam epizodické paměti"
                className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={memoryBusy || !newHookText.trim()}
                aria-label="Přidat hook do paměti"
                className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
            <ul className="space-y-2 pt-1 text-xs text-slate-700 dark:text-slate-300">
              {memory.episodic.slice(0, 4).map((ep) => (
                <li
                  key={ep.id}
                  className="flex items-start justify-between gap-2 border-t border-slate-200 dark:border-white/[0.06] pt-1.5"
                >
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-200">{ep.series}:</span>{' '}
                    <span className="text-slate-600 dark:text-slate-400">„{ep.hookUsed}“</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteEpisodicHook(ep.id)}
                    aria-label="Odstranit záznam z epizodické paměti"
                    className="text-slate-400 hover:text-rose-500 shrink-0"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Tier 3: File / R2 Vault */}
          <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3 flex flex-col justify-between">
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <HardDrive className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>3. Souborová paměť (R2 / Bibles)</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Trvalé uložení Character Bibles, zdrojových balíčků a výstupních JSON pro wedikcz/video.
              </p>
              <ul className="space-y-1.5 pt-1 font-mono text-xs text-slate-700 dark:text-slate-300">
                {memory.fileVault.slice(0, 5).map((fv) => (
                  <li key={fv.id} className="flex items-center justify-between gap-2 border-t border-slate-200 dark:border-white/[0.06] pt-1.5">
                    <span className="truncate">{fv.path}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">{fv.sizeLabel}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={memoryBusy}
                onClick={() => void handleSnapshotActiveToFileVault()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Uložit snímek</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadBiblesBundle}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bibles JSON</span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useState } from 'react';
import {
  Layers,
  Play,
  Pause,
  RotateCw,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  ArrowUpRight,
  ArrowUp,
  ArrowDown,
  Eraser,
} from 'lucide-react';
import type {
  BatchJobItem,
  FocusModeId,
  LanguageCode,
  SourceItem,
  TemplateId,
  VideoFormatId,
  VisualStyleId,
} from '../types/studio';
import type { GatewayTransportState } from '../hooks/useGatewayRealtime';
import {
  FORMAT_SPECS,
  TEMPLATES,
  VISUAL_STYLES,
  estimateBatchTotals,
  filterBatchJobs,
  getTemplateById,
  parseBatchTopicLines,
} from '../utils/studioEngine';

interface BatchQueuePanelProps {
  ownerId: string;
  defaultLanguage: LanguageCode;
  defaultFormat: VideoFormatId;
  defaultStyle: VisualStyleId;
  defaultTemplateId: TemplateId;
  studioFocusMode: FocusModeId;
  studioTopicPrompt: string;
  sources: SourceItem[];
  usedTodayTokens: number;
  realtimeBatch?: {
    jobs: BatchJobItem[];
    workerRunning: boolean;
    queuePaused: boolean;
  } | null;
  gatewayTransport?: GatewayTransportState;
  onSyncCompleted?: () => Promise<void> | void;
  onOpenProject: (projectId: string) => void;
}

interface BatchApiResponse {
  jobs: BatchJobItem[];
  workerRunning: boolean;
  queuePaused: boolean;
  error?: string;
}

type QueueFilter = 'all' | 'active' | 'completed' | 'failed';

export function BatchQueuePanel({
  ownerId,
  defaultLanguage,
  defaultFormat,
  defaultStyle,
  defaultTemplateId,
  studioFocusMode,
  studioTopicPrompt,
  sources,
  usedTodayTokens,
  realtimeBatch,
  gatewayTransport,
  onSyncCompleted,
  onOpenProject,
}: BatchQueuePanelProps) {
  const [topicsInput, setTopicsInput] = useState('');
  const [templateId, setTemplateId] = useState<TemplateId>(defaultTemplateId);
  const [format, setFormat] = useState<VideoFormatId>(defaultFormat);
  const [style, setStyle] = useState<VisualStyleId>(defaultStyle);
  const [mode, setMode] = useState<'full' | 'draft'>('full');
  const [thinkingMode, setThinkingMode] = useState(false);
  const [statusFilter, setStatusFilter] = useState<QueueFilter>('all');

  const [jobs, setJobs] = useState<BatchJobItem[]>(() => realtimeBatch?.jobs ?? []);
  const [workerRunning, setWorkerRunning] = useState(() => Boolean(realtimeBatch?.workerRunning));
  const [queuePaused, setQueuePaused] = useState(() => Boolean(realtimeBatch?.queuePaused));
  const [submitting, setSubmitting] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    try {
      const res = await fetch('/api/batch');
      if (!res.ok) return;
      const data = (await res.json()) as BatchApiResponse;
      setJobs(data.jobs ?? []);
      setWorkerRunning(Boolean(data.workerRunning));
      setQueuePaused(Boolean(data.queuePaused));
    } catch {
      // Transient fetch failure ignored during polling
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!realtimeBatch) return;
    setJobs(realtimeBatch.jobs);
    setWorkerRunning(realtimeBatch.workerRunning);
    setQueuePaused(realtimeBatch.queuePaused);
    if (onSyncCompleted) {
      void onSyncCompleted();
    }
  }, [realtimeBatch, onSyncCompleted]);

  const hasLiveSocket = gatewayTransport === 'websocket' || gatewayTransport === 'sse';
  const hasActiveJobs = jobs.some((j) => j.status === 'queued' || j.status === 'running');
  const shouldPoll = !hasLiveSocket && ((!queuePaused && hasActiveJobs) || workerRunning);

  useEffect(() => {
    if (!shouldPoll) return;
    const timer = window.setInterval(async () => {
      await loadQueue();
      if (onSyncCompleted) {
        await onSyncCompleted();
      }
    }, 1800);
    return () => window.clearInterval(timer);
  }, [shouldPoll, loadQueue, onSyncCompleted]);

  const parsedLines = parseBatchTopicLines(topicsInput);
  const batchEstimate = estimateBatchTotals({
    count: parsedLines.length,
    format,
    focusMode: studioFocusMode,
    thinkingMode,
    sources,
    usedTodayTokens,
  });

  const queuedCount = jobs.filter((j) => j.status === 'queued').length;
  const runningCount = jobs.filter((j) => j.status === 'running').length;
  const completedCount = jobs.filter((j) => j.status === 'completed').length;
  const failedCount = jobs.filter((j) => j.status === 'failed').length;
  const finishedCount = completedCount + failedCount;
  const progressPct = jobs.length > 0 ? Math.round((completedCount / jobs.length) * 100) : 0;

  const visibleJobs = filterBatchJobs(jobs, statusFilter);
  const queuedIds = jobs.filter((j) => j.status === 'queued').map((j) => j.id);

  async function applyBatchMutation(url: string, init?: RequestInit) {
    setActionBusy(true);
    setError(null);
    try {
      const res = await fetch(url, init);
      const data = (await res.json()) as BatchApiResponse;
      if (!res.ok) {
        throw new Error(data.error || 'Operace nad frontou selhala.');
      }
      setJobs(data.jobs ?? []);
      setWorkerRunning(Boolean(data.workerRunning));
      setQueuePaused(Boolean(data.queuePaused));
      if (onSyncCompleted) {
        await onSyncCompleted();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operace nad frontou selhala.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleEnqueue(e: React.FormEvent) {
    e.preventDefault();
    if (parsedLines.length === 0) {
      setError('Zadejte alespoň jeden řádek s tématem videa (min. 3 znaky).');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ownerId,
          items: parsedLines.map((line) => ({
            title: line.slice(0, 120),
            topicPrompt: line,
            format,
            style,
            templateId,
            language: defaultLanguage,
            thinkingMode,
            mode,
          })),
        }),
      });
      const data = (await res.json()) as BatchApiResponse;
      if (!res.ok) {
        throw new Error(data.error || 'Nepodařilo se zařadit úlohy do fronty.');
      }
      setJobs(data.jobs ?? []);
      setWorkerRunning(Boolean(data.workerRunning));
      setQueuePaused(Boolean(data.queuePaused));
      setTopicsInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při zařazování dávky.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleFillSamples() {
    const tpl = getTemplateById(templateId);
    setTopicsInput(tpl.sampleTopics.join('\n'));
  }

  function handleAppendStudioTopic() {
    const clean = studioTopicPrompt.trim();
    if (!clean) return;
    setTopicsInput((prev) => (prev.trim() ? `${prev.trim()}\n${clean}` : clean));
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            Dávková fronta videoprodukce
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Sekvenční fronta na pozadí serveru zpracovává úlohy s prioritou a automatickým obnovením po restartu
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
          {gatewayTransport && (
            <>
              <span
                className={
                  gatewayTransport === 'websocket' || gatewayTransport === 'sse'
                    ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                    : 'text-amber-600 dark:text-amber-400'
                }
              >
                {gatewayTransport === 'websocket'
                  ? 'WS Live'
                  : gatewayTransport === 'sse'
                    ? 'SSE Live'
                    : 'Synchronizuji…'}
              </span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>Ve frontě: {queuedCount + runningCount}</span>
          <span aria-hidden="true">·</span>
          <span className="text-emerald-600 dark:text-emerald-400">Dokončeno: {completedCount}</span>
          {failedCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-rose-600 dark:text-rose-400">Chyby: {failedCount}</span>
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Batch composer */}
        <section className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Nová dávka úloh
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs">
              {studioTopicPrompt.trim().length >= 3 && (
                <button
                  type="button"
                  onClick={handleAppendStudioTopic}
                  className="font-medium text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:underline"
                >
                  + Téma ze Studia
                </button>
              )}
              <button
                type="button"
                onClick={handleFillSamples}
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Vložit návrhy šablony
              </button>
            </div>
          </div>

          <form onSubmit={handleEnqueue} className="space-y-4">
            <div>
              <label
                htmlFor="batch-topics"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Témata videí (co řádek, to samostatná úloha — max 20)
              </label>
              <textarea
                id="batch-topics"
                rows={5}
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder={'Epizoda 1: Proč AI startupy nezvládnou mezeru v JSONu\nEpizoda 2: Kolik stojí lokální LLM v Termuxu\nEpizoda 3: Audit pravidel YPP 2026 pro Shorts'}
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                <span>Rozpoznáno úloh: {parsedLines.length}</span>
                {parsedLines.length > 0 && (
                  <span className="font-mono">
                    Odhad: ~{batchEstimate.totalExpectedTokens.toLocaleString('cs-CZ')} tok. (
                    {batchEstimate.totalEstimatedCostCzk.toFixed(2)} Kč · {batchEstimate.modelId})
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="batch-template"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Šablona
                </label>
                <select
                  id="batch-template"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value as TemplateId)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {TEMPLATES.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.order}. {tpl.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="batch-format"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Formát
                </label>
                <select
                  id="batch-format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormatId)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {(Object.keys(FORMAT_SPECS) as VideoFormatId[]).map((id) => (
                    <option key={id} value={id}>
                      {FORMAT_SPECS[id].label} ({FORMAT_SPECS[id].aspectRatio})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="batch-style"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Vizuální styl
                </label>
                <select
                  id="batch-style"
                  value={style}
                  onChange={(e) => setStyle(e.target.value as VisualStyleId)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {VISUAL_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="batch-mode"
                  className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                >
                  Režim generování
                </label>
                <select
                  id="batch-mode"
                  value={mode}
                  onChange={(e) => setMode(e.target.value as 'full' | 'draft')}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="full">Plný scénář & JSON</option>
                  <option value="draft">Rychlý koncept (Draft)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={thinkingMode}
                onChange={(e) => setThinkingMode(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-white/20 text-blue-600 focus:ring-blue-500"
              />
              <span>Aktivovat Thinking Mode (gemini-4-carbon · vyšší přesnost i náklady)</span>
            </label>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || parsedLines.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {submitting
                  ? 'Zařazuji do fronty…'
                  : `Zařadit do fronty (${parsedLines.length})`}
              </span>
            </button>
          </form>
        </section>

        {/* Right: Active & completed jobs list */}
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Stav sekvenční fronty ({jobs.length})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {queuePaused
                  ? 'Fronta je pozastavena'
                  : workerRunning
                    ? 'Zpracovávám další úlohu na pozadí…'
                    : 'Worker připraven'}
              </span>
            </div>

            {/* Queue worker & bulk controls */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={actionBusy}
                onClick={() =>
                  void applyBatchMutation(
                    queuePaused ? '/api/batch/resume' : '/api/batch/pause',
                    { method: 'POST' }
                  )
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  queuePaused
                    ? 'border-blue-500 bg-blue-600/15 text-blue-700 dark:text-blue-300'
                    : 'border-slate-300 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:border-blue-500/50'
                }`}
              >
                {queuePaused ? (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pokračovat</span>
                  </>
                ) : (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pozastavit</span>
                  </>
                )}
              </button>

              {failedCount > 0 && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void applyBatchMutation('/api/batch/retry-all', { method: 'POST' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Opakovat chyby ({failedCount})</span>
                </button>
              )}

              {finishedCount > 0 && (
                <button
                  type="button"
                  disabled={actionBusy}
                  onClick={() =>
                    void applyBatchMutation('/api/batch/finished', { method: 'DELETE' })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                >
                  <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Vyčistit hotové</span>
                </button>
              )}
            </div>
          </div>

          {/* Progress bar + Status filter */}
          {jobs.length > 0 && (
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>Průběh dávky</span>
                  <span>
                    {completedCount} / {jobs.length} ({progressPct} %)
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B0E14]">
                  <div
                    className="h-full bg-blue-600 dark:bg-blue-500 transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                {(
                  [
                    { id: 'all', label: `Vše (${jobs.length})` },
                    { id: 'active', label: `Aktivní (${queuedCount + runningCount})` },
                    { id: 'completed', label: `Dokončené (${completedCount})` },
                    { id: 'failed', label: `Chyby (${failedCount})` },
                  ] as Array<{ id: QueueFilter; label: string }>
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors tabular-nums ${
                      statusFilter === tab.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-[#0B0E14] text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {visibleJobs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {jobs.length === 0
                ? 'Fronta je zatím prázdná. Zadejte vlevo jedno nebo více témat a odešlete je ke zpracování na pozadí.'
                : 'Žádná úloha neodpovídá vybranému filtru.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
              {visibleJobs.map((job) => {
                const queuedIndex = queuedIds.indexOf(job.id);
                const canMoveUp = job.status === 'queued' && queuedIndex > 0;
                const canMoveDown =
                  job.status === 'queued' && queuedIndex >= 0 && queuedIndex < queuedIds.length - 1;

                return (
                  <div
                    key={job.id}
                    className="py-3.5 first:pt-1 last:pb-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        {job.status === 'running' && (
                          <Loader2
                            className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {job.status === 'queued' && (
                          <Clock className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
                        )}
                        {job.status === 'completed' && (
                          <CheckCircle2
                            className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        {job.status === 'failed' && (
                          <AlertCircle
                            className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {job.title}
                        </span>
                      </div>

                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {getTemplateById(job.templateId).title} · {FORMAT_SPECS[job.format].label} ·{' '}
                        {job.thinkingMode ? 'Thinking LRM' : 'Standard'} ·{' '}
                        <span className="font-mono">{job.status}</span>
                      </div>

                      {job.errorMessage && (
                        <p className="text-xs text-rose-600 dark:text-rose-400">
                          {job.errorMessage}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {job.status === 'queued' && (
                        <>
                          <button
                            type="button"
                            disabled={!canMoveUp || actionBusy}
                            onClick={() =>
                              void applyBatchMutation('/api/batch/reorder', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ id: job.id, direction: 'up' }),
                              })
                            }
                            aria-label={`Posunout úlohu ${job.title} výše`}
                            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            disabled={!canMoveDown || actionBusy}
                            onClick={() =>
                              void applyBatchMutation('/api/batch/reorder', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ id: job.id, direction: 'down' }),
                              })
                            }
                            aria-label={`Posunout úlohu ${job.title} níže`}
                            className="rounded-lg p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] disabled:opacity-30 transition-colors"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </>
                      )}

                      {job.status === 'completed' && job.resultProjectId && (
                        <button
                          type="button"
                          onClick={() => onOpenProject(job.resultProjectId!)}
                          className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                        >
                          <span>Otevřít v režii</span>
                          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      )}

                      {job.status === 'failed' && (
                        <button
                          type="button"
                          disabled={actionBusy}
                          onClick={() =>
                            void applyBatchMutation(
                              `/api/batch/retry/${encodeURIComponent(job.id)}`,
                              { method: 'POST' }
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-white/15 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500 transition-colors"
                        >
                          <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Opakovat</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={actionBusy}
                        onClick={() =>
                          void applyBatchMutation(
                            `/api/batch/${encodeURIComponent(job.id)}`,
                            { method: 'DELETE' }
                          )
                        }
                        aria-label={`Odstranit úlohu ${job.title}`}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

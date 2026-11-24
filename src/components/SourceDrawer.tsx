import { useState } from 'react';
import { X, FolderPlus, Trash2, Check, Wand2, Loader2 } from 'lucide-react';
import type { SourceItem } from '../types/studio';

interface SourceDrawerProps {
  open: boolean;
  sources: SourceItem[];
  onClose: () => void;
  onToggleSource: (id: string) => void;
  onAddSource: (input: {
    title: string;
    kind: SourceItem['kind'];
    uriOrSnippet: string;
  }) => Promise<void>;
  onIngestLiveUrl?: (rawInput: string) => Promise<void>;
  onDeleteSource: (id: string) => void;
}

const KIND_LABELS: Record<SourceItem['kind'], string> = {
  repo: 'GitHub Repo',
  url: 'Web URL',
  document: 'Dokument / Poznámka',
  avatar: 'Referenční avatar',
  memory: 'Epizodická paměť',
};

export function SourceDrawer({
  open,
  sources,
  onClose,
  onToggleSource,
  onAddSource,
  onIngestLiveUrl,
  onDeleteSource,
}: SourceDrawerProps) {
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SourceItem['kind']>('url');
  const [uriOrSnippet, setUriOrSnippet] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [ingestingLive, setIngestingLive] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  if (!open) return null;

  const selectedCount = sources.filter((s) => s.selected).length;
  const selectedTokens = sources
    .filter((s) => s.selected)
    .reduce((sum, s) => sum + s.tokenEstimate, 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !uriOrSnippet.trim()) {
      setFormError('Vyplňte prosím název i obsah nebo URL zdroje.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await onAddSource({ title: title.trim(), kind, uriOrSnippet: uriOrSnippet.trim() });
      setTitle('');
      setUriOrSnippet('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Nepodařilo se přidat zdroj.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLiveFetchIngest() {
    if (!onIngestLiveUrl) return;
    const raw = uriOrSnippet.trim();
    if (raw.length < 3) {
      setFormError('Zadejte URL adresu nebo GitHub odkaz do pole níže.');
      return;
    }
    setFormError(null);
    setIngestingLive(true);
    try {
      await onIngestLiveUrl(raw);
      setTitle('');
      setUriOrSnippet('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Živé stažení zdroje selhalo.');
    } finally {
      setIngestingLive(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="source-drawer-title"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822]">
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/[0.08] px-5 py-4">
          <div>
            <h2 id="source-drawer-title" className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Správa připojených zdrojů
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Vybráno {selectedCount} z {sources.length} zdrojů · {selectedTokens.toLocaleString('cs-CZ')} tokenů kontextu
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Zavřít správu zdrojů"
            className="rounded-lg p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5 studio-scroll">
          {/* Add new source form */}
          <form onSubmit={handleSubmit} className="space-y-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Přidat nový zdroj do kontextu</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">Automatický odhad tokenů</span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="src-title" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Název zdroje
                </label>
                <input
                  id="src-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Např. GitHub issue nebo článek k rozboru"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="src-kind" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                  Typ zdroje
                </label>
                <select
                  id="src-kind"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as SourceItem['kind'])}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {Object.entries(KIND_LABELS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="src-snippet" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                URL adresa nebo textový výtah
              </label>
              <textarea
                id="src-snippet"
                rows={2}
                value={uriOrSnippet}
                onChange={(e) => setUriOrSnippet(e.target.value)}
                placeholder="https://... nebo klíčové poznámky, ze kterých má agent vycházet"
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {formError && (
              <p className="text-xs text-rose-600 dark:text-rose-400" role="alert">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {onIngestLiveUrl && (
                <button
                  type="button"
                  disabled={submitting || ingestingLive || uriOrSnippet.trim().length < 3}
                  onClick={() => void handleLiveFetchIngest()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
                >
                  {ingestingLive ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" aria-hidden="true" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  )}
                  <span>{ingestingLive ? 'Stahuji…' : 'Živě načíst & shrnout URL'}</span>
                </button>
              )}

              <button
                type="submit"
                disabled={submitting || ingestingLive}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
              >
                <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? 'Ukládám…' : 'Přidat zdroj'}</span>
              </button>
            </div>
          </form>

          {/* Existing sources list */}
          <div className="space-y-2">
            {sources.map((source) => (
              <div
                key={source.id}
                className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                  source.selected
                    ? 'border-blue-500/40 bg-blue-500/[0.06]'
                    : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/60'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSource(source.id)}
                  aria-pressed={source.selected}
                  className="flex flex-1 items-start gap-3 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                      source.selected
                        ? 'border-blue-500 bg-blue-600 text-white'
                        : 'border-slate-400 dark:border-slate-600 bg-transparent'
                    }`}
                  >
                    {source.selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{source.title}</span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        · {KIND_LABELS[source.kind]} ·{' '}
                        <span className="font-mono tabular-nums">{source.tokenEstimate} tok.</span>
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{source.uriOrSnippet}</p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteSource(source.id)}
                  aria-label={`Odebrat zdroj ${source.title}`}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-white/[0.06] hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end border-t border-slate-200 dark:border-white/[0.08] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 dark:bg-slate-100 px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-colors"
          >
            Hotovo
          </button>
        </div>
      </div>
    </div>
  );
}

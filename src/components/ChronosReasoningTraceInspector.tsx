import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Brain,
  Camera,
  CheckCircle,
  Clock,
  Copy,
  Download,
  Eye,
  Film,
  HardDrive,
  Layers,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Terminal,
  UserCheck,
  Video,
  Wand2,
} from 'lucide-react';
import type {
  AgentRoleKind,
  ProductionReasoningTrace,
  ReasoningTraceStep,
} from '../types/chronos';
import {
  auditTraceForAnomalies,
  exportTraceToMarkdown,
  filterReasoningTraceSteps,
} from '../engines/reasoningTrace';

export interface ChronosReasoningTraceInspectorProps {
  traces: ProductionReasoningTrace[];
  activeTraceId?: string;
  onSelectTraceId: (traceId: string) => void;
  onRunPipeline: (
    directive: string,
    dispatchRender: boolean
  ) => Promise<{ reasoningTrace?: ProductionReasoningTrace }>;
  onOpenGenerator?: () => void;
}

const ROLE_ICONS: Record<AgentRoleKind, React.ElementType> = {
  world_keeper: Brain,
  character_keeper: UserCheck,
  writer: Wand2,
  storyboarder: Layers,
  camera: Camera,
  consistency_keeper: ShieldCheck,
  producer: Video,
  director: Film,
  editor: HardDrive,
  voice: Sparkles,
};

const ROLE_LABELS: Record<AgentRoleKind, string> = {
  world_keeper: 'World Keeper',
  character_keeper: 'Character Keeper',
  writer: 'Writer (MadLipz)',
  storyboarder: 'Storyboarder',
  camera: 'Camera DP',
  consistency_keeper: 'Consistency Guardian',
  producer: 'Producer Prime',
  director: 'Director',
  editor: 'Editor',
  voice: 'Voice & Dubbing',
};

export function ChronosReasoningTraceInspector({
  traces,
  activeTraceId,
  onSelectTraceId,
  onRunPipeline,
  onOpenGenerator,
}: ChronosReasoningTraceInspectorProps) {
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'passed' | 'warning'>('all');
  const [pipelineDirective, setPipelineDirective] = useState(
    'Navrhni a zkontroluj 4sekundový úvodní záběr Makak Prime v Neo-Prague podle kánonu a YPP pravidel.'
  );
  const [dispatchRender, setDispatchRender] = useState(true);
  const [isRunning, setIsRunning] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [auditResult, setAuditResult] = useState<{
    passed: boolean;
    warnings: string[];
    healthScore: number;
  } | null>(null);
  const [showJsonModal, setShowJsonModal] = useState(false);

  // Active trace resolution
  const activeTrace =
    traces.find((t) => t.id === activeTraceId) ?? traces[0] ?? null;

  // Selected step resolution
  const filteredSteps = activeTrace
    ? filterReasoningTraceSteps(activeTrace.steps, {
        query: searchQuery,
        roleFilter,
        statusFilter,
      })
    : [];

  const currentStep =
    activeTrace?.steps.find((s) => s.id === selectedStepId) ??
    filteredSteps[0] ??
    activeTrace?.steps[0] ??
    null;

  async function handleRunPipelineSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pipelineDirective.trim() || isRunning) return;
    setIsRunning(true);
    setAuditResult(null);
    try {
      const res = await onRunPipeline(pipelineDirective.trim(), dispatchRender);
      if (res.reasoningTrace) {
        onSelectTraceId(res.reasoningTrace.id);
        setSelectedStepId(res.reasoningTrace.steps[0]?.id ?? null);
      }
    } finally {
      setIsRunning(false);
    }
  }

  function handleCopyMarkdown() {
    if (!activeTrace) return;
    const md = exportTraceToMarkdown(activeTrace);
    navigator.clipboard.writeText(md).catch(() => {});
    setCopiedNotice(true);
    setTimeout(() => setCopiedNotice(false), 2400);
  }

  function handleDownloadJson() {
    if (!activeTrace) return;
    const blob = new Blob([JSON.stringify(activeTrace, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${activeTrace.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleRunAudit() {
    if (!activeTrace) return;
    const rep = auditTraceForAnomalies(activeTrace);
    setAuditResult(rep);
  }

  return (
    <div className="space-y-6">
      {/* Top Banner & Heading */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800/40 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
              <Activity className="h-3 w-3" aria-hidden="true" />
              REASONING TRACE INSPECTOR
            </span>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {traces.length} zaznamenaných stop
            </span>
          </div>
          <h2 className="mt-1 font-display text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Interní rozhodovací stopa agentní orchestrace
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 max-w-3xl">
            Inspekce vnitřních myšlenkových pochodů, volaných nástrojů a ověřených kotev kánonu pro každý krok 7-stupňového řetězce (World Keeper → Consistency → Producer).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRunAudit}
            disabled={!activeTrace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Auditovat stopu</span>
          </button>
          <button
            type="button"
            onClick={handleCopyMarkdown}
            disabled={!activeTrace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <Copy className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span>{copiedNotice ? 'Zkopírováno!' : 'Kopírovat MD'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            disabled={!activeTrace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <Download className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={() => setShowJsonModal(true)}
            disabled={!activeTrace}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500/40 transition-colors"
          >
            <Terminal className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>Zobrazit Payload</span>
          </button>
        </div>
      </div>

      {/* Audit Banner if active */}
      {auditResult && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            auditResult.passed
              ? 'border-emerald-500/40 bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200'
              : 'border-amber-500/40 bg-amber-50/50 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center justify-between font-semibold">
            <span className="flex items-center gap-2">
              {auditResult.passed ? (
                <CheckCircle className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
              )}
              {auditResult.passed
                ? `Audit stopy úspěšně schválen (Skóre zdraví: ${auditResult.healthScore} / 100)`
                : `Audit odhalil ${auditResult.warnings.length} upozornění (Skóre zdraví: ${auditResult.healthScore} / 100)`}
            </span>
            <button
              type="button"
              onClick={() => setAuditResult(null)}
              className="text-[11px] underline opacity-80 hover:opacity-100"
            >
              Zavřít
            </button>
          </div>
          {auditResult.warnings.length > 0 && (
            <ul className="mt-2 list-disc list-inside space-y-0.5 text-[11px]">
              {auditResult.warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}

      {/* Run Pipeline Trigger Bar */}
      <form
        onSubmit={handleRunPipelineSubmit}
        className="rounded-xl border border-indigo-500/30 bg-white dark:bg-[#121622] p-4 shadow-xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="trace-pipeline-input"
            className="text-xs font-semibold text-slate-900 dark:text-white flex items-center gap-1.5"
          >
            <Play className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
            <span>Spustit novou orchestraci se živým trasováním kroků:</span>
          </label>
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={dispatchRender}
              onChange={(e) => setDispatchRender(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Zahrnout dispečink GPU renderu</span>
          </label>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row">
          <input
            id="trace-pipeline-input"
            type="text"
            value={pipelineDirective}
            onChange={(e) => setPipelineDirective(e.target.value)}
            placeholder="Zadejte produkční směrnici k ověření agentním řetězcem…"
            className="flex-1 rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3.5 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isRunning || !pipelineDirective.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors shrink-0"
          >
            {isRunning ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isRunning ? 'Trasuji orchestraci…' : 'Spustit 7-stupňovou stopu'}</span>
          </button>
        </div>
      </form>

      {/* Trace Selector & High-level Metrics */}
      <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-4 shadow-xs space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex-1">
            <label
              htmlFor="active-trace-select"
              className="text-[11px] font-mono text-slate-500 dark:text-slate-400 block mb-1"
            >
              VYBERTE PRODUKČNÍ STOPU K ANALÝZE:
            </label>
            <select
              id="active-trace-select"
              value={activeTrace?.id || ''}
              onChange={(e) => {
                onSelectTraceId(e.target.value);
                const targetTrace = traces.find((t) => t.id === e.target.value);
                if (targetTrace) setSelectedStepId(targetTrace.steps[0]?.id ?? null);
              }}
              className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
            >
              {traces.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.traceTitle} ({t.steps.length} kroků · {t.totalDurationMs} ms · {Math.round(t.overallConfidence * 100)} % důvěra)
                </option>
              ))}
            </select>
          </div>

          {activeTrace && (
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums shrink-0 pt-1">
              <div className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 border border-slate-200 dark:border-white/5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">CELKOVÝ ČAS</span>
                <strong className="text-sm text-slate-900 dark:text-white flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" />
                  {activeTrace.totalDurationMs} ms
                </strong>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 border border-slate-200 dark:border-white/5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">DŮVĚRA</span>
                <strong className="text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {Math.round(activeTrace.overallConfidence * 100)} %
                </strong>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-white/5 px-3 py-2 border border-slate-200 dark:border-white/5">
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block">STAV ORCHESTRACE</span>
                <strong className="text-sm text-indigo-600 dark:text-indigo-400">
                  {activeTrace.status.toUpperCase()}
                </strong>
              </div>
            </div>
          )}
        </div>

        {activeTrace?.dispatchedJobId && (
          <div className="flex items-center justify-between rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900/50 p-2.5 text-xs">
            <span className="text-indigo-900 dark:text-indigo-200 font-mono">
              Navázaná GPU inferenční úloha: <strong>#{activeTrace.dispatchedJobId}</strong>
            </span>
            {onOpenGenerator && (
              <button
                type="button"
                onClick={onOpenGenerator}
                className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 underline hover:no-underline"
              >
                Otevřít v Generačním Studiu →
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Inspection Grid: Left Step Navigator, Right Cognitive Inspector */}
      {activeTrace ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Interactive Steps List (5 cols) */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 font-mono">
                Kroky agentního řetězce ({filteredSteps.length} / {activeTrace.steps.length})
              </h3>
              <span className="text-[10px] text-slate-400">Kliknutím otevřete detail</span>
            </div>

            {/* Filter controls */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filtrovat kroky…"
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] pl-8 pr-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 focus:outline-none"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filtr podle role agenta"
                className="rounded-lg border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0E121B] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">Všechny role</option>
                <option value="world_keeper">World Keeper</option>
                <option value="character_keeper">Character Keeper</option>
                <option value="writer">Writer</option>
                <option value="storyboarder">Storyboarder</option>
                <option value="camera">Camera DP</option>
                <option value="consistency_keeper">Consistency</option>
                <option value="producer">Producer</option>
              </select>
            </div>

            {/* Stepper list */}
            <div className="space-y-2">
              {filteredSteps.map((step) => {
                const Icon = ROLE_ICONS[step.role] || Brain;
                const isSelected = currentStep?.id === step.id;

                return (
                  <button
                    key={step.id}
                    type="button"
                    onClick={() => setSelectedStepId(step.id)}
                    className={`w-full text-left rounded-xl border p-3 transition-all ${
                      isSelected
                        ? 'border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/40 shadow-xs ring-1 ring-indigo-500/50'
                        : 'border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] hover:border-slate-300 dark:hover:border-white/20'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`flex h-6 w-6 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                            isSelected
                              ? 'bg-indigo-600 text-white'
                              : 'bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {step.stepNumber}
                        </span>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <Icon className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span className="text-xs font-semibold text-slate-900 dark:text-white">
                              {step.agentName}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                            {ROLE_LABELS[step.role] || step.role}
                          </span>
                        </div>
                      </div>

                      <div className="text-right font-mono text-[11px] tabular-nums">
                        <span className="text-slate-500 dark:text-slate-400 block">{step.elapsedMs} ms</span>
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                          {Math.round(step.confidence * 100)} %
                        </span>
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 font-medium line-clamp-1">
                      {step.stepName}
                    </p>

                    <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2 italic">
                      „{step.thought}“
                    </p>

                    {step.toolInvoked && (
                      <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-white/5 pt-1.5">
                        <span className="truncate text-indigo-600 dark:text-indigo-400">
                          ⚙ {step.toolInvoked}
                        </span>
                        <span>{step.status === 'passed' ? '✓ Ověřeno' : '⚠ Varování'}</span>
                      </div>
                    )}
                  </button>
                );
              })}

              {filteredSteps.length === 0 && (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500">
                  Žádný krok neodpovídá zadanému filtru.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Detailed Cognitive Inspector (7 cols) */}
          <div className="lg:col-span-7">
            {currentStep ? (
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-5 shadow-xs space-y-5">
                {/* Step Header */}
                <div className="border-b border-slate-200 dark:border-white/10 pb-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                      KROK #{currentStep.stepNumber} Z {currentStep.totalSteps} · {currentStep.elapsedMs} ms
                    </span>
                    <span className="inline-flex items-center gap-1 rounded bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/40 px-2 py-0.5 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
                      <CheckCircle className="h-3 w-3" />
                      Důvěra: {Math.round(currentStep.confidence * 100)} %
                    </span>
                  </div>

                  <h3 className="mt-1 font-display text-base font-bold text-slate-900 dark:text-white">
                    {currentStep.stepName}
                  </h3>
                  <div className="mt-1 flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <span>Agent: <strong>{currentStep.agentName}</strong></span>
                    <span>·</span>
                    <span className="font-mono text-[11px]">Role: {currentStep.role}</span>
                  </div>
                </div>

                {/* 1. Internal Cognitive Thought */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Brain className="h-3.5 w-3.5 text-indigo-500" />
                    <span>1. Vnitřní myšlenkový proces (Cognitive Thought):</span>
                  </span>
                  <div className="rounded-lg bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-900/40 p-3.5 text-xs text-slate-800 dark:text-slate-200 leading-relaxed italic">
                    „{currentStep.thought}“
                  </div>
                </div>

                {/* 2. Rationale / Why it matters */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-amber-500" />
                    <span>2. Racionální zdůvodnění (Rationale & Context):</span>
                  </span>
                  <p className="rounded-lg bg-slate-50 dark:bg-[#0E121B] border border-slate-200 dark:border-white/5 p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    {currentStep.rationale}
                  </p>
                </div>

                {/* 3. Decision Taken */}
                <div className="space-y-1.5">
                  <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <CheckCircle className="h-3.5 w-3.5 text-emerald-500" />
                    <span>3. Přijaté rozhodnutí & parametry (Decision):</span>
                  </span>
                  <div className="rounded-lg bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-300/40 dark:border-emerald-800/40 p-3.5 text-xs font-medium text-emerald-900 dark:text-emerald-200 leading-relaxed">
                    {currentStep.decision}
                  </div>
                </div>

                {/* 4. Tool Invocation & Output */}
                {currentStep.toolInvoked && (
                  <div className="space-y-2 border-t border-slate-200 dark:border-white/10 pt-4">
                    <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Terminal className="h-3.5 w-3.5 text-indigo-500" />
                      <span>4. Volaný nástroj & strojový výstup (Tool Execution):</span>
                    </span>

                    <div className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-900 text-slate-100 p-3 font-mono text-[11px] space-y-2">
                      <div className="flex items-center justify-between text-indigo-300 border-b border-white/10 pb-1.5">
                        <span>TOOL: {currentStep.toolInvoked}</span>
                        <span className="text-emerald-400">STATUS: {currentStep.status.toUpperCase()}</span>
                      </div>

                      {currentStep.toolInput && (
                        <div>
                          <span className="text-slate-400 block text-[10px]">ARGUMENTY (INPUT):</span>
                          <pre className="mt-1 overflow-x-auto text-[10px] text-amber-200/90 whitespace-pre-wrap">
                            {JSON.stringify(currentStep.toolInput, null, 2)}
                          </pre>
                        </div>
                      )}

                      {currentStep.toolOutputSnippet && (
                        <div className="border-t border-white/10 pt-1.5">
                          <span className="text-slate-400 block text-[10px]">VÝSTUPNÍ ODPOVĚĎ (OUTPUT):</span>
                          <p className="mt-0.5 text-emerald-300 text-[11px]">
                            {currentStep.toolOutputSnippet}
                          </p>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 5. Verified Anchors & Memory Delta */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 border-t border-slate-200 dark:border-white/10 pt-4">
                  <div>
                    <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 block mb-1.5">
                      Ověřené kotvy kánonu:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {currentStep.anchorsVerified && currentStep.anchorsVerified.length > 0 ? (
                        currentStep.anchorsVerified.map((anchor) => (
                          <span
                            key={anchor}
                            className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-white/10 px-2 py-0.5 font-mono text-[10px] text-slate-700 dark:text-slate-300"
                          >
                            🔒 {anchor}
                          </span>
                        ))
                      ) : (
                        <span className="text-xs text-slate-400 italic">Žádné specifické kotvy</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] font-mono uppercase font-semibold text-slate-500 dark:text-slate-400 block mb-1.5">
                      Pracovní paměť agenta (Working Memory):
                    </span>
                    <pre className="rounded bg-slate-50 dark:bg-[#0E121B] border border-slate-200 dark:border-white/5 p-2 font-mono text-[10px] text-slate-700 dark:text-slate-300 overflow-x-auto">
                      {JSON.stringify(currentStep.workingMemoryDelta || {}, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-12 text-center text-xs text-slate-500">
                Vyberte krok ze seznamu vlevo pro podrobné prozkoumání kognitivní stopy.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-12 text-center text-xs text-slate-500">
          Zatím nebyla zaznamenána žádná produkční stopa. Spusťte 7-stupňovou pipeline výše.
        </div>
      )}

      {/* JSON Payload Modal */}
      {showJsonModal && activeTrace && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#121622] p-6 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white font-mono">
                JSON EXPORT STROJOVÉ STOPY: {activeTrace.id}
              </h3>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
              >
                ✕ Zavřít
              </button>
            </div>
            <pre className="flex-1 mt-4 overflow-auto rounded-lg bg-slate-900 p-4 font-mono text-xs text-emerald-400 whitespace-pre">
              {JSON.stringify(activeTrace, null, 2)}
            </pre>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
              >
                Kopírovat Markdown
              </button>
              <button
                type="button"
                onClick={() => setShowJsonModal(false)}
                className="rounded-lg border border-slate-300 dark:border-white/10 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                Zavřít
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

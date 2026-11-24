import { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Brain,
  CheckCircle2,
  ArrowRight,
  Wrench,
  Rocket,
  Loader2,
} from 'lucide-react';
import type { GatewayRun, StudioProject } from '../types/studio';
import type { GatewayDispatchOptions } from '../hooks/useGatewayRealtime';
import { auditYppCompliance, getTemplateById } from '../utils/studioEngine';
import { autoHealProject } from '../utils/hardcoreEngines';

interface YppAuditViewProps {
  project: StudioProject;
  onUpdateProject?: (updated: StudioProject) => void;
  onProjectCreated?: (created: StudioProject) => void;
  onDispatchAndWait?: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
}

interface DeepAuditResult {
  summary: string;
  criticalRisks: string[];
  actionableFixes: string[];
  recommendedScore: number;
  modelUsed?: string;
}

export function YppAuditView({
  project,
  onUpdateProject,
  onProjectCreated,
  onDispatchAndWait,
}: YppAuditViewProps) {
  const [deepAudit, setDeepAudit] = useState<DeepAuditResult | null>(null);
  const [auditing, setAuditing] = useState(false);
  const [fixing, setFixing] = useState(false);
  const [launchingPlanIdx, setLaunchingPlanIdx] = useState<number | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const liveAudit = auditYppCompliance({
    pipelineJson: project.pipelineJson,
    style: project.style,
    topicPrompt: project.topicPrompt,
  });
  const template = getTemplateById(project.templateId);

  async function handleRunDeepAudit() {
    setAuditing(true);
    setAuditError(null);
    setActionSuccess(null);
    try {
      if (onDispatchAndWait) {
        const completed = await onDispatchAndWait({
          taskType: 'ypp_deep_audit',
          label: `YPP Deep Audit: ${project.title.slice(0, 42)}`,
          projectId: project.id,
          requestedModel: 'gemini-4-hydrogen',
          allowModelFallback: true,
          payload: {
            projectId: project.id,
            pipelineJson: project.pipelineJson,
            style: project.style,
            topicPrompt: project.topicPrompt,
          },
        });
        const auditRes = completed.result?.deepAudit as DeepAuditResult | undefined;
        if (!auditRes) throw new Error('Gateway nevrátila výsledek auditu.');
        setDeepAudit({
          ...auditRes,
          modelUsed: auditRes.modelUsed || completed.effectiveModel || 'gemini-4-hydrogen',
        });
      } else {
        const res = await fetch('/api/studio/ypp-audit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pipelineJson: project.pipelineJson,
            style: project.style,
            topicPrompt: project.topicPrompt,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Hloubkový audit selhal.');
        }
        setDeepAudit(data as DeepAuditResult);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Nepodařilo se spustit audit.');
    } finally {
      setAuditing(false);
    }
  }

  async function handleFixYppRisks() {
    setFixing(true);
    setAuditError(null);
    setActionSuccess(null);
    try {
      if (onDispatchAndWait) {
        const completed = await onDispatchAndWait({
          taskType: 'critic_ai_heal',
          label: `YPP Auto-Oprava: ${project.title.slice(0, 40)}`,
          projectId: project.id,
          payload: {
            projectId: project.id,
            extraNotes: [
              ...liveAudit.recommendations,
              ...(deepAudit?.actionableFixes ?? []),
            ],
          },
        });
        const healed = completed.result?.project as StudioProject | undefined;
        if (healed && onUpdateProject) {
          onUpdateProject(healed);
          setActionSuccess(
            `YPP rizika byla opravena (${completed.effectiveModel}). Nové YPP skóre: ${healed.yppAudit.score}/100.`
          );
        }
      } else if (onUpdateProject) {
        const healed = autoHealProject(project);
        onUpdateProject(healed);
        setActionSuccess(`Deterministická oprava aplikována. YPP skóre: ${healed.yppAudit.score}/100.`);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Oprava YPP rizik selhala.');
    } finally {
      setFixing(false);
    }
  }

  async function handleLaunchContinuationPlan(plan: string, idx: number) {
    if (!onDispatchAndWait || !onProjectCreated) return;
    setLaunchingPlanIdx(idx);
    setAuditError(null);
    setActionSuccess(null);
    try {
      const completed = await onDispatchAndWait({
        taskType: 'next_episode',
        label: `Pokračovací díl: ${plan.slice(0, 44)}`,
        projectId: project.id,
        payload: {
          projectId: project.id,
          directionHint: plan,
        },
      });
      const created = completed.result?.project as StudioProject | undefined;
      if (created) {
        onProjectCreated(created);
      }
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : 'Spuštění pokračovacího dílu selhalo.');
    } finally {
      setLaunchingPlanIdx(null);
    }
  }

  function handleApplyEfficiencyBooster() {
    if (!onUpdateProject) return;
    const healed = autoHealProject(project);
    onUpdateProject(healed);
    setActionSuccess(
      `Optimalizace aplikována: bezpečná zóna titulků, tempo hooku a smyčkový můstek ověřeny (${healed.yppAudit.score}/100).`
    );
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8 space-y-6">
      {/* Header & Score */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            YPP Audit & Monetizace (2025–2027)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Kontrola projektu „{project.title}“ proti pravidlům neautentického obsahu a štítkování syntetických médií
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {onUpdateProject && (
            <button
              type="button"
              disabled={fixing || auditing}
              onClick={() => void handleFixYppRisks()}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] px-3.5 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-blue-500/50 disabled:opacity-50 transition-colors"
            >
              {fixing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Wrench className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              )}
              <span>{fixing ? 'Opravuji rizika AI…' : 'AI Opravit YPP rizika'}</span>
            </button>
          )}

          <button
            type="button"
            disabled={auditing || fixing}
            onClick={() => void handleRunDeepAudit()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            {auditing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Brain className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{auditing ? 'Analyzuji (Deep Thinking)…' : 'Spustit hloubkový AI Audit'}</span>
          </button>
        </div>
      </div>

      {/* 4 Policy Check Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">Celkové YPP skóre</div>
          <div className="font-display text-3xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {liveAudit.score}
            <span className="text-base font-normal text-slate-500 dark:text-slate-400"> / 100</span>
          </div>
          <div className="text-xs text-emerald-600 dark:text-emerald-400">
            Riziko repetitivnosti: {liveAudit.repetitious_risk}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">Červenec 2025 · Inauthentic Content</div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            {liveAudit.policy_2025_inauthentic_check === 'pass' ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500 dark:text-amber-400" aria-hidden="true" />
            )}
            <span>
              {liveAudit.policy_2025_inauthentic_check === 'pass'
                ? 'Splněno'
                : liveAudit.policy_2025_inauthentic_check === 'warning'
                  ? 'Vyžaduje úpravu'
                  : 'Blokováno'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Autorský hlas ({liveAudit.voice_transformation_mode}) a transformace obrazu aktivní.
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">Květen 2026 · Syntetický štítek</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {liveAudit.synthetic_disclosure_required
              ? 'Povinný štítek v přehrávači'
              : 'Stačí popis videa'}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">{liveAudit.synthetic_disclosure_reason}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-2">
          <div className="text-xs text-slate-500 dark:text-slate-400">Únor 2027 · Aktivita & Prahy</div>
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {liveAudit.policy_2027_activity_readiness === 'pass'
              ? 'Připraveno pro sériovou retenci'
              : 'Doplňte smyčku a hook'}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Hook do 2 s a smyčkový konec zvyšují šanci na 8 000 h / 20 mil. zhlédnutí.
          </p>
        </div>
      </div>

      {actionSuccess && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-xs text-emerald-800 dark:text-emerald-200">
          {actionSuccess}
        </div>
      )}

      {/* Deep Thinking Audit Response or Recommendations */}
      {auditError && (
        <div role="alert" className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200">
          {auditError}
        </div>
      )}

      {deepAudit && (
        <section className="rounded-2xl border border-blue-500/35 bg-blue-500/[0.07] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Výsledek hloubkového auditu ({deepAudit.modelUsed || 'gemini-4-hydrogen'} · Deep Thinking)
            </h2>
            <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300 tabular-nums">
              Doporučené skóre: {deepAudit.recommendedScore}/100
            </span>
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-200">{deepAudit.summary}</p>
          {deepAudit.actionableFixes.length > 0 && (
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              {deepAudit.actionableFixes.map((fix, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{fix}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {/* Recommendations from deterministic audit */}
      {liveAudit.recommendations.length > 0 && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.08] p-5 space-y-2">
          <h2 className="font-display text-sm font-semibold text-amber-800 dark:text-amber-200">
            Doporučené úpravy před renderem
          </h2>
          <ul className="space-y-1 text-xs text-amber-900/90 dark:text-amber-100/90">
            {liveAudit.recommendations.map((rec, i) => (
              <li key={i}>• {rec}</li>
            ))}
          </ul>
        </section>
      )}

      {/* 5 Efficiency Boosters + 5 Smart Continuation Plans */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              5 funkcí pro zvýšení efektivity obsahu ({template.title})
            </h2>
            {onUpdateProject && (
              <button
                type="button"
                onClick={handleApplyEfficiencyBooster}
                className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40"
              >
                Aplikovat na projekt
              </button>
            )}
          </div>
          <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
            {template.efficiencyBoosters.map((tip, idx) => (
              <li key={idx} className="flex items-start gap-2.5">
                <span className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                  0{idx + 1}.
                </span>
                <span>{tip}</span>
              </li>
            ))}
          </ol>
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            5 chytrých pokračovacích plánů pro kanál
          </h2>
          <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-300">
            {template.continuationPlans.map((plan, idx) => (
              <li key={idx} className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <ArrowRight className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{plan}</span>
                </div>
                {onDispatchAndWait && onProjectCreated && (
                  <button
                    type="button"
                    disabled={launchingPlanIdx !== null}
                    onClick={() => void handleLaunchContinuationPlan(plan, idx)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2 py-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40 disabled:opacity-50 shrink-0 whitespace-nowrap"
                  >
                    {launchingPlanIdx === idx ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Rocket className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{launchingPlanIdx === idx ? 'Generuji…' : 'Spustit díl'}</span>
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  XCircle,
  BarChart3,
  Cpu,
  Send,
  RotateCw,
  Ban,
  Eraser,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Activity,
  Loader2,
  Clock,
  Radio,
  Zap,
} from 'lucide-react';
import type {
  AnalyticsSummary,
  GatewayRun,
  GatewayTaskType,
  ModelProbeEntry,
  ModelTier,
  StudioProject,
  TraceLogEntry,
} from '../types/studio';
import type { GatewayDispatchOptions, GatewayTransportState } from '../hooks/useGatewayRealtime';
import {
  GATEWAY_TASK_LABELS,
  GATEWAY_TASK_TYPES,
  formatGatewayStatusLabel,
} from '../utils/gatewayEngine';
import {
  computeGatewayHealthMetrics,
  createDefaultVeoWanSpec,
} from '../utils/videoDirectorEngine';

interface AnalyticsResponse {
  traces: TraceLogEntry[];
  summary: AnalyticsSummary;
}

interface AnalyticsViewProps {
  runs: GatewayRun[];
  modelProbes: ModelProbeEntry[];
  transport: GatewayTransportState;
  probingModels: boolean;
  wsPingMs: number | null;
  wsPingHistory: number[];
  lastHeartbeatAt: string | null;
  reconnectCount: number;
  messagesReceived: number;
  projects: StudioProject[];
  activeProjectId: string;
  onTriggerPing: () => void;
  onProbeModels: () => Promise<ModelProbeEntry[]>;
  onDispatchRun: (opts: GatewayDispatchOptions) => Promise<GatewayRun>;
  onRetryRun: (runId: string) => Promise<GatewayRun>;
  onCancelRun: (runId: string) => Promise<GatewayRun>;
  onClearFinishedRuns: () => Promise<void>;
  onOpenProject: (projectId: string) => void;
}

const TIER_META: Record<ModelTier, { label: string; sublabel: string; barClass: string }> = {
  slm: {
    label: 'SLM · Rychlá vrstva',
    sublabel: 'gemini-3.1-flash-lite',
    barClass: 'bg-emerald-500',
  },
  llm: {
    label: 'LLM · Hlavní režie',
    sublabel: 'gemini-4-hydrogen',
    barClass: 'bg-blue-500',
  },
  lrm: {
    label: 'LRM · Thinking Mode',
    sublabel: 'gemini-4-carbon',
    barClass: 'bg-amber-500',
  },
};

function getDefaultPayloadForTask(taskType: GatewayTaskType, projectId: string): string {
  switch (taskType) {
    case 'generate_package':
      return JSON.stringify(
        {
          mode: 'full',
          language: 'cs',
          format: 'kratky',
          style: 'vystrihovankovy',
          templateId: 'komercni_makak',
          focusMode: 'sablony',
          topicPrompt: 'Proč produkční agent potřebuje regenerační API Gateway s backoffem',
          thinkingMode: false,
        },
        null,
        2
      );
    case 'auto_ship':
      return JSON.stringify(
        {
          rawInput: 'https://github.com/wedikcz/video',
          autoRoute: true,
          language: 'cs',
        },
        null,
        2
      );
    case 'regenerate_block':
      return JSON.stringify(
        {
          projectId,
          blockId: 1,
          instruction: 'Zostři úvodní 2s hook a zdůrazni úsporu tokenů.',
        },
        null,
        2
      );
    case 'regenerate_shots':
      return JSON.stringify(
        {
          projectId,
          instruction: 'Přidej dynamické švenky a čitelné textové náhledy do storyboardu.',
        },
        null,
        2
      );
    case 'regenerate_variant':
      return JSON.stringify(
        {
          projectId,
          humorAngle: 'Tech-satira s absurdním srovnáním nákladů',
        },
        null,
        2
      );
    case 'enhance_visual_prompts':
      return JSON.stringify(
        {
          projectId,
          engine: 'ltx_2_5',
        },
        null,
        2
      );
    case 'critic_ai_heal':
      return JSON.stringify(
        {
          projectId,
          issues: ['Ověřit tempo úvodního bloku a YPP originalitu'],
        },
        null,
        2
      );
    case 'ypp_deep_audit':
      return JSON.stringify({ projectId }, null, 2);
    case 'smart_ingest':
      return JSON.stringify(
        {
          rawInput: 'https://github.com/wedikcz/video',
        },
        null,
        2
      );
    case 'next_episode':
      return JSON.stringify(
        {
          projectId,
          angle: 'Pokračování zaměřené na autonomní testy a monitoring produkce',
        },
        null,
        2
      );
    case 'model_probe':
      return '{}';
    case 'veo_director_blueprint':
      return JSON.stringify(
        {
          projectId,
          spec: createDefaultVeoWanSpec(),
        },
        null,
        2
      );
    case 'veo_video_generate':
    case 'veo_video_extend':
      return JSON.stringify(
        {
          projectId,
          spec: createDefaultVeoWanSpec(),
        },
        null,
        2
      );
    case 'veo_keyframe_image':
      return JSON.stringify(
        {
          prompt: 'Makro záběr na papírový model rakety na pracovním stole ve zlaté hodině',
          aspectRatio: '9:16',
        },
        null,
        2
      );
    case 'veo_tts_audio':
      return JSON.stringify(
        {
          dialogueText: 'Tenhle jeden středník nás právě stál půl milionu.',
          voiceName: 'Puck',
          actingStyle: 'český satirický dabing',
          backchannelTags: true,
        },
        null,
        2
      );
    case 'studio_chat':
      return JSON.stringify(
        {
          projectId,
          message: 'Navrhni ostřejší úvodní 2s hook a doporuč formát videa.',
          thinkingMode: false,
        },
        null,
        2
      );
    case 'transcode_video_formats':
      return JSON.stringify(
        {
          projectId,
          formats: ['mp4', 'mov', 'gif'],
        },
        null,
        2
      );
  }
}

function getRunStatusBadgeClass(status: GatewayRun['status']): string {
  switch (status) {
    case 'completed':
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    case 'failed':
      return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
    case 'cancelled':
      return 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30';
    case 'retrying':
    case 'healing':
      return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    default:
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
  }
}

export function AnalyticsView({
  runs,
  modelProbes,
  transport,
  probingModels,
  wsPingMs,
  wsPingHistory,
  lastHeartbeatAt,
  reconnectCount,
  messagesReceived,
  projects,
  activeProjectId,
  onTriggerPing,
  onProbeModels,
  onDispatchRun,
  onRetryRun,
  onCancelRun,
  onClearFinishedRuns,
  onOpenProject,
}: AnalyticsViewProps) {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Interactive Gateway Dispatcher state
  const [taskType, setTaskType] = useState<GatewayTaskType>('model_probe');
  const [selectedProjectId, setSelectedProjectId] = useState<string>(activeProjectId);
  const [requestedModel, setRequestedModel] = useState<string>('gemini-4-hydrogen');
  const [allowFallback, setAllowFallback] = useState(true);
  const [maxAttempts, setMaxAttempts] = useState(3);
  const [webhookUrl, setWebhookUrl] = useState('');
  const [payloadText, setPayloadText] = useState<string>(() =>
    getDefaultPayloadForTask('model_probe', activeProjectId)
  );
  const [dispatching, setDispatching] = useState(false);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [gatewaySuccess, setGatewaySuccess] = useState<string | null>(null);
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});
  const [showCapabilities, setShowCapabilities] = useState(false);
  const [capabilitiesJson, setCapabilitiesJson] = useState<Record<string, unknown> | null>(null);

  const prevFinishedCountRef = useRef<number>(0);

  // Live 500ms refresh ticker for WebSocket heartbeat age and active-task elapsed latency
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 500);
    return () => window.clearInterval(id);
  }, []);

  const fetchTraces = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/traces');
      const json = (await res.json()) as AnalyticsResponse & { error?: string };
      if (!res.ok) {
        throw new Error(json.error || 'Nepodařilo se načíst záznamy trace logů.');
      }
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chyba při načítání analytiky.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTraces();
  }, [fetchTraces]);

  // Keep trace logs synced automatically when Gateway runs complete/fail
  useEffect(() => {
    const finishedCount = runs.filter((r) => r.status === 'completed' || r.status === 'failed').length;
    if (finishedCount > prevFinishedCountRef.current) {
      prevFinishedCountRef.current = finishedCount;
      void fetchTraces();
    } else {
      prevFinishedCountRef.current = finishedCount;
    }
  }, [runs, fetchTraces]);

  function handleTaskTypeChange(nextTask: GatewayTaskType) {
    setTaskType(nextTask);
    setPayloadText(getDefaultPayloadForTask(nextTask, selectedProjectId));
  }

  function handleProjectChange(nextId: string) {
    setSelectedProjectId(nextId);
    setPayloadText(getDefaultPayloadForTask(taskType, nextId));
  }

  async function handleRunLiveProbe() {
    setGatewayError(null);
    setGatewaySuccess(null);
    try {
      const results = await onProbeModels();
      const okCount = results.filter((p) => p.ok).length;
      setGatewaySuccess(`Diagnostika dokončena: ${okCount} z ${results.length} konfigurací modelů odpovídá živě.`);
    } catch (err) {
      setGatewayError(err instanceof Error ? err.message : 'Diagnostika modelů selhala.');
    }
  }

  async function handleToggleCapabilities() {
    if (showCapabilities) {
      setShowCapabilities(false);
      return;
    }
    setShowCapabilities(true);
    if (!capabilitiesJson) {
      try {
        const res = await fetch('/api/gateway/capabilities');
        if (res.ok) {
          setCapabilitiesJson((await res.json()) as Record<string, unknown>);
        }
      } catch {
        // Ignore transient capabilities load error
      }
    }
  }

  async function handleDispatchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setDispatching(true);
    setGatewayError(null);
    setGatewaySuccess(null);
    try {
      let parsedPayload: Record<string, unknown> = {};
      if (payloadText.trim()) {
        const parsed = JSON.parse(payloadText);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Payload musí být JSON objekt.');
        }
        parsedPayload = parsed as Record<string, unknown>;
      }

      const run = await onDispatchRun({
        taskType,
        projectId: selectedProjectId || undefined,
        payload: parsedPayload,
        requestedModel,
        allowModelFallback: allowFallback,
        maxAttempts,
        webhookUrl: webhookUrl.trim() || undefined,
      });

      setExpandedRunIds((prev) => ({ ...prev, [run.id]: true }));
      setGatewaySuccess(`Asynchronní běh ${run.id} přijat (202 Accepted) a streamován přes ${transport === 'websocket' ? 'WebSocket' : 'SSE'}.`);
    } catch (err) {
      setGatewayError(err instanceof Error ? err.message : 'Odeslání úlohy do API Gateway selhalo.');
    } finally {
      setDispatching(false);
    }
  }

  const summary = data?.summary;
  const traces = data?.traces ?? [];
  const maxTierTokens = summary
    ? Math.max(
        1,
        summary.tierBreakdown.slm.tokens,
        summary.tierBreakdown.llm.tokens,
        summary.tierBreakdown.lrm.tokens
      )
    : 1;

  const hasFinishedRuns = runs.some(
    (r) => r.status === 'completed' || r.status === 'failed' || r.status === 'cancelled'
  );

  const gatewayHealth = computeGatewayHealthMetrics(runs, wsPingHistory, transport, nowMs);
  const lastHeartbeatAgeSec = lastHeartbeatAt
    ? Math.max(0, (nowMs - Date.parse(lastHeartbeatAt)) / 1000)
    : null;
  const maxPingScale = Math.max(40, gatewayHealth.maxWsPingMs, ...(wsPingHistory.length ? wsPingHistory : [40]));
  const recentTerminalLatencies = runs
    .filter((r) => typeof r.latencyMs === 'number' && r.latencyMs > 0)
    .slice(0, 6);
  const maxTaskBarMs = Math.max(
    1000,
    ...gatewayHealth.activeTasks.map((t) => t.elapsedMs),
    ...recentTerminalLatencies.map((r) => r.latencyMs ?? 0)
  );

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6 sm:px-6 lg:py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 dark:border-white/[0.08] pb-5">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50">
            Analytika, diagnostika modelů & API Gateway
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Živé ověření modelů Gemini, univerzální asynchronní regenerační Gateway (WS/SSE) a historie trace logů
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="gateway-transport-badge"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-mono font-semibold ${
              transport === 'websocket' || transport === 'sse'
                ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            }`}
          >
            <Activity className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {transport === 'websocket'
                ? 'WS /ws/gateway'
                : transport === 'sse'
                  ? 'SSE /api/gateway/stream'
                  : 'Obnovuji spojení…'}
            </span>
          </span>

          <button
            type="button"
            onClick={() => void fetchTraces()}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#131822] px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-100 hover:border-blue-500/50 disabled:opacity-50 transition-colors"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Obnovit logy</span>
          </button>
        </div>
      </div>

      {/* Section 0: Live-Refreshing WebSocket Gateway Health & Per-Active-Task Latency Panel */}
      <section
        aria-labelledby="ws-health-heading"
        data-testid="ws-health-panel"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4">
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className={`mt-1.5 h-2.5 w-2.5 rounded-full shrink-0 ${
                gatewayHealth.healthStatus === 'healthy'
                  ? 'bg-emerald-500'
                  : gatewayHealth.healthStatus === 'degraded'
                    ? 'bg-amber-500'
                    : 'bg-rose-500'
              }`}
            />
            <div>
              <h2
                id="ws-health-heading"
                className="font-display text-base font-semibold text-slate-900 dark:text-slate-50"
              >
                Živý WebSocket Monitor Zdraví & Latencí API Gateway
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Real-time telemetrie kanálu <code className="font-mono">/ws/gateway</code>, heartbeat RTT a živé měření latence každé aktivní úlohy (obnova každých 500 ms)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <span
              data-testid="ws-health-status-label"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                gatewayHealth.healthStatus === 'healthy'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : gatewayHealth.healthStatus === 'degraded'
                    ? 'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-rose-500/35 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {gatewayHealth.healthStatus === 'healthy'
                  ? 'Zdravá (Optimal)'
                  : gatewayHealth.healthStatus === 'degraded'
                    ? 'Zpomalená / Healing'
                    : 'Odpojeno (Reconnect)'}
              </span>
            </span>

            <button
              type="button"
              onClick={onTriggerPing}
              data-testid="ws-ping-now-btn"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <Zap className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>Ping WS teď</span>
            </button>
          </div>
        </div>

        {/* 4 Telemetry Metrics */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/70 p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Aktuální WS Ping (RTT)
            </div>
            <div
              data-testid="ws-rtt-value"
              className="font-mono text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums whitespace-nowrap"
            >
              {wsPingMs !== null ? `${wsPingMs} ms` : '—'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Průměr: {gatewayHealth.avgWsPingMs} ms · Max: {gatewayHealth.maxWsPingMs} ms
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/70 p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Čerstvost spojení & Rámce
            </div>
            <div className="font-mono text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-50 tabular-nums whitespace-nowrap">
              {lastHeartbeatAgeSec !== null ? `${lastHeartbeatAgeSec.toFixed(1)} s` : '—'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Rámce: {messagesReceived} · Reconnect: {reconnectCount}×
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/70 p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Aktivní úlohy & Auto-Heal
            </div>
            <div className="font-mono text-lg sm:text-xl font-bold text-blue-600 dark:text-blue-400 tabular-nums whitespace-nowrap">
              {gatewayHealth.activeCount} aktivních
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              Fronta: {gatewayHealth.queuedCount} · Opravy: {gatewayHealth.totalHeals}×
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/70 p-3.5 space-y-1">
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Latence běhů (Avg / P95)
            </div>
            <div className="font-mono text-lg sm:text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
              {gatewayHealth.avgCompletedLatencyMs > 0
                ? `${(gatewayHealth.avgCompletedLatencyMs / 1000).toFixed(2)} s`
                : '—'}
            </div>
            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              P95: {(gatewayHealth.p95CompletedLatencyMs / 1000).toFixed(2)} s · Úspěšnost:{' '}
              {gatewayHealth.successRatePct}%
            </div>
          </div>
        </div>

        {/* Visual RTT Sparkline + Per-Task Latency Breakdown */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* WS Heartbeat RTT History Visualizer */}
          <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/65 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-200">
                WebSocket Ping RTT historie (posledních {wsPingHistory.length}/20)
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                interval 4 s
              </span>
            </div>

            {wsPingHistory.length === 0 ? (
              <div className="h-20 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
                Čekám na první WebSocket pong rámec…
              </div>
            ) : (
              <div className="h-20 flex items-end gap-1.5 pt-2" aria-label="Graf WebSocket RTT latence">
                {wsPingHistory.map((rtt, idx) => {
                  const pct = Math.max(12, Math.min(100, Math.round((rtt / maxPingScale) * 100)));
                  return (
                    <div
                      key={`${idx}-${rtt}`}
                      title={`Ping #${idx + 1}: ${rtt} ms`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1"
                    >
                      <div
                        className={`w-full rounded-t transition-all ${
                          rtt > 300
                            ? 'bg-rose-500'
                            : rtt > 120
                              ? 'bg-amber-500'
                              : 'bg-emerald-500'
                        }`}
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Per-Active-Task Live Latency Table */}
          <div
            data-testid="ws-active-tasks-panel"
            className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/65 p-4 space-y-3"
          >
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <Clock className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                <span>Latence na aktivní úlohu (živý odpočet ms)</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {gatewayHealth.activeTasks.length} běžících · {recentTerminalLatencies.length} nedávných
              </span>
            </div>

            {gatewayHealth.activeTasks.length > 0 ? (
              <div className="space-y-2.5">
                {gatewayHealth.activeTasks.map((task) => {
                  const barPct = Math.max(
                    8,
                    Math.min(100, Math.round((task.elapsedMs / maxTaskBarMs) * 100))
                  );
                  return (
                    <div
                      key={task.runId}
                      data-testid={`active-task-latency-${task.runId}`}
                      className="rounded-lg border border-blue-500/25 bg-white dark:bg-[#131822] p-2.5 space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="min-w-0 flex-1 truncate font-medium text-slate-900 dark:text-slate-100">
                          {task.label}
                        </div>
                        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums shrink-0">
                          <span className="text-slate-500 dark:text-slate-400">{task.model}</span>
                          <span className="font-bold text-blue-600 dark:text-blue-400">
                            {task.elapsedMs.toLocaleString('cs-CZ')} ms ({(task.elapsedMs / 1000).toFixed(1)} s)
                          </span>
                        </div>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.06]">
                        <div
                          className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                          style={{ width: `${barPct}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span className="truncate">
                          {task.currentStage} ({task.progressPct}%)
                        </span>
                        <span className="shrink-0">
                          Pokus {task.attempt}/{task.maxAttempts} · Poslední krok před{' '}
                          {(task.sinceLastStepMs / 1000).toFixed(1)} s
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : recentTerminalLatencies.length > 0 ? (
              <div className="space-y-2">
                {recentTerminalLatencies.map((r) => {
                  const lat = r.latencyMs ?? 0;
                  const barPct = Math.max(8, Math.min(100, Math.round((lat / maxTaskBarMs) * 100)));
                  return (
                    <div key={r.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                          {r.label}
                        </span>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums shrink-0">
                          {lat.toLocaleString('cs-CZ')} ms ({r.effectiveModel ?? r.requestedModel})
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.06]">
                        <div
                          className={`h-full ${
                            r.status === 'failed' ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                Fronta je aktuálně prázdná — spusťte úlohu níže nebo AI režii pro živé zobrazení latence jednotlivých aktivních úloh.
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Section 1: Live Gemini Model Health Matrix */}
      <section
        aria-labelledby="model-probe-heading"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="model-probe-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
                Živá diagnostika Gemini modelů
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Skutečný serverový test dostupnosti modelů přes <code className="font-mono">@google/genai</code> s reálnými latencemi a chybovými kódy
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleRunLiveProbe()}
            disabled={probingModels}
            data-testid="probe-models-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
          >
            {probingModels ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{probingModels ? 'Testuji modely…' : 'Otestovat modely živě'}</span>
          </button>
        </div>

        {modelProbes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            Zatím neproběhl žádný živý test modelů v této relaci. Klikněte na <strong>Otestovat modely živě</strong> pro ověření funkčnosti{' '}
            <code className="font-mono">gemini-4-hydrogen</code>, <code className="font-mono">gemini-3.1-flash-lite</code> a dalších vrstev.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {modelProbes.map((probe) => (
              <div
                key={`${probe.modelId}-${probe.thinkingLevel}`}
                className={`rounded-xl border p-3.5 space-y-2 ${
                  probe.ok
                    ? 'border-emerald-500/30 bg-emerald-500/5'
                    : 'border-rose-500/30 bg-rose-500/5'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {probe.modelId}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Vrstva: {probe.tier.toUpperCase()} · Thinking: {probe.thinkingLevel}
                      {probe.paidTierExpected ? ' · Placený klíč' : ' · Free / Standard'}
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-mono font-semibold shrink-0 ${
                      probe.ok
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                    }`}
                  >
                    {probe.ok ? (
                      <>
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        OK {probe.httpStatus ?? 200}
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3 w-3" aria-hidden="true" />
                        {probe.httpStatus ? `HTTP ${probe.httpStatus}` : 'Chyba'}
                      </>
                    )}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>Latence: {probe.latencyMs} ms</span>
                  <span>{probe.checkedAt.replace('T', ' ').slice(11, 19)} UTC</span>
                </div>

                {probe.ok && probe.sampleText && (
                  <div className="rounded-lg bg-white/80 dark:bg-[#0B0E14] px-2.5 py-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                    Odpověď: „{probe.sampleText}“
                  </div>
                )}

                {!probe.ok && probe.errorMessage && (
                  <div className="rounded-lg bg-rose-500/10 px-2.5 py-2 text-[11px] leading-relaxed text-rose-700 dark:text-rose-300">
                    <p className="line-clamp-3 break-words">{probe.errorMessage}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 2: Universal Asynchronous Real-Time Regenerative API Gateway */}
      <section
        aria-labelledby="gateway-heading"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/[0.08] pb-4">
          <div>
            <h2 id="gateway-heading" className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
              Univerzální Asynchronní Real-Time Regenerační API Gateway
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Asynchronní fronta <code className="font-mono">202 Accepted</code> s exponenciálním backoffem, automatickým fallbackem modelu, AI Critic auto-healem a WebSocket/SSE streamem
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleCapabilities()}
              className="rounded-xl border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              {showCapabilities ? 'Skrýt API schéma' : 'API Schéma & Endpointy'}
            </button>

            {hasFinishedRuns && (
              <button
                type="button"
                onClick={() => void onClearFinishedRuns()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-rose-400 hover:text-rose-600 dark:hover:text-rose-400 transition-colors"
              >
                <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vyčistit hotové</span>
              </button>
            )}
          </div>
        </div>

        {showCapabilities && (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-4 space-y-2 text-xs">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Dostupné endpointy API Gateway:
            </div>
            <pre className="max-h-56 overflow-auto studio-scroll font-mono text-[11px] text-slate-700 dark:text-slate-300">
              {capabilitiesJson
                ? JSON.stringify(capabilitiesJson, null, 2)
                : 'Načítám /api/gateway/capabilities…'}
            </pre>
          </div>
        )}

        {gatewayError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
            <span>{gatewayError}</span>
          </div>
        )}

        {gatewaySuccess && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-700 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <span>{gatewaySuccess}</span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Interactive Gateway Dispatcher */}
          <form onSubmit={handleDispatchSubmit} className="lg:col-span-5 space-y-3 rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/65 p-4">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Odeslat asynchronní požadavek (<code className="font-mono">POST /api/gateway/dispatch</code>)
            </div>

            <div>
              <label htmlFor="gw-task-type" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                Typ regenerační / produkční úlohy
              </label>
              <select
                id="gw-task-type"
                value={taskType}
                onChange={(e) => handleTaskTypeChange(e.target.value as GatewayTaskType)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {GATEWAY_TASK_TYPES.map((tt) => (
                  <option key={tt} value={tt}>
                    {GATEWAY_TASK_LABELS[tt]} ({tt})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="gw-project" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Cílový projekt
                </label>
                <select
                  id="gw-project"
                  value={selectedProjectId}
                  onChange={(e) => handleProjectChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title.slice(0, 42)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="gw-model" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Primární model
                </label>
                <select
                  id="gw-model"
                  value={requestedModel}
                  onChange={(e) => setRequestedModel(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (LLM)</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (SLM)</option>
                  <option value="gemini-4-carbon">gemini-4-carbon (LRM)</option>
                  <option value="gemini-4-neon">gemini-4-neon (LRM)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="gw-attempts" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Max. pokusů (Retry + Fallback)
                </label>
                <input
                  id="gw-attempts"
                  type="number"
                  min={1}
                  max={5}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(Math.min(5, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-mono text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="gw-webhook" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                  Webhook URL (volitelné HTTPS)
                </label>
                <input
                  id="gw-webhook"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://example.com/hook"
                  className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={allowFallback}
                onChange={(e) => setAllowFallback(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 dark:border-white/20 text-blue-600 focus:ring-blue-500"
              />
              <span>Povolit automatický regenerační fallback modelu při chybě</span>
            </label>

            <div>
              <label htmlFor="gw-payload" className="block text-[11px] text-slate-600 dark:text-slate-400 mb-1">
                JSON Payload
              </label>
              <textarea
                id="gw-payload"
                rows={5}
                value={payloadText}
                onChange={(e) => setPayloadText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={dispatching}
              data-testid="gateway-dispatch-submit"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              {dispatching ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{dispatching ? 'Odesílám do Gateway…' : 'Spustit přes API Gateway (202)'}</span>
            </button>
          </form>

          {/* Right: Live Gateway Run Stream */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                Živý stream běhů API Gateway ({runs.length})
              </h3>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Průběh aktualizován v reálném čase
              </span>
            </div>

            {runs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Zatím nebyl spuštěn žádný asynchronní běh Gateway. Vyberte úlohu vlevo nebo použijte kteroukoli AI akci ve Studiu, Storyboardu, YPP Auditu či Trezoru.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1 studio-scroll">
                {runs.map((run) => {
                  const isActive =
                    run.status === 'queued' ||
                    run.status === 'running' ||
                    run.status === 'retrying' ||
                    run.status === 'healing';
                  const isExpanded = Boolean(expandedRunIds[run.id]);
                  const resultProjectId =
                    run.projectId ||
                    (run.result &&
                    typeof run.result === 'object' &&
                    run.result.project &&
                    typeof (run.result.project as { id?: string }).id === 'string'
                      ? (run.result.project as { id: string }).id
                      : undefined);

                  return (
                    <div
                      key={run.id}
                      className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/70 p-3.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${getRunStatusBadgeClass(run.status)}`}
                            >
                              {formatGatewayStatusLabel(run.status)}
                            </span>
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {run.label}
                            </span>
                          </div>
                          <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {run.currentStage} · {run.effectiveModel ?? run.requestedModel} · Pokus{' '}
                            {run.attempt}/{run.maxAttempts}
                            {run.healCount > 0 ? ` · Heal ${run.healCount}×` : ''}
                            {typeof run.latencyMs === 'number'
                              ? ` · ${(run.latencyMs / 1000).toFixed(2)} s`
                              : ''}
                            {run.tokensUsed > 0 ? ` · ${run.tokensUsed.toLocaleString('cs-CZ')} tok.` : ''}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isActive && (
                            <button
                              type="button"
                              onClick={() => void onCancelRun(run.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 px-2 py-1 text-[11px] font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-500/10 transition-colors"
                            >
                              <Ban className="h-3 w-3" aria-hidden="true" />
                              <span>Zrušit</span>
                            </button>
                          )}

                          {(run.status === 'failed' || run.status === 'cancelled') && (
                            <button
                              type="button"
                              onClick={() => void onRetryRun(run.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[11px] font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 transition-colors"
                            >
                              <RotateCw className="h-3 w-3" aria-hidden="true" />
                              <span>Opakovat</span>
                            </button>
                          )}

                          {run.status === 'completed' && resultProjectId && (
                            <button
                              type="button"
                              onClick={() => onOpenProject(resultProjectId)}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-blue-500 transition-colors"
                            >
                              <span>Projekt</span>
                              <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedRunIds((prev) => ({ ...prev, [run.id]: !prev[run.id] }))
                            }
                            aria-label={isExpanded ? 'Sbalit detaily běhu' : 'Zobrazit detaily běhu'}
                            className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/10"
                          >
                            {isExpanded ? (
                              <ChevronUp className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="h-4 w-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.06]">
                        <div
                          className={`h-full transition-all duration-300 ${
                            run.status === 'failed'
                              ? 'bg-rose-500'
                              : run.status === 'completed'
                                ? 'bg-emerald-500'
                                : 'bg-blue-600 dark:bg-blue-500'
                          }`}
                          style={{ width: `${Math.max(4, run.progressPct)}%` }}
                        />
                      </div>

                      {run.errorMessage && (
                        <div className="rounded-lg bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
                          {run.errorMessage}
                        </div>
                      )}

                      {isExpanded && (
                        <div className="space-y-2 border-t border-slate-200 dark:border-white/[0.06] pt-2 text-[11px]">
                          {run.streamPreview && (
                            <pre className="max-h-24 overflow-y-auto studio-scroll rounded-lg bg-slate-950 p-2 font-mono text-slate-200 whitespace-pre-wrap break-words">
                              {run.streamPreview}
                            </pre>
                          )}
                          <div className="space-y-1">
                            {run.steps.map((s, idx) => (
                              <div
                                key={`${s.timestamp}-${idx}`}
                                className="flex items-start justify-between gap-2 text-slate-600 dark:text-slate-300"
                              >
                                <span>
                                  <strong className="text-slate-900 dark:text-slate-100">{s.step}:</strong>{' '}
                                  {s.detail}
                                </span>
                                <span className="font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
                                  {s.timestamp.slice(11, 19)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-rose-500/35 bg-rose-500/10 p-4 text-xs text-rose-700 dark:text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* 4 KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Celková spotřeba tokenů
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {summary ? summary.totalTokens.toLocaleString('cs-CZ') : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary ? `${summary.successfulRuns} z ${summary.totalRuns} úspěšných běhů` : 'Načítám…'}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Odhadované náklady
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {summary ? `${summary.totalCostCzk.toFixed(2)} Kč` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Včetně LRM / LLM směrování
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Průměrné YPP skóre
          </div>
          <div className="font-display text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            {summary ? `${summary.avgYppScore} / 100` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Pravidla 2025–2027 u úspěšných běhů
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Průměrná latence
          </div>
          <div className="font-display text-2xl font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {summary ? `${(summary.avgLatencyMs / 1000).toFixed(2)} s` : '—'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary ? `${summary.avgLatencyMs} ms na požadavek` : 'Načítám…'}
          </div>
        </div>
      </div>

      {/* Tier distribution */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Rozdělení zátěže podle routeru modelů (SLM / LLM / LRM)
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {(['slm', 'llm', 'lrm'] as ModelTier[]).map((tier) => {
            const meta = TIER_META[tier];
            const stats = summary?.tierBreakdown[tier] ?? { runs: 0, tokens: 0, costCzk: 0 };
            const widthPct = Math.round((stats.tokens / maxTierTokens) * 100);
            return (
              <div
                key={tier}
                className="rounded-xl border border-slate-200 dark:border-white/[0.07] bg-slate-50 dark:bg-[#0B0E14]/70 p-4 space-y-2.5"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {meta.label}
                    </div>
                    <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {meta.sublabel}
                    </div>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-200 tabular-nums">
                    {stats.runs}×
                  </span>
                </div>

                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-white/[0.06]">
                  <div
                    className={`h-full transition-all ${meta.barClass}`}
                    style={{ width: `${Math.max(stats.tokens > 0 ? 6 : 0, widthPct)}%` }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                  <span>{stats.tokens.toLocaleString('cs-CZ')} tok.</span>
                  <span>{stats.costCzk.toFixed(2)} Kč</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Trace logs table */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] overflow-hidden">
        <div className="border-b border-slate-200 dark:border-white/[0.08] px-5 py-4 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Historie backendových trace logů ({traces.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">Zdroj: /api/traces</span>
        </div>

        {loading && traces.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Načítám trace logy ze serveru…
          </div>
        ) : traces.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Zatím nebyly zaznamenány žádné běhy. Vygenerujte projekt ve Studiu, v API Gateway nebo v Dávkové frontě.
          </div>
        ) : (
          <div className="overflow-x-auto studio-scroll">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14]/70 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Čas</th>
                  <th className="px-4 py-3 font-semibold">Projekt</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Model</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Tokeny</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Latence</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">Cena</th>
                  <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">YPP</th>
                  <th className="px-4 py-3 font-semibold whitespace-nowrap">Stav</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/[0.06]">
                {traces.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                      {t.timestamp.replace('T', ' ').slice(0, 16)}
                    </td>
                    <td className="px-4 py-3 max-w-[260px]">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {t.projectTitle}
                      </div>
                      {t.errorMessage && (
                        <div className="text-[11px] text-rose-600 dark:text-rose-400 truncate">
                          {t.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className="font-mono text-slate-700 dark:text-slate-200">
                        {t.modelTier.toUpperCase()}
                      </span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">({t.modelUsed})</span>
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                      {t.totalTokens.toLocaleString('cs-CZ')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-600 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {(t.latencyMs / 1000).toFixed(2)} s
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap">
                      {t.estimatedCostCzk.toFixed(2)} Kč
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {t.status === 'success' ? `${t.yppScore}/100` : '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {t.status === 'success' ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          OK
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 font-medium">
                          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                          Chyba
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Code2,
  Copy,
  Cpu,
  Download,
  Edit3,
  ExternalLink,
  Film,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Radio,
  RefreshCw,
  Save,
  Send,
  Settings,
  ShieldCheck,
  Sliders,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  User,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  LanguageCode,
  SourceItem,
  StudioChatAction,
  StudioChatMessage,
  StudioProject,
  VideoFormatId,
  VisualStyleId,
} from '../types/studio';
import type {
  ActiveChatWsStream,
  GatewayTransportState,
  SendChatWsResult,
} from '../hooks/useGatewayRealtime';
import {
  auditYppCompliance,
  FORMAT_SPECS,
  LANGUAGES,
  VISUAL_STYLES,
} from '../utils/studioEngine';
import {
  CAPABILITY_ROUTING_MATRIX,
  circuitBreaker,
  CustomModelfileSpec,
  generateCustomModelfile,
  ModelBenchmarkResult,
  ModelProfile,
} from '../utils/multiModelRouter';
import {
  applyChatActionToProject,
  getAvailableAssetFormats,
} from '../utils/videoFormatHelpers';

export interface ChatOSViewProps {
  project: StudioProject;
  sources: SourceItem[];
  thinkingMode: boolean;
  transport: GatewayTransportState;
  wsPingMs: number | null;
  wsSendCount: number;
  messagesReceived: number;
  chatStream: ActiveChatWsStream | null;
  onUpdateProject: (updated: StudioProject) => void;
  onSendChatWs: (params: {
    projectId: string;
    message: string;
    modelId?: string;
    thinkingMode?: boolean;
  }) => Promise<SendChatWsResult>;
  onCancelChatWs: () => Promise<void> | void;
  onClearChatWs: (projectId: string) => Promise<void>;
  onOpenStoryboard: () => void;
  onOpenVideoStudio: () => void;
}

interface QuickCommandDef {
  cmd: string;
  label: string;
  desc: string;
  sample: string;
}

const QUICK_COMMANDS: QuickCommandDef[] = [
  {
    cmd: '/hook',
    label: '/hook [nápad]',
    desc: 'Zostřit 2sekundový úvodní hook pro Shorts retenci',
    sample: '/hook Autonomní agent na jeden klik? Jasně, a zítra mi kávovar přepíše Kubernetes.',
  },
  {
    cmd: '/script',
    label: '/script [pokyn]',
    desc: 'Přepsat dabingové repliky s MadLipz CZ rytmem',
    sample: '/script Zkrať text o 15 % a přidej suchou ironickou mikro-pauzu před pointou.',
  },
  {
    cmd: '/storyboard',
    label: '/storyboard [kamera]',
    desc: 'Doladit vizuální prompt, pohyb kamery a styl záběrů',
    sample: '/storyboard Rychlý punch-in zoom na brýle Makaka a hmatatelné papírové stíny.',
  },
  {
    cmd: '/modelfile',
    label: '/modelfile',
    desc: 'Vygenerovat specializovaný profil / Modelfile pro lokální Ollama model',
    sample: '/modelfile',
  },
  {
    cmd: '/benchmark',
    label: '/benchmark',
    desc: 'Otestovat latenci, rychlost tokenů a YPP bezpečnost aktivního modelu',
    sample: '/benchmark',
  },
  {
    cmd: '/ypp',
    label: '/ypp',
    desc: 'Provést rychlou kontrolu pravidel YouTube Partner Program 2025–2027',
    sample: '/ypp',
  },
];

export function ChatOSView({
  project,
  sources: _sources,
  thinkingMode,
  transport,
  wsPingMs,
  wsSendCount,
  messagesReceived,
  chatStream,
  onUpdateProject,
  onSendChatWs,
  onCancelChatWs,
  onClearChatWs,
  onOpenStoryboard,
  onOpenVideoStudio,
}: ChatOSViewProps) {
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [activeSidebarTab, setActiveSidebarTab] = useState<'settings' | 'script' | 'storyboard' | 'modelfile'>('settings');
  const [showSidebar, setShowSidebar] = useState(true);
  const [selectedModelId, setSelectedModelId] = useState<string>('gemini-4-hydrogen');
  const [customModelfile, setCustomModelfile] = useState<CustomModelfileSpec | null>(null);
  const [copiedModelfile, setCopiedModelfile] = useState(false);
  const [benchmarkResult, setBenchmarkResult] = useState<ModelBenchmarkResult | null>(null);
  const [benchmarking, setBenchmarking] = useState(false);

  // Editable block states for on-the-fly script editing
  const [editingBlockId, setEditingBlockId] = useState<number | null>(null);
  const [blockEditText, setBlockEditText] = useState('');
  const [blockEditSubtitle, setBlockEditSubtitle] = useState('');

  // Editable shot states for on-the-fly storyboard editing
  const [editingShotNumber, setEditingShotNumber] = useState<number | null>(null);
  const [shotEditPrompt, setShotEditPrompt] = useState('');
  const [shotEditCamera, setShotEditCamera] = useState('');

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const messages: StudioChatMessage[] = project.chatMessages ?? [];
  const activeProjectStream =
    chatStream && chatStream.projectId === project.id ? chatStream : null;
  const latestAsset = project.videoAssets?.[0];
  const readyFormats = latestAsset
    ? getAvailableAssetFormats(latestAsset)
        .filter((f) => Boolean(f.variant))
        .map((f) => f.shortTag)
    : [];

  const availableModels: ModelProfile[] = [
    ...CAPABILITY_ROUTING_MATRIX.script_coding_synthesis,
    ...CAPABILITY_ROUTING_MATRIX.reasoning_architecture.filter((m) => m.id === 'gemini-4-carbon'),
    ...CAPABILITY_ROUTING_MATRIX.low_latency_speed.filter((m) => m.id === 'gemini-3.1-flash-lite'),
  ];

  const currentCircuit = circuitBreaker.get(selectedModelId);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeProjectStream?.preview]);

  async function handleSend(textOverride?: string) {
    const rawText = (textOverride ?? input).trim();
    if (!rawText || sending) return;

    // Handle slash commands immediately if applicable
    if (rawText === '/modelfile') {
      handleGenerateModelfile();
      setInput('');
      return;
    }
    if (rawText === '/benchmark') {
      void handleRunBenchmark();
      setInput('');
      return;
    }

    if (!textOverride) setInput('');
    setSending(true);
    setErrorMsg(null);
    setStatusBanner(null);

    try {
      const completed = await onSendChatWs({
        projectId: project.id,
        message: rawText,
        modelId: selectedModelId,
        thinkingMode,
      });

      if (completed.project) {
        onUpdateProject(completed.project);
      }
      if (completed.fallbackEngaged && completed.fallbackReason) {
        setStatusBanner(completed.fallbackReason);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Odeslání zprávy přes WebSocket ChatOS kanál selhalo.'
      );
      if (!textOverride) setInput(rawText);
    } finally {
      setSending(false);
    }
  }

  function handleExecuteAction(action: StudioChatAction) {
    if (action.type === 'render_mp4') {
      onOpenVideoStudio();
      return;
    }
    const nextProj = applyChatActionToProject(project, action);
    onUpdateProject(nextProj);
    setStatusBanner(`Akce aplikována do projektu: „${action.label}“`);
  }

  async function handleClearChat() {
    setClearing(true);
    setErrorMsg(null);
    try {
      await onClearChatWs(project.id);
      onUpdateProject({ ...project, chatMessages: [] });
      setStatusBanner('Historie chatu byla vymazána přes WebSocket.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Vymazání selhalo.');
    } finally {
      setClearing(false);
    }
  }

  function handleGenerateModelfile() {
    const spec = generateCustomModelfile({ project });
    setCustomModelfile(spec);
    setActiveSidebarTab('modelfile');
    setShowSidebar(true);
    setStatusBanner(`Vygenerován Modelfile pro model: ${spec.modelName}`);
  }

  async function handleRunBenchmark() {
    setBenchmarking(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/models/benchmark', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelId: selectedModelId,
          testPrompt: 'Benchmark test scénáře a YPP validity',
        }),
      });
      const json = (await res.json()) as { result?: ModelBenchmarkResult; error?: string };
      if (!res.ok || !json.result) throw new Error(json.error || 'Benchmark selhal.');
      setBenchmarkResult(json.result);
      setStatusBanner(`Benchmark dokončen: ${json.result.tokensPerSec} tok/s · YPP ${json.result.yppSafetyScore}/100.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Benchmark selhal.');
    } finally {
      setBenchmarking(false);
    }
  }

  function handleSaveBlockEdit(blockId: number) {
    const blocks = project.pipelineJson.selected_variant.blocks.map((b) =>
      b.block_id === blockId
        ? { ...b, text: blockEditText, subtitle_text: blockEditSubtitle || blockEditText }
        : b
    );
    const nextPipeline = {
      ...project.pipelineJson,
      selected_variant: {
        ...project.pipelineJson.selected_variant,
        blocks,
      },
    };
    const updated: StudioProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      pipelineJson: nextPipeline,
      yppAudit: auditYppCompliance({
        pipelineJson: nextPipeline,
        style: project.style,
        topicPrompt: project.topicPrompt,
      }),
    };
    onUpdateProject(updated);
    setEditingBlockId(null);
    setStatusBanner(`Dabingový blok #${blockId} byl upraven (YPP ${updated.yppAudit.score}/100).`);
  }

  function handleSaveShotEdit(shotNumber: number) {
    const shots = project.shots.map((s) =>
      s.shotNumber === shotNumber
        ? { ...s, visualPrompt: shotEditPrompt, cameraMovement: shotEditCamera }
        : s
    );
    const updated: StudioProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      shots,
    };
    onUpdateProject(updated);
    setEditingShotNumber(null);
    setStatusBanner(`Storyboard záběr #${shotNumber} byl upraven.`);
  }

  function handleUpdateProjectSetting(patch: Partial<StudioProject>) {
    const nextStyle = patch.style ?? project.style;
    const nextTopic = patch.topicPrompt ?? project.topicPrompt;
    const updated: StudioProject = {
      ...project,
      ...patch,
      updatedAt: new Date().toISOString(),
      yppAudit: auditYppCompliance({
        pipelineJson: project.pipelineJson,
        style: nextStyle,
        topicPrompt: nextTopic,
      }),
    };
    onUpdateProject(updated);
    setStatusBanner('Nastavení projektu bylo aktualizováno.');
  }

  return (
    <div
      className="mx-auto max-w-[1360px] px-4 py-6 sm:px-6 lg:py-8 space-y-5"
      data-testid="chatos-view"
    >
      {/* Top Navigation & Context Bar */}
      <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
              <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>CHATOS REŽIE · OBOUSMĚRNÝ WEBSOCKET ORCHESTRÁTOR</span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span
                data-testid="chatos-ws-status"
                className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                  transport === 'websocket'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                <Wifi className="h-3 w-3" aria-hidden="true" />
                <span>
                  {transport === 'websocket'
                    ? `WS Stream Live${wsPingMs !== null ? ` (${wsPingMs} ms)` : ''} · TX ${wsSendCount} / RX ${messagesReceived}`
                    : 'Navazuji WS spojení…'}
                </span>
              </span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                <Radio className="h-2.5 w-2.5" aria-hidden="true" />
                <span>Circuit: {currentCircuit.status}</span>
              </span>
            </div>

            <h1 className="mt-1 font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-50 truncate">
              {project.title}
            </h1>

            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Character Bible: <strong className="text-slate-700 dark:text-slate-200">{project.characterBible.name}</strong> · Formát:{' '}
              <span className="font-mono text-slate-700 dark:text-slate-200">{project.format}</span> · YPP skóre:{' '}
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                {project.yppAudit.score}/100
              </span>{' '}
              · Video: {readyFormats.length > 0 ? readyFormats.join(' / ') : 'připraveno k renderu'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Model Router Selector */}
            <div className="flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 bg-slate-50 dark:bg-[#0B0E14] px-3 py-1.5">
              <Cpu className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
              <label htmlFor="model-select" className="sr-only">
                Aktivní model routeru
              </label>
              <select
                id="model-select"
                value={selectedModelId}
                onChange={(e) => setSelectedModelId(e.target.value)}
                className="bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer"
              >
                {availableModels.map((m) => (
                  <option key={m.id} value={m.id} className="bg-white dark:bg-[#131822]">
                    {m.name} {m.isFreeOrLocal ? '(Free/Local)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleGenerateModelfile}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Modelfile (Ollama)</span>
            </button>

            <button
              type="button"
              onClick={() => void handleRunBenchmark()}
              disabled={benchmarking}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
            >
              {benchmarking ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Zap className="h-3.5 w-3.5 text-amber-500" aria-hidden="true" />
              )}
              <span>Benchmark</span>
            </button>

            <button
              type="button"
              onClick={onOpenStoryboard}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Storyboard</span>
            </button>

            <button
              type="button"
              onClick={onOpenVideoStudio}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
            >
              <Film className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Render MP4</span>
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                disabled={clearing || sending}
                onClick={() => void handleClearChat()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400 disabled:opacity-50 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Vymazat</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowSidebar(!showSidebar)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-white/15 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              <Sliders className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showSidebar ? 'Skrýt panel' : 'Doladit projekt'}</span>
            </button>
          </div>
        </div>

        {/* Quick Command Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
            Příkazy režisérovi:
          </span>
          {QUICK_COMMANDS.map((qc) => (
            <button
              key={qc.cmd}
              type="button"
              disabled={sending}
              onClick={() => void handleSend(qc.sample)}
              className="rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-300 hover:border-blue-500/40 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50 transition-colors text-left"
              title={qc.desc}
            >
              <strong className="font-mono text-blue-600 dark:text-blue-400 mr-1">{qc.cmd}</strong>
              <span>{qc.label.replace(qc.cmd, '').trim() || qc.desc}</span>
            </button>
          ))}
        </div>
      </section>

      {statusBanner && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-xs font-semibold underline hover:no-underline"
          >
            Zavřít
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          data-testid="chatos-error"
          className="flex items-start justify-between gap-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-700 dark:text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-500 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="shrink-0 font-semibold underline hover:no-underline"
          >
            Zavřít
          </button>
        </div>
      )}

      {/* Main Grid: Conversation Feed (Left) + Interactive Fine-Tuning Drawer (Right) */}
      <div className={`grid grid-cols-1 gap-5 ${showSidebar ? 'lg:grid-cols-12' : ''}`}>
        {/* Left Column: Conversational Stream */}
        <div className={`${showSidebar ? 'lg:col-span-7 xl:col-span-8' : 'w-full'} space-y-4`}>
          <section className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] flex flex-col min-h-[520px] max-h-[640px]">
            <div
              className="flex-1 overflow-y-auto p-5 space-y-4 studio-scroll"
              data-testid="chatos-messages"
            >
              {messages.length === 0 && !activeProjectStream && (
                <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center px-4">
                  <div className="h-11 w-11 rounded-2xl bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3">
                    <Sparkles className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    ChatOS má načtený kompletní projekt, skript i Character Bible
                  </h2>
                  <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">
                    Zadejte pokyn nebo klikněte na libovolný příkaz výše. Komunikace běží v reálném čase přes obousměrný WebSocket kanál bez HTTP dotazování.
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={msg.id}
                    data-testid="chatos-message"
                    className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                  >
                    {!isUser && (
                      <div className="h-7 w-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <Bot className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}

                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      <div className="whitespace-pre-wrap break-words">{msg.content}</div>

                      {!isUser && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                        <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-1.5">
                          {msg.suggestedActions.map((act) => (
                            <button
                              key={act.id}
                              type="button"
                              onClick={() => handleExecuteAction(act)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600/10 px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 transition-colors"
                            >
                              <Sparkles className="h-3 w-3" aria-hidden="true" />
                              <span>{act.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      <div
                        className={`mt-1.5 flex flex-wrap items-center gap-2 text-[10px] font-mono ${
                          isUser ? 'text-blue-100/80' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <span>
                          {new Date(msg.createdAt).toLocaleTimeString('cs-CZ', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {msg.modelUsed && <span>· {msg.modelUsed}</span>}
                        {typeof msg.tokensUsed === 'number' && <span>· {msg.tokensUsed} tok.</span>}
                      </div>
                    </div>

                    {isUser && (
                      <div className="h-7 w-7 rounded-lg bg-slate-200 dark:bg-white/10 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                        <User className="h-4 w-4" aria-hidden="true" />
                      </div>
                    )}
                  </div>
                );
              })}

              {activeProjectStream && (
                <div className="flex gap-3 justify-start" data-testid="chatos-ws-streaming-bubble">
                  <div className="h-7 w-7 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 mt-0.5">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  </div>
                  <div className="max-w-[85%] rounded-2xl border border-blue-500/30 bg-blue-500/5 px-4 py-3 text-sm text-slate-800 dark:text-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-3 text-[11px] font-mono text-blue-600 dark:text-blue-400">
                      <span>
                        WS Live Stream ({activeProjectStream.modelUsed})
                      </span>
                      <button
                        type="button"
                        data-testid="chatos-cancel-stream-btn"
                        onClick={() => void onCancelChatWs()}
                        className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/20"
                      >
                        <Square className="h-2.5 w-2.5" aria-hidden="true" />
                        <span>Zastavit</span>
                      </button>
                    </div>
                    <div className="whitespace-pre-wrap break-words">
                      {activeProjectStream.preview
                        ? activeProjectStream.preview.split('---ACTIONS_JSON---')[0]
                        : 'Přijímám streamovaný výstup přes WebSocket…'}
                    </div>
                  </div>
                </div>
              )}

              <div ref={feedEndRef} />
            </div>

            {/* Input Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="border-t border-slate-200 dark:border-white/[0.08] p-3.5 bg-slate-50/70 dark:bg-[#0B0E14]/70 rounded-b-2xl"
            >
              <label htmlFor="chatos-view-input" className="sr-only">
                Zpráva pro ChatOS režiséra
              </label>
              <div className="flex items-end gap-2.5">
                <textarea
                  id="chatos-view-input"
                  data-testid="chatos-input"
                  rows={2}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Napište režijní pokyn, /hook, /script, /modelfile nebo dotaz ke scénáři… (Enter = odeslat přes WS)"
                  className="flex-1 resize-none rounded-xl border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <button
                  type="submit"
                  data-testid="chatos-send-btn"
                  disabled={sending || input.trim().length === 0}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-3 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors shrink-0"
                >
                  {sending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>Odeslat</span>
                </button>
              </div>
            </form>
          </section>
        </div>

        {/* Right Column: Fine-Tuning Drawer / Sidebar */}
        {showSidebar && (
          <aside className="lg:col-span-5 xl:col-span-4 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-4 space-y-4">
              {/* Segmented Sidebar Tabs */}
              <div className="flex rounded-xl bg-slate-100 dark:bg-[#0B0E14] p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('settings')}
                  className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                    activeSidebarTab === 'settings'
                      ? 'bg-white dark:bg-[#131822] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Nastavení
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('script')}
                  className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                    activeSidebarTab === 'script'
                      ? 'bg-white dark:bg-[#131822] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Skript ({project.pipelineJson.selected_variant.blocks.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('storyboard')}
                  className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                    activeSidebarTab === 'storyboard'
                      ? 'bg-white dark:bg-[#131822] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Storyboard ({project.shots.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSidebarTab('modelfile')}
                  className={`flex-1 rounded-lg py-1.5 font-medium transition-colors ${
                    activeSidebarTab === 'modelfile'
                      ? 'bg-white dark:bg-[#131822] text-slate-950 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
                >
                  Modelfile
                </button>
              </div>

              {/* Tab 1: Project Settings Fine-Tuning */}
              {activeSidebarTab === 'settings' && (
                <div className="space-y-4 text-xs">
                  <div>
                    <label htmlFor="settings-format" className="font-semibold text-slate-800 dark:text-slate-200">
                      Formát videa &amp; stopáž:
                    </label>
                    <select
                      id="settings-format"
                      value={project.format}
                      onChange={(e) => handleUpdateProjectSetting({ format: e.target.value as VideoFormatId })}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-slate-900 dark:text-slate-100"
                    >
                      {Object.values(FORMAT_SPECS).map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label} ({f.aspectRatio}, ~{f.targetDurationSec}s)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="settings-style" className="font-semibold text-slate-800 dark:text-slate-200">
                      Vizuální styl scény:
                    </label>
                    <select
                      id="settings-style"
                      value={project.style}
                      onChange={(e) => handleUpdateProjectSetting({ style: e.target.value as VisualStyleId })}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-slate-900 dark:text-slate-100"
                    >
                      {VISUAL_STYLES.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label} — {s.subtitle}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="settings-lang" className="font-semibold text-slate-800 dark:text-slate-200">
                      Jazyk dabingu:
                    </label>
                    <select
                      id="settings-lang"
                      value={project.language}
                      onChange={(e) => handleUpdateProjectSetting({ language: e.target.value as LanguageCode })}
                      className="mt-1 w-full rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-slate-900 dark:text-slate-100"
                    >
                      {LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Character Bible:</span>
                      <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                        {project.characterBible.name}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {project.characterBible.voicePersona}
                    </p>
                    <div className="text-[10px] font-mono text-slate-600 dark:text-slate-300">
                      Zámek: {project.characterBible.continuityLock}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: On-the-Fly Script Editor */}
              {activeSidebarTab === 'script' && (
                <div className="space-y-3 max-h-[440px] overflow-y-auto studio-scroll pr-1">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Klikněte na libovolný blok pro okamžitou editaci textu nebo titulků:
                  </div>

                  {project.pipelineJson.selected_variant.blocks.map((block) => {
                    const isEditing = editingBlockId === block.block_id;
                    return (
                      <div
                        key={block.block_id}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold font-mono text-blue-600 dark:text-blue-400">
                            #{block.block_id} · {block.start_sec}–{block.end_sec}s · {block.role.toUpperCase()}
                          </span>
                          {!isEditing ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBlockId(block.block_id);
                                setBlockEditText(block.text);
                                setBlockEditSubtitle(block.subtitle_text);
                              }}
                              className="text-slate-600 dark:text-slate-300 hover:text-blue-600 flex items-center gap-1"
                            >
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                              <span>Upravit</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveBlockEdit(block.block_id)}
                                className="text-emerald-600 font-semibold flex items-center gap-1"
                              >
                                <Save className="h-3 w-3" aria-hidden="true" />
                                <span>Uložit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingBlockId(null)}
                                className="text-slate-400"
                              >
                                Zrušit
                              </button>
                            </div>
                          )}
                        </div>

                        {!isEditing ? (
                          <div className="text-xs text-slate-800 dark:text-slate-200">
                            <div>{block.text}</div>
                            {block.subtitle_text !== block.text && (
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 italic">
                                Titulek: {block.subtitle_text}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <textarea
                              rows={2}
                              value={blockEditText}
                              onChange={(e) => setBlockEditText(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] p-2 text-xs text-slate-900 dark:text-slate-100"
                              placeholder="Dabingový text repliky"
                            />
                            <input
                              type="text"
                              value={blockEditSubtitle}
                              onChange={(e) => setBlockEditSubtitle(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                              placeholder="Zkrácený titulek na obrazovce"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tab 3: On-the-Fly Storyboard Editor */}
              {activeSidebarTab === 'storyboard' && (
                <div className="space-y-3 max-h-[440px] overflow-y-auto studio-scroll pr-1">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Upravujte záběry, kameru a vizuální prompty pro Veo 3 / Wan 2.2:
                  </div>

                  {project.shots.map((shot) => {
                    const isEditing = editingShotNumber === shot.shotNumber;
                    return (
                      <div
                        key={shot.shotNumber}
                        className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold font-mono text-blue-600 dark:text-blue-400">
                            Záběr #{shot.shotNumber} · {shot.timecode}
                          </span>
                          {!isEditing ? (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingShotNumber(shot.shotNumber);
                                setShotEditPrompt(shot.visualPrompt);
                                setShotEditCamera(shot.cameraMovement);
                              }}
                              className="text-slate-600 dark:text-slate-300 hover:text-blue-600 flex items-center gap-1"
                            >
                              <Edit3 className="h-3 w-3" aria-hidden="true" />
                              <span>Upravit</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleSaveShotEdit(shot.shotNumber)}
                                className="text-emerald-600 font-semibold flex items-center gap-1"
                              >
                                <Save className="h-3 w-3" aria-hidden="true" />
                                <span>Uložit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingShotNumber(null)}
                                className="text-slate-400"
                              >
                                Zrušit
                              </button>
                            </div>
                          )}
                        </div>

                        {!isEditing ? (
                          <div className="text-xs space-y-1 text-slate-800 dark:text-slate-200">
                            <div>
                              <strong>Kamera:</strong> {shot.cameraMovement} ({shot.framing})
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 font-mono">
                              {shot.visualPrompt}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={shotEditCamera}
                              onChange={(e) => setShotEditCamera(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] px-2 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                              placeholder="Pohyb kamery (např. Dolly-in zoom 115%)"
                            />
                            <textarea
                              rows={2}
                              value={shotEditPrompt}
                              onChange={(e) => setShotEditPrompt(e.target.value)}
                              className="w-full rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] p-2 text-xs text-slate-900 dark:text-slate-100"
                              placeholder="Vizuální filmový prompt scény"
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Tab 4: Custom Modelfile Synthesis & Benchmark */}
              {activeSidebarTab === 'modelfile' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Ollama Modelfile Profil:
                    </span>
                    <button
                      type="button"
                      onClick={handleGenerateModelfile}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      <RefreshCw className="h-3 w-3" aria-hidden="true" />
                      <span>Přegenerovat</span>
                    </button>
                  </div>

                  {customModelfile ? (
                    <div className="space-y-3">
                      <div className="relative rounded-xl border border-slate-200 dark:border-white/10 bg-slate-950 p-3 text-[11px] font-mono text-slate-300 max-h-[220px] overflow-y-auto">
                        <pre className="whitespace-pre-wrap">{customModelfile.modelfileContent}</pre>
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard.writeText(customModelfile.modelfileContent);
                            setCopiedModelfile(true);
                            setTimeout(() => setCopiedModelfile(false), 2000);
                          }}
                          className="absolute top-2 right-2 rounded-lg bg-white/10 px-2 py-1 text-[10px] text-white hover:bg-white/20"
                        >
                          {copiedModelfile ? 'Zkopírováno' : 'Kopírovat'}
                        </button>
                      </div>

                      <div className="flex items-center gap-2">
                        <a
                          href={`data:text/plain;charset=utf-8,${encodeURIComponent(customModelfile.modelfileContent)}`}
                          download={`${customModelfile.modelName.replace(':', '_')}.Modelfile`}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Stáhnout .Modelfile</span>
                        </a>
                        <a
                          href={`data:text/plain;charset=utf-8,${encodeURIComponent(customModelfile.launchBashScript)}`}
                          download={`build_${customModelfile.modelName.replace(':', '_')}.sh`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40"
                        >
                          <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Stáhnout build.sh</span>
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-300 dark:border-white/10 p-4 text-center text-xs text-slate-500 dark:text-slate-400">
                      Klikněte na tlačítko <strong>Modelfile (Ollama)</strong> v horní liště pro vygenerování specializovaného lokálního profilu.
                    </div>
                  )}

                  {/* Benchmark Panel */}
                  {benchmarkResult && (
                    <div
                      data-testid="chatos-benchmark-result"
                      className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-1.5 text-xs"
                    >
                      <div className="font-semibold text-emerald-700 dark:text-emerald-300 flex items-center justify-between gap-2">
                        <span>Výsledek benchmarku:</span>
                        <span className="font-mono text-[11px] truncate">{benchmarkResult.modelId}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                        <div>Rychlost: {benchmarkResult.tokensPerSec} tok/s</div>
                        <div>Latence: {benchmarkResult.latencyMs} ms</div>
                        <div>Schema: {benchmarkResult.schemaAdherencePct}%</div>
                        <div>YPP skóre: {benchmarkResult.yppSafetyScore}/100</div>
                      </div>
                      {(benchmarkResult.mode || benchmarkResult.note) && (
                        <div className="pt-1 border-t border-emerald-500/20 text-[10px] text-slate-500 dark:text-slate-400">
                          {benchmarkResult.mode && (
                            <span className="font-mono uppercase mr-1.5 text-emerald-700 dark:text-emerald-300">
                              [{benchmarkResult.mode}]
                            </span>
                          )}
                          {benchmarkResult.note}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}

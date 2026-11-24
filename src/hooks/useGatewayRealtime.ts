import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BatchJobItem,
  ChatWsClientCommand,
  GatewayRealtimeEvent,
  GatewayRun,
  GatewayTaskType,
  MemoryTierSnapshot,
  ModelProbeEntry,
  SourceItem,
  StudioChatMessage,
  StudioProject,
} from '../types/studio';
import { createStableId } from '../utils/studioEngine';
import { upsertGatewayRunIdempotent } from '../utils/gatewayEngine';

export interface GatewayDispatchOptions {
  taskType: GatewayTaskType;
  label?: string;
  projectId?: string;
  payload?: Record<string, unknown>;
  maxAttempts?: number;
  allowModelFallback?: boolean;
  requestedModel?: string;
  webhookUrl?: string;
}

interface UseGatewayRealtimeOptions {
  onVaultUpdated?: (payload: {
    projects: StudioProject[];
    sources: SourceItem[];
    memory: MemoryTierSnapshot;
    usedTodayTokens: number;
  }) => void;
  onBatchUpdated?: (payload: {
    jobs: BatchJobItem[];
    workerRunning: boolean;
    queuePaused: boolean;
  }) => void;
}

export type GatewayTransportState = 'websocket' | 'sse' | 'reconnecting';

export interface ActiveChatWsStream {
  streamId: string;
  requestId: string;
  projectId: string;
  modelUsed: string;
  preview: string;
  userMessage?: StudioChatMessage;
  status: 'connecting' | 'streaming';
}

export interface SendChatWsResult {
  project: StudioProject;
  assistantMessage: StudioChatMessage;
  tokensUsed: number;
  modelUsed: string;
  fallbackEngaged?: boolean;
  fallbackReason?: string;
}

export function useGatewayRealtime(options: UseGatewayRealtimeOptions = {}) {
  const [runs, setRuns] = useState<GatewayRun[]>([]);
  const [modelProbes, setModelProbes] = useState<ModelProbeEntry[]>([]);
  const [transport, setTransport] = useState<GatewayTransportState>('reconnecting');
  const [probingModels, setProbingModels] = useState(false);
  const [wsPingMs, setWsPingMs] = useState<number | null>(null);
  const [wsPingHistory, setWsPingHistory] = useState<number[]>([]);
  const [lastHeartbeatAt, setLastHeartbeatAt] = useState<string | null>(null);
  const [reconnectCount, setReconnectCount] = useState(0);
  const [messagesReceived, setMessagesReceived] = useState(0);
  const [wsSendCount, setWsSendCount] = useState(0);
  const [chatStream, setChatStream] = useState<ActiveChatWsStream | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const lastPingSentAtRef = useRef<number | null>(null);

  const onVaultUpdatedRef = useRef(options.onVaultUpdated);
  const onBatchUpdatedRef = useRef(options.onBatchUpdated);
  onVaultUpdatedRef.current = options.onVaultUpdated;
  onBatchUpdatedRef.current = options.onBatchUpdated;

  const waitersRef = useRef<
    Map<
      string,
      {
        resolve: (run: GatewayRun) => void;
        reject: (err: Error) => void;
      }
    >
  >(new Map());

  const chatWaitersRef = useRef<
    Map<
      string,
      {
        resolve: (res: SendChatWsResult) => void;
        reject: (err: Error) => void;
      }
    >
  >(new Map());

  const wsOpenListenersRef = useRef<Set<(socket: WebSocket) => void>>(new Set());

  const handleEvent = useCallback((evt: GatewayRealtimeEvent) => {
    switch (evt.type) {
      case 'gateway:init': {
        setRuns(evt.runs ?? []);
        setModelProbes(evt.modelProbes ?? []);
        if (onBatchUpdatedRef.current) {
          onBatchUpdatedRef.current({
            jobs: evt.batchQueue ?? [],
            workerRunning: evt.workerRunning,
            queuePaused: evt.queuePaused,
          });
        }
        break;
      }
      case 'run:queued':
      case 'run:updated': {
        setRuns((prev) => upsertGatewayRunIdempotent(prev, evt.run));
        break;
      }
      case 'run:step': {
        setRuns((prev) =>
          prev.map((r) =>
            r.id === evt.runId
              ? {
                  ...r,
                  progressPct: evt.progressPct,
                  currentStage: evt.currentStage,
                  status: evt.status,
                  updatedAt: evt.step.timestamp,
                  steps: [...r.steps, evt.step].slice(-25),
                }
              : r
          )
        );
        break;
      }
      case 'run:chunk': {
        setRuns((prev) =>
          prev.map((r) =>
            r.id === evt.runId
              ? {
                  ...r,
                  streamPreview: evt.preview,
                }
              : r
          )
        );
        break;
      }
      case 'run:completed': {
        setRuns((prev) => upsertGatewayRunIdempotent(prev, evt.run));
        const waiter = waitersRef.current.get(evt.run.id);
        if (waiter) {
          waitersRef.current.delete(evt.run.id);
          waiter.resolve(evt.run);
        }
        break;
      }
      case 'run:failed':
      case 'run:cancelled': {
        setRuns((prev) => upsertGatewayRunIdempotent(prev, evt.run));
        const waiter = waitersRef.current.get(evt.run.id);
        if (waiter) {
          waitersRef.current.delete(evt.run.id);
          waiter.reject(
            new Error(evt.run.errorMessage || (evt.type === 'run:cancelled' ? 'Běh byl zrušen.' : 'Běh Gateway selhal.'))
          );
        }
        break;
      }
      case 'model:probes': {
        setModelProbes(evt.probes);
        break;
      }
      case 'batch:updated': {
        if (onBatchUpdatedRef.current) {
          onBatchUpdatedRef.current({
            jobs: evt.jobs,
            workerRunning: evt.workerRunning,
            queuePaused: evt.queuePaused,
          });
        }
        break;
      }
      case 'vault:updated': {
        if (onVaultUpdatedRef.current) {
          onVaultUpdatedRef.current({
            projects: evt.projects,
            sources: evt.sources,
            memory: evt.memory,
            usedTodayTokens: evt.usedTodayTokens,
          });
        }
        break;
      }
      case 'chat:started': {
        setChatStream({
          streamId: evt.streamId,
          requestId: evt.requestId,
          projectId: evt.projectId,
          modelUsed: evt.modelUsed,
          preview: '',
          userMessage: evt.userMessage,
          status: 'streaming',
        });
        break;
      }
      case 'chat:chunk': {
        setChatStream((prev) =>
          prev && prev.requestId === evt.requestId
            ? {
                ...prev,
                streamId: evt.streamId,
                preview: evt.preview,
                status: 'streaming',
              }
            : {
                streamId: evt.streamId,
                requestId: evt.requestId,
                projectId: evt.projectId,
                modelUsed: prev?.modelUsed ?? 'gemini-4-hydrogen',
                preview: evt.preview,
                status: 'streaming',
              }
        );
        break;
      }
      case 'chat:completed': {
        setChatStream((prev) => (prev?.requestId === evt.requestId ? null : prev));
        const waiter = chatWaitersRef.current.get(evt.requestId);
        if (waiter) {
          chatWaitersRef.current.delete(evt.requestId);
          waiter.resolve({
            project: evt.project,
            assistantMessage: evt.assistantMessage,
            tokensUsed: evt.tokensUsed,
            modelUsed: evt.modelUsed,
            fallbackEngaged: evt.fallbackEngaged,
            fallbackReason: evt.fallbackReason,
          });
        }
        break;
      }
      case 'chat:cancelled': {
        setChatStream((prev) => (prev?.requestId === evt.requestId ? null : prev));
        const waiter = chatWaitersRef.current.get(evt.requestId);
        if (waiter) {
          chatWaitersRef.current.delete(evt.requestId);
          waiter.reject(new Error('Streamování ChatOS bylo zastaveno uživatelem.'));
        }
        break;
      }
      case 'chat:error': {
        setChatStream((prev) => (prev?.requestId === evt.requestId ? null : prev));
        const waiter = chatWaitersRef.current.get(evt.requestId);
        if (waiter) {
          chatWaitersRef.current.delete(evt.requestId);
          waiter.reject(new Error(evt.error || 'Chyba bi-directional ChatOS WebSocket streamu.'));
        }
        break;
      }
    }
  }, []);

  const sendWsPing = useCallback(() => {
    const socket = wsRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      const now = Date.now();
      lastPingSentAtRef.current = now;
      try {
        socket.send(JSON.stringify({ type: 'ping', clientTs: now }));
      } catch {
        // Ignore transient WS send error
      }
    }
  }, []);

  useEffect(() => {
    let disposed = false;
    let ws: WebSocket | null = null;
    let sse: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let wsFailures = 0;

    const connectSseFallback = () => {
      if (disposed || sse) return;
      const es = new EventSource('/api/gateway/stream');
      sse = es;
      const eventTypes: Array<GatewayRealtimeEvent['type']> = [
        'gateway:init',
        'run:queued',
        'run:updated',
        'run:step',
        'run:chunk',
        'run:completed',
        'run:failed',
        'run:cancelled',
        'model:probes',
        'batch:updated',
        'vault:updated',
        'chat:started',
        'chat:chunk',
        'chat:completed',
        'chat:cancelled',
        'chat:error',
      ];
      es.onopen = () => {
        if (!disposed) {
          setTransport('sse');
          setLastHeartbeatAt(new Date().toISOString());
        }
      };
      for (const t of eventTypes) {
        es.addEventListener(t, (e) => {
          try {
            const parsed = JSON.parse((e as MessageEvent).data) as GatewayRealtimeEvent;
            if (!disposed) {
              setMessagesReceived((c) => c + 1);
              setLastHeartbeatAt(new Date().toISOString());
            }
            handleEvent(parsed);
          } catch {
            // Ignore malformed SSE frame
          }
        });
      }
      es.onerror = () => {
        if (!disposed) setTransport('reconnecting');
      };
    };

    const connectWs = () => {
      if (disposed) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws/gateway`);
      ws = socket;
      wsRef.current = socket;

      socket.onopen = () => {
        if (disposed) {
          socket.close();
          return;
        }
        wsFailures = 0;
        setTransport('websocket');
        setLastHeartbeatAt(new Date().toISOString());
        if (sse) {
          sse.close();
          sse = null;
        }
        for (const listener of wsOpenListenersRef.current) {
          listener(socket);
        }
        wsOpenListenersRef.current.clear();
        // Immediate ping + 4s live heartbeat interval
        const now = Date.now();
        lastPingSentAtRef.current = now;
        try {
          socket.send(JSON.stringify({ type: 'ping', clientTs: now }));
        } catch {
          // Ignore send error
        }
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            const ts = Date.now();
            lastPingSentAtRef.current = ts;
            try {
              socket.send(JSON.stringify({ type: 'ping', clientTs: ts }));
            } catch {
              // Ignore
            }
          }
        }, 4000);
      };

      socket.onmessage = (msg) => {
        try {
          const parsed = JSON.parse(String(msg.data)) as {
            type?: string;
            clientTs?: number;
            timestamp?: string;
          };
          if (!disposed) {
            setMessagesReceived((c) => c + 1);
          }
          if (parsed.type === 'pong') {
            const originTs =
              typeof parsed.clientTs === 'number'
                ? parsed.clientTs
                : lastPingSentAtRef.current;
            const rtt = originTs ? Math.max(1, Date.now() - originTs) : 1;
            if (!disposed) {
              setWsPingMs(rtt);
              setWsPingHistory((prev) => [...prev, rtt].slice(-20));
              setLastHeartbeatAt(parsed.timestamp || new Date().toISOString());
            }
            return;
          }
          if (parsed.type) {
            if (!disposed) {
              setLastHeartbeatAt(new Date().toISOString());
            }
            handleEvent(parsed as GatewayRealtimeEvent);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      socket.onclose = () => {
        if (disposed) return;
        wsRef.current = null;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        wsFailures += 1;
        setReconnectCount((c) => c + 1);
        setTransport('reconnecting');
        if (wsFailures >= 2) {
          connectSseFallback();
        }
        const delay = Math.min(5000, 800 * wsFailures);
        reconnectTimer = window.setTimeout(connectWs, delay);
      };

      socket.onerror = () => {
        // Closed handler handles reconnect / SSE fallback
      };
    };

    connectWs();

    return () => {
      disposed = true;
      wsRef.current = null;
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
      if (sse) sse.close();
    };
  }, [handleEvent]);

  const dispatchRun = useCallback(async (opts: GatewayDispatchOptions): Promise<GatewayRun> => {
    const res = await fetch('/api/gateway/dispatch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
    });
    const data = (await res.json()) as { run?: GatewayRun; error?: string };
    if (!res.ok || !data.run) {
      throw new Error(data.error || 'Odeslání úlohy do API Gateway selhalo.');
    }
    setRuns((prev) => upsertGatewayRunIdempotent(prev, data.run!));
    return data.run;
  }, []);

  const dispatchAndWait = useCallback(
    async (opts: GatewayDispatchOptions): Promise<GatewayRun> => {
      const run = await dispatchRun(opts);
      if (run.status === 'completed') return run;
      if (run.status === 'failed' || run.status === 'cancelled') {
        throw new Error(run.errorMessage || 'Úloha v API Gateway selhala.');
      }

      return new Promise<GatewayRun>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          settled = true;
          waitersRef.current.delete(run.id);
          window.clearInterval(fallbackPoll);
        };

        waitersRef.current.set(run.id, {
          resolve: (r) => {
            if (settled) return;
            cleanup();
            resolve(r);
          },
          reject: (e) => {
            if (settled) return;
            cleanup();
            reject(e);
          },
        });

        // Safety poll in case a reconnect happens mid-flight
        const fallbackPoll = window.setInterval(async () => {
          try {
            const res = await fetch(`/api/gateway/runs/${encodeURIComponent(run.id)}`);
            if (!res.ok) return;
            const data = (await res.json()) as { run?: GatewayRun };
            if (!data.run) return;
            setRuns((prev) => upsertGatewayRunIdempotent(prev, data.run!));
            if (data.run.status === 'completed') {
              cleanup();
              resolve(data.run);
            } else if (data.run.status === 'failed' || data.run.status === 'cancelled') {
              cleanup();
              reject(new Error(data.run.errorMessage || 'Úloha v API Gateway selhala.'));
            }
          } catch {
            // Keep waiting for WS/SSE or next poll
          }
        }, 2500);
      });
    },
    [dispatchRun]
  );

  const retryRun = useCallback(async (runId: string) => {
    const res = await fetch(`/api/gateway/runs/${encodeURIComponent(runId)}/retry`, {
      method: 'POST',
    });
    const data = (await res.json()) as { run?: GatewayRun; error?: string };
    if (!res.ok || !data.run) {
      throw new Error(data.error || 'Opakování běhu selhalo.');
    }
    setRuns((prev) => upsertGatewayRunIdempotent(prev, data.run!));
    return data.run;
  }, []);

  const cancelRun = useCallback(async (runId: string) => {
    const res = await fetch(`/api/gateway/runs/${encodeURIComponent(runId)}/cancel`, {
      method: 'POST',
    });
    const data = (await res.json()) as { run?: GatewayRun; error?: string };
    if (!res.ok || !data.run) {
      throw new Error(data.error || 'Zrušení běhu selhalo.');
    }
    setRuns((prev) => upsertGatewayRunIdempotent(prev, data.run!));
    return data.run;
  }, []);

  const clearFinishedRuns = useCallback(async () => {
    const res = await fetch('/api/gateway/runs/finished', { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { runs?: GatewayRun[] };
      if (Array.isArray(data.runs)) {
        setRuns(data.runs);
      }
    }
  }, []);

  const probeModels = useCallback(async (): Promise<ModelProbeEntry[]> => {
    setProbingModels(true);
    try {
      const res = await fetch('/api/gateway/probe-models', { method: 'POST' });
      const data = (await res.json()) as { probes?: ModelProbeEntry[]; error?: string };
      if (!res.ok || !data.probes) {
        throw new Error(data.error || 'Test Gemini modelů selhal.');
      }
      setModelProbes(data.probes);
      return data.probes;
    } finally {
      setProbingModels(false);
    }
  }, []);

  const ensureOpenWs = useCallback((): Promise<WebSocket> => {
    const current = wsRef.current;
    if (current && current.readyState === WebSocket.OPEN) {
      return Promise.resolve(current);
    }
    return new Promise<WebSocket>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        wsOpenListenersRef.current.delete(onOpen);
        reject(new Error('WebSocket spojení s ChatOS orchestrátorem vypršelo. Zkuste to znovu.'));
      }, 6000);
      const onOpen = (socket: WebSocket) => {
        window.clearTimeout(timeout);
        resolve(socket);
      };
      wsOpenListenersRef.current.add(onOpen);
    });
  }, []);

  const sendChatCommandWs = useCallback(
    async (cmd: ChatWsClientCommand): Promise<void> => {
      const socket = await ensureOpenWs();
      socket.send(JSON.stringify(cmd));
      setWsSendCount((c) => c + 1);
    },
    [ensureOpenWs]
  );

  const sendChatMessageWs = useCallback(
    async (params: {
      projectId: string;
      message: string;
      modelId?: string;
      thinkingMode?: boolean;
    }): Promise<SendChatWsResult> => {
      const requestId = createStableId('creq');
      setChatStream({
        streamId: 'pending',
        requestId,
        projectId: params.projectId,
        modelUsed: params.modelId || 'gemini-4-hydrogen',
        preview: '',
        status: 'connecting',
      });

      const responsePromise = new Promise<SendChatWsResult>((resolve, reject) => {
        chatWaitersRef.current.set(requestId, { resolve, reject });
      });

      try {
        await sendChatCommandWs({
          type: 'chat:send',
          requestId,
          projectId: params.projectId,
          message: params.message,
          modelId: params.modelId,
          thinkingMode: params.thinkingMode,
        });
      } catch (err) {
        chatWaitersRef.current.delete(requestId);
        setChatStream(null);
        throw err;
      }

      return responsePromise;
    },
    [sendChatCommandWs]
  );

  const cancelChatStreamWs = useCallback(async () => {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(
      JSON.stringify({
        type: 'chat:cancel',
        streamId: chatStream?.streamId !== 'pending' ? chatStream?.streamId : undefined,
        requestId: chatStream?.requestId,
      } satisfies ChatWsClientCommand)
    );
    setWsSendCount((c) => c + 1);
  }, [chatStream]);

  const clearChatHistoryWs = useCallback(
    async (projectId: string) => {
      await sendChatCommandWs({ type: 'chat:clear', projectId });
    },
    [sendChatCommandWs]
  );

  const activeRuns = runs.filter(
    (r) => r.status === 'queued' || r.status === 'running' || r.status === 'retrying' || r.status === 'healing'
  );

  return {
    runs,
    activeRuns,
    modelProbes,
    transport,
    probingModels,
    wsPingMs,
    wsPingHistory,
    lastHeartbeatAt,
    reconnectCount,
    messagesReceived,
    wsSendCount,
    chatStream,
    triggerPing: sendWsPing,
    dispatchRun,
    dispatchAndWait,
    retryRun,
    cancelRun,
    clearFinishedRuns,
    probeModels,
    sendChatMessageWs,
    cancelChatStreamWs,
    clearChatHistoryWs,
  };
}

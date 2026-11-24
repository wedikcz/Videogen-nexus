import type {
  GatewayRun,
  GatewayTaskType,
} from '../types/studio';
import { isPublicHttpUrl } from './hardcoreEngines';

export const GATEWAY_TASK_TYPES: GatewayTaskType[] = [
  'generate_package',
  'auto_ship',
  'regenerate_block',
  'regenerate_shots',
  'regenerate_variant',
  'enhance_visual_prompts',
  'critic_ai_heal',
  'ypp_deep_audit',
  'smart_ingest',
  'next_episode',
  'model_probe',
  'veo_director_blueprint',
  'veo_video_generate',
  'veo_video_extend',
  'veo_keyframe_image',
  'veo_tts_audio',
  'studio_chat',
  'transcode_video_formats',
];

export const GATEWAY_TASK_LABELS: Record<GatewayTaskType, string> = {
  generate_package: 'Generovat produkční balíček',
  auto_ship: 'All-in-One Auto-Ship',
  regenerate_block: 'Regenerovat dabingový blok',
  regenerate_shots: 'Přerežírovat storyboard a kameru',
  regenerate_variant: 'Přegenerovat variantu úhlu humoru',
  enhance_visual_prompts: 'AI vylepšení vizuálních promptů',
  critic_ai_heal: 'AI sémantická oprava (Critic Heal)',
  ypp_deep_audit: 'Hloubkový YPP 2025–2027 audit',
  smart_ingest: 'Smart-All-to-Video ingest zdroje',
  next_episode: 'Vygenerovat další díl série',
  model_probe: 'Živý test dostupnosti Gemini modelů',
  veo_director_blueprint: 'AI Režie Veo 3 / Wan 2.2 Blueprint',
  veo_video_generate: 'Veo Omni Flash Video Render',
  veo_video_extend: 'Veo Omni Flash Prodloužení (+s)',
  veo_keyframe_image: 'AI Keyframe Snímek (3.1 Image)',
  veo_tts_audio: 'Veo 3 / TTS Synchronizovaný Dabing',
  studio_chat: 'ChatOS Režijní & Produkční Konzultace',
  transcode_video_formats: 'Převod videa (MP4 / MOV / WebM / GIF)',
};

export interface NormalizedDispatchRequest {
  taskType: GatewayTaskType;
  label: string;
  projectId?: string;
  payload: Record<string, unknown>;
  maxAttempts: number;
  allowModelFallback: boolean;
  requestedModel: string;
  webhookUrl?: string;
}

export function isGatewayTaskType(value: unknown): value is GatewayTaskType {
  return typeof value === 'string' && (GATEWAY_TASK_TYPES as string[]).includes(value);
}

export function normalizeGatewayDispatchInput(raw: unknown): {
  ok: true;
  value: NormalizedDispatchRequest;
} | {
  ok: false;
  error: string;
} {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Tělo požadavku musí být JSON objekt.' };
  }

  const body = raw as Record<string, unknown>;
  if (!isGatewayTaskType(body.taskType)) {
    return {
      ok: false,
      error: `Neplatný taskType. Povolené hodnoty: ${GATEWAY_TASK_TYPES.join(', ')}.`,
    };
  }

  const payload =
    body.payload && typeof body.payload === 'object' && !Array.isArray(body.payload)
      ? (body.payload as Record<string, unknown>)
      : {};

  const maxAttemptsRaw = typeof body.maxAttempts === 'number' ? body.maxAttempts : 3;
  const maxAttempts = Math.min(5, Math.max(1, Math.round(maxAttemptsRaw)));

  const allowModelFallback =
    typeof body.allowModelFallback === 'boolean' ? body.allowModelFallback : true;

  let webhookUrl: string | undefined;
  if (typeof body.webhookUrl === 'string' && body.webhookUrl.trim()) {
    const candidate = body.webhookUrl.trim();
    if (!isPublicHttpUrl(candidate)) {
      return {
        ok: false,
        error: 'Neplatná nebo soukromá webhookUrl (lokální a privátní IP jsou blokovány).',
      };
    }
    webhookUrl = candidate;
  }

  const projectId =
    typeof body.projectId === 'string' && body.projectId.trim()
      ? body.projectId.trim()
      : typeof payload.projectId === 'string' && payload.projectId.trim()
        ? payload.projectId.trim()
        : undefined;

  const requestedModel =
    typeof body.requestedModel === 'string' && body.requestedModel.trim()
      ? body.requestedModel.trim()
      : payload.thinkingMode === true
        ? 'gemini-4-carbon'
        : 'gemini-4-hydrogen';

  const customLabel =
    typeof body.label === 'string' && body.label.trim()
      ? body.label.trim().slice(0, 120)
      : GATEWAY_TASK_LABELS[body.taskType];

  return {
    ok: true,
    value: {
      taskType: body.taskType,
      label: customLabel,
      projectId,
      payload,
      maxAttempts,
      allowModelFallback,
      requestedModel,
      webhookUrl,
    },
  };
}

export function computeRetryBackoffMs(attempt: number): number {
  const safeAttempt = Math.max(1, Math.floor(attempt));
  return Math.min(4000, 450 * Math.pow(2, safeAttempt - 1));
}

export function shouldRetryUpstreamError(message: string, httpStatus?: number): boolean {
  if (httpStatus === 429 || (httpStatus !== undefined && httpStatus >= 500)) {
    return true;
  }
  if (httpStatus === 400 || httpStatus === 401 || httpStatus === 403 || httpStatus === 404) {
    return false;
  }
  return /429|RESOURCE_EXHAUSTED|502|503|504|timeout|ETIMEDOUT|ECONNRESET|fetch failed|Prázdná odpověď/i.test(
    message
  );
}

export function selectRegenerativeFallbackModel(
  requestedModel: string,
  errorMessage: string,
  allowFallback: boolean
): string | null {
  if (!allowFallback) return null;

  const isAuthOrQuotaOrNotFound =
    /429|RESOURCE_EXHAUSTED|placený API klíč|403|PERMISSION_DENIED|404|NOT_FOUND|503|UNAVAILABLE/i.test(
      errorMessage
    );
  if (!isAuthOrQuotaOrNotFound) return null;

  if (
    requestedModel === 'gemini-4-carbon' ||
    requestedModel === 'gemini-4-neon' ||
    requestedModel === 'gemini-4-argon'
  ) {
    return 'gemini-4-hydrogen';
  }
  if (requestedModel === 'gemini-3.1-flash-lite') {
    return 'gemini-4-hydrogen';
  }
  if (requestedModel === 'gemini-4-hydrogen') {
    return 'gemini-3.1-flash-lite';
  }
  return null;
}

export function upsertGatewayRunIdempotent(
  runs: GatewayRun[],
  incoming: GatewayRun,
  maxItems = 60
): GatewayRun[] {
  const existingIdx = runs.findIndex((r) => r.id === incoming.id);
  if (existingIdx === -1) {
    return [incoming, ...runs].slice(0, maxItems);
  }
  const existing = runs[existingIdx];
  // Protect against stale out-of-order websocket frames overwriting a newer terminal state
  if (existing.updatedAt > incoming.updatedAt) {
    return runs;
  }
  const next = [...runs];
  next[existingIdx] = incoming;
  return next;
}

export function recoverStaleGatewayRuns(
  runs: GatewayRun[],
  nowIso = new Date().toISOString()
): GatewayRun[] {
  return runs.map((run) => {
    if (run.status === 'running' || run.status === 'retrying' || run.status === 'healing') {
      return {
        ...run,
        status: 'queued',
        currentStage: 'Obnoveno ve frontě po restartu serveru',
        updatedAt: nowIso,
        steps: [
          ...run.steps,
          {
            step: 'Obnovení po restartu',
            detail: 'Běh byl přerušen restartem a automaticky vrácen do fronty.',
            status: 'heal',
            timestamp: nowIso,
          },
        ],
      };
    }
    return run;
  });
}

export function formatGatewayStatusLabel(status: GatewayRun['status']): string {
  switch (status) {
    case 'queued':
      return 'Ve frontě';
    case 'running':
      return 'Běží';
    case 'retrying':
      return 'Opakuji po chybě';
    case 'healing':
      return 'Regenerativní oprava';
    case 'completed':
      return 'Dokončeno';
    case 'failed':
      return 'Selhalo';
    case 'cancelled':
      return 'Zrušeno';
  }
}

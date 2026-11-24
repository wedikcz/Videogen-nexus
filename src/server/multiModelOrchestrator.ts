import type {
  SourceItem,
  StudioChatMessage,
  StudioProject,
} from '../types/studio';
import {
  CAPABILITY_ROUTING_MATRIX,
  circuitBreaker,
  resolveResilientModel,
  synthesizeProjectAwareChatReply,
} from '../utils/multiModelRouter';
import { createStableId } from '../utils/studioEngine';
import { parseChatActionsAndReply } from '../utils/videoFormatHelpers';
import {
  getGeminiClient,
  resolveSafeThinkingLevel,
} from './gemini';

export interface MultiModelChatResult {
  assistantMessage: StudioChatMessage;
  tokensUsed: number;
  modelUsed: string;
  fallbackEngaged: boolean;
  fallbackReason?: string;
}

function summarizeProviderError(err: unknown): string {
  const rawMsg = err instanceof Error ? err.message : String(err);
  if (rawMsg.includes('503') || rawMsg.includes('UNAVAILABLE') || rawMsg.includes('high demand')) {
    return 'dočasná špička vytížení (HTTP 503)';
  }
  if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
    return 'vyčerpaná kvóta API (HTTP 429)';
  }
  if (rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')) {
    return 'model dočasně nedostupný (HTTP 404)';
  }
  if (rawMsg.includes('401') || rawMsg.includes('GEMINI_API_KEY') || rawMsg.includes('API_KEY')) {
    return 'chybějící nebo neplatný API klíč';
  }
  if (rawMsg.includes('ECONNREFUSED') || rawMsg.includes('fetch failed') || rawMsg.includes('AbortError')) {
    return 'lokální/vzdálený endpoint neodpovídá';
  }
  return (
    rawMsg.replace(/[{}\[\]"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'výpadek sítě'
  );
}

function buildSystemAndPrompt(params: {
  project: StudioProject;
  sources: SourceItem[];
  userMessage: string;
  history: StudioChatMessage[];
}): { systemInstruction: string; fullPrompt: string } {
  const selectedSources = params.sources
    .filter((s) => s.selected)
    .slice(0, 5)
    .map((s) => `- ${s.title} (${s.kind}): ${s.uriOrSnippet.slice(0, 260)}`)
    .join('\n');

  const blocksSummary = params.project.pipelineJson.selected_variant.blocks
    .map((b) => `[Blok ${b.block_id} · ${b.start_sec}-${b.end_sec}s · ${b.role}] ${b.text}`)
    .join('\n');

  const systemInstruction = `Jsi ChatOS — multi-modelový režisér, scenárista a YPP stratég v aplikaci EDC-VideoNexus.
Komunikuješ přímo v češtině (stručně, úderně, bez zbytečné vaty). Pomáháš uživateli doladit parametry projektu, zkrátit hook, upravit repliky dabingu (MadLipz CZ DNA), navrhnout Veo 3 / Wan 2.2 prompty a exportovat video do MP4 / MOV / GIF.

KONTEXT PROJEKTU:
Název: ${params.project.title}
Postava: ${params.project.characterBible.name} (${params.project.characterBible.continuityLock})
Formát: ${params.project.format} | Styl: ${params.project.style} | YPP: ${params.project.yppAudit.score}/100
Bloky scénáře:
${blocksSummary || '(zatím bez bloků)'}
Zdroje:
${selectedSources || '(žádné vybrané zdroje)'}

PRAVIDLO PRO AKČNÍ NÁVRHY:
Pokud navrhuješ konkrétní změnu scénáře, titulku nebo promptu, připoj na konec své odpovědi:
---ACTIONS_JSON---
[{"type":"apply_hook","label":"Použít nový hook","value":"..."}]
Povolené typy: "apply_hook", "update_block_text" (optional blockId), "set_youtube_title", "apply_veo_prompt", "render_mp4".`;

  const historyLines = params.history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'Uživatel' : 'ChatOS'}: ${m.content}`)
    .join('\n');

  const fullPrompt = historyLines
    ? `${historyLines}\nUživatel: ${params.userMessage.trim()}`
    : `Uživatel: ${params.userMessage.trim()}`;

  return { systemInstruction, fullPrompt };
}

async function callGeminiCandidate(params: {
  modelId: string;
  systemInstruction: string;
  fullPrompt: string;
  thinkingMode: boolean;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<{ rawText: string; totalTokens?: number }> {
  const ai = getGeminiClient();
  const thinkingLevel = resolveSafeThinkingLevel(params.modelId, params.thinkingMode);
  let rawText = '';
  let totalTokens: number | undefined;

  if (params.onChunk) {
    const stream = await ai.models.generateContentStream({
      model: params.modelId,
      contents: params.fullPrompt,
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: { thinkingLevel },
      },
    });
    for await (const chunk of stream) {
      if (params.signal?.aborted) {
        throw new Error('CHAT_STREAM_CANCELLED');
      }
      const delta = chunk.text ?? '';
      if (delta) {
        rawText += delta;
        if (rawText.indexOf('---ACTIONS_JSON---') === -1) {
          params.onChunk(delta);
        }
      }
      if (chunk.usageMetadata?.totalTokenCount) {
        totalTokens = chunk.usageMetadata.totalTokenCount;
      }
    }
  } else {
    const res = await ai.models.generateContent({
      model: params.modelId,
      contents: params.fullPrompt,
      config: {
        systemInstruction: params.systemInstruction,
        thinkingConfig: { thinkingLevel },
      },
    });
    rawText = res.text ?? '';
    totalTokens = res.usageMetadata?.totalTokenCount;
  }

  return { rawText, totalTokens };
}

async function callOllamaCandidate(params: {
  modelId: string;
  systemInstruction: string;
  fullPrompt: string;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<{ rawText: string; totalTokens?: number }> {
  const baseUrl = (process.env.OLLAMA_BASE_URL || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const ollamaModel = params.modelId.replace(/^ollama:/, '');
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);
  const onParentAbort = () => controller.abort();
  params.signal?.addEventListener('abort', onParentAbort, { once: true });

  try {
    const response = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: ollamaModel,
        stream: false,
        messages: [
          { role: 'system', content: params.systemInstruction },
          { role: 'user', content: params.fullPrompt },
        ],
      }),
    });

    if (!response.ok) {
      throw new Error(`Ollama HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      message?: { content?: string };
      eval_count?: number;
      prompt_eval_count?: number;
    };
    const rawText = data.message?.content ?? '';
    if (!rawText.trim()) {
      throw new Error('Ollama returned empty response');
    }

    if (params.onChunk) {
      const visible = rawText.split('---ACTIONS_JSON---')[0];
      if (visible) params.onChunk(visible);
    }

    const totalTokens =
      typeof data.eval_count === 'number'
        ? data.eval_count + (data.prompt_eval_count ?? 0)
        : undefined;
    return { rawText, totalTokens };
  } finally {
    clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function runOrchestratedChatTurn(params: {
  project: StudioProject;
  sources: SourceItem[];
  userMessage: string;
  history: StudioChatMessage[];
  requestedModelId?: string;
  preferLocalOrFree?: boolean;
  thinkingMode?: boolean;
  onChunk?: (delta: string) => void;
  signal?: AbortSignal;
}): Promise<MultiModelChatResult> {
  const routing = resolveResilientModel({
    capabilityTier: 'script_coding_synthesis',
    requestedModelId: params.requestedModelId,
    preferLocalOrFree: params.preferLocalOrFree,
  });

  const activeModel = routing.selectedModel;
  let fallbackEngaged = routing.fallbackEngaged;
  let fallbackReason = routing.reason;

  const { systemInstruction, fullPrompt } = buildSystemAndPrompt({
    project: params.project,
    sources: params.sources,
    userMessage: params.userMessage,
    history: params.history,
  });

  // Build ordered failover chain: requested/resolved model -> healthy peer models in tier
  const allCandidates = [
    activeModel,
    ...CAPABILITY_ROUTING_MATRIX.script_coding_synthesis.filter((m) => m.id !== activeModel.id),
    ...CAPABILITY_ROUTING_MATRIX.low_latency_speed.filter((m) => m.id === 'gemini-3.1-flash-lite'),
  ].filter((m) => m.provider !== 'edc_resilient' && circuitBreaker.isAvailable(m.id));

  for (let i = 0; i < allCandidates.length; i++) {
    const candidate = allCandidates[i];
    try {
      const result =
        candidate.provider === 'gemini'
          ? await callGeminiCandidate({
              modelId: candidate.id,
              systemInstruction,
              fullPrompt,
              thinkingMode: Boolean(params.thinkingMode),
              onChunk: params.onChunk,
              signal: params.signal,
            })
          : candidate.provider === 'ollama_local'
            ? await callOllamaCandidate({
                modelId: candidate.id,
                systemInstruction,
                fullPrompt,
                onChunk: params.onChunk,
                signal: params.signal,
              })
            : null;

      if (!result) continue;

      circuitBreaker.recordSuccess(candidate.id);
      const parsed = parseChatActionsAndReply(result.rawText);

      return {
        assistantMessage: {
          id: createStableId('msg'),
          role: 'assistant',
          content: parsed.reply || 'Rozumím, pokračujme úpravou scénáře.',
          modelUsed: candidate.id,
          tokensUsed: result.totalTokens ?? Math.max(140, Math.round(result.rawText.length / 3)),
          suggestedActions: parsed.suggestedActions,
          createdAt: new Date().toISOString(),
        },
        tokensUsed: result.totalTokens ?? 220,
        modelUsed: candidate.id,
        fallbackEngaged: fallbackEngaged || candidate.id !== activeModel.id,
        fallbackReason,
      };
    } catch (err) {
      if (params.signal?.aborted || (err instanceof Error && err.message === 'CHAT_STREAM_CANCELLED')) {
        throw err;
      }
      circuitBreaker.recordFailure(candidate.id, err);
      fallbackEngaged = true;
      const conciseCause = summarizeProviderError(err);
      fallbackReason = `Model ${candidate.name} hlásí: ${conciseCause}. Automatický failover na záložní větev.`;
    }
  }

  // Deterministic Local Project-Aware Engine fallback (100% uptime, full context fidelity)
  const synthetic = synthesizeProjectAwareChatReply({
    project: params.project,
    userMessage: params.userMessage,
    modelUsed: 'edc:resilient-scriptor',
  });

  if (params.onChunk) {
    const words = synthetic.reply.split(' ');
    for (let i = 0; i < words.length; i += 3) {
      if (params.signal?.aborted) {
        throw new Error('CHAT_STREAM_CANCELLED');
      }
      const chunk = words.slice(i, i + 3).join(' ') + (i + 3 < words.length ? ' ' : '');
      params.onChunk(chunk);
      await new Promise((r) => setTimeout(r, 15));
    }
  }

  return {
    assistantMessage: {
      id: createStableId('msg'),
      role: 'assistant',
      content: synthetic.reply,
      modelUsed: 'edc:resilient-scriptor (Local Parity)',
      tokensUsed: Math.max(90, Math.round(synthetic.reply.length / 3.5)),
      suggestedActions: synthetic.actions,
      createdAt: new Date().toISOString(),
    },
    tokensUsed: Math.max(90, Math.round(synthetic.reply.length / 3.5)),
    modelUsed: 'edc:resilient-scriptor (Local Parity)',
    fallbackEngaged: true,
    fallbackReason:
      fallbackReason ||
      'Aktivována lokální projektově orientovaná vrstva bez závislosti na cloudu.',
  };
}

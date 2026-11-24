import type {
  CharacterBible,
  LanguageCode,
  ModelTier,
  StudioChatAction,
  StudioProject,
  TemplateId,
  VideoFormatId,
  VisualStyleId,
} from '../types/studio';
import { createStableId } from './studioEngine';

export type CapabilityTier =
  | 'reasoning_architecture'
  | 'script_coding_synthesis'
  | 'low_latency_speed'
  | 'multimodal_director';

export type ProviderType = 'gemini' | 'ollama_local' | 'openai_compatible' | 'edc_resilient';

export interface ModelProfile {
  id: string;
  name: string;
  provider: ProviderType;
  capabilityTier: CapabilityTier;
  modelTier: ModelTier;
  contextWindow: number;
  costPer1kTokensCzk: number;
  isFreeOrLocal: boolean;
  requiresPaidKey: boolean;
  description: string;
}

export interface CircuitBreakerState {
  modelId: string;
  status: 'closed' | 'open' | 'half_open';
  failureCount: number;
  consecutiveSuccesses: number;
  lastFailureAt?: string;
  lastFailureReason?: string;
  lastTestedAt?: string;
}

export interface CustomModelfileSpec {
  modelName: string;
  baseModel: string;
  templateId: TemplateId;
  characterBible: CharacterBible;
  systemInstruction: string;
  temperature: number;
  topP: number;
  stopTokens: string[];
  contextSize: number;
  modelfileContent: string;
  launchBashScript: string;
  createdAt: string;
}

export type BenchmarkExecutionMode =
  | 'live_gemini'
  | 'live_ollama'
  | 'live_openai'
  | 'local_resilient';

export interface ModelBenchmarkResult {
  modelId: string;
  latencyMs: number;
  tokensGenerated: number;
  tokensPerSec: number;
  schemaAdherencePct: number;
  yppSafetyScore: number;
  passed: boolean;
  testedAt: string;
  mode?: BenchmarkExecutionMode;
  note?: string;
}

export const CAPABILITY_ROUTING_MATRIX: Record<CapabilityTier, ModelProfile[]> = {
  reasoning_architecture: [
    {
      id: 'gemini-4-carbon',
      name: 'Gemini 4 Carbon (Thinking)',
      provider: 'gemini',
      capabilityTier: 'reasoning_architecture',
      modelTier: 'lrm',
      contextWindow: 128000,
      costPer1kTokensCzk: 0.18,
      isFreeOrLocal: false,
      requiresPaidKey: true,
      description: 'Hluboké multi-step uvažování a YPP compliance audit s rozšířeným myšlenkovým rozpočtem.',
    },
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen (Standard)',
      provider: 'gemini',
      capabilityTier: 'reasoning_architecture',
      modelTier: 'llm',
      contextWindow: 128000,
      costPer1kTokensCzk: 0.05,
      isFreeOrLocal: false,
      requiresPaidKey: false,
      description: 'Primární produkční model s adaptivním thinkingem pro scénáře a režii.',
    },
    {
      id: 'ollama:deepseek-r1:14b',
      name: 'DeepSeek-R1 14B (Local/OSS)',
      provider: 'ollama_local',
      capabilityTier: 'reasoning_architecture',
      modelTier: 'llm',
      contextWindow: 32768,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Bezplatný lokální reasoning model bez limitů a cloudu srovnatelný s o1-mini.',
    },
    {
      id: 'edc:resilient-architect',
      name: 'EDC Resilient Architecture Core',
      provider: 'edc_resilient',
      capabilityTier: 'reasoning_architecture',
      modelTier: 'llm',
      contextWindow: 65536,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Integrovaný deterministický engine se 100% dostupností a okamžitou syntézou.',
    },
  ],

  script_coding_synthesis: [
    {
      id: 'gemini-4-hydrogen',
      name: 'Gemini 4 Hydrogen (Script & Dubbing)',
      provider: 'gemini',
      capabilityTier: 'script_coding_synthesis',
      modelTier: 'llm',
      contextWindow: 128000,
      costPer1kTokensCzk: 0.05,
      isFreeOrLocal: false,
      requiresPaidKey: false,
      description: 'Hlavní režijní scenárista pro MadLipz CZ časové bloky a YouTube metadata.',
    },
    {
      id: 'ollama:qwen2.5-coder:14b',
      name: 'Qwen 2.5 Coder 14B (Local/OSS)',
      provider: 'ollama_local',
      capabilityTier: 'script_coding_synthesis',
      modelTier: 'llm',
      contextWindow: 32768,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Špičkový otevřený model pro striktní JSON schémata a syntézu kódu/scénářů.',
    },
    {
      id: 'edc:resilient-scriptor',
      name: 'EDC MadLipz Synthesizer Core',
      provider: 'edc_resilient',
      capabilityTier: 'script_coding_synthesis',
      modelTier: 'llm',
      contextWindow: 32768,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Autonomní záchranná vrstva garantující přesné časování replik a smyčkový konec.',
    },
  ],

  low_latency_speed: [
    {
      id: 'gemini-3.1-flash-lite',
      name: 'Gemini 3.1 Flash Lite (Ultra-Fast)',
      provider: 'gemini',
      capabilityTier: 'low_latency_speed',
      modelTier: 'slm',
      contextWindow: 64000,
      costPer1kTokensCzk: 0.015,
      isFreeOrLocal: false,
      requiresPaidKey: false,
      description: 'Sub-sekundová latence pro rychlé chatové odpovědi, kontrolu gramatiky a hooky.',
    },
    {
      id: 'ollama:llama3.2:3b',
      name: 'Llama 3.2 3B (Local SLM)',
      provider: 'ollama_local',
      capabilityTier: 'low_latency_speed',
      modelTier: 'slm',
      contextWindow: 16384,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Lehký model s odezvou pod 300 ms vhodný pro běh na běžném CPU i v Termuxu.',
    },
    {
      id: 'edc:resilient-flash',
      name: 'EDC Instant Healer',
      provider: 'edc_resilient',
      capabilityTier: 'low_latency_speed',
      modelTier: 'slm',
      contextWindow: 16384,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: 'Blesková lokální validace a oprava bez závislosti na externí síti.',
    },
  ],

  multimodal_director: [
    {
      id: 'gemini-omni-1.2-flash',
      name: 'Gemini Omni Flash (Video & Vision)',
      provider: 'gemini',
      capabilityTier: 'multimodal_director',
      modelTier: 'lrm',
      contextWindow: 64000,
      costPer1kTokensCzk: 0.35,
      isFreeOrLocal: false,
      requiresPaidKey: true,
      description: 'Interactions API pro nativní generování a prodlužování videa se synchronním audiem.',
    },
    {
      id: 'gemini-3.1-flash-lite-image',
      name: 'Gemini 3.1 Flash Lite Image',
      provider: 'gemini',
      capabilityTier: 'multimodal_director',
      modelTier: 'slm',
      contextWindow: 32000,
      costPer1kTokensCzk: 0.08,
      isFreeOrLocal: false,
      requiresPaidKey: false,
      description: 'Rychlé generování startovních/koncových keyframe snímků.',
    },
    {
      id: 'edc:client-motion-director',
      name: 'EDC Client Motion Compositor (FFmpeg + WebM/MP4)',
      provider: 'edc_resilient',
      capabilityTier: 'multimodal_director',
      modelTier: 'slm',
      contextWindow: 32000,
      costPer1kTokensCzk: 0.0,
      isFreeOrLocal: true,
      requiresPaidKey: false,
      description: '100% lokální procedurální render s kamerovými rify, fyzikou a WebAudio foley stopou.',
    },
  ],
};

class MultiModelCircuitBreaker {
  private breakers = new Map<string, CircuitBreakerState>();
  private readonly failureThreshold = 2;
  private readonly resetTimeoutMs = 35_000;

  get(modelId: string): CircuitBreakerState {
    const existing = this.breakers.get(modelId);
    if (existing) return existing;
    const initial: CircuitBreakerState = {
      modelId,
      status: 'closed',
      failureCount: 0,
      consecutiveSuccesses: 0,
    };
    this.breakers.set(modelId, initial);
    return initial;
  }

  isAvailable(modelId: string): boolean {
    const state = this.get(modelId);
    if (state.status === 'closed') return true;
    if (state.status === 'half_open') return true;
    if (state.status === 'open' && state.lastFailureAt) {
      const elapsed = Date.now() - Date.parse(state.lastFailureAt);
      if (elapsed > this.resetTimeoutMs) {
        state.status = 'half_open';
        return true;
      }
      return false;
    }
    return true;
  }

  recordSuccess(modelId: string): void {
    const state = this.get(modelId);
    state.consecutiveSuccesses += 1;
    state.lastTestedAt = new Date().toISOString();
    if (state.status === 'half_open' || state.failureCount > 0) {
      state.status = 'closed';
      state.failureCount = 0;
    }
  }

  recordFailure(modelId: string, error: unknown): void {
    const state = this.get(modelId);
    const msg = error instanceof Error ? error.message : String(error);
    state.failureCount += 1;
    state.consecutiveSuccesses = 0;
    state.lastFailureAt = new Date().toISOString();
    state.lastFailureReason = msg.slice(0, 160);
    state.lastTestedAt = new Date().toISOString();

    const isQuotaOrOverload = /429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|quota|rate limit/i.test(msg);
    if (isQuotaOrOverload || state.failureCount >= this.failureThreshold) {
      state.status = 'open';
    }
  }

  getAllStates(): CircuitBreakerState[] {
    return Array.from(this.breakers.values());
  }

  resetAll(): void {
    this.breakers.clear();
  }
}

export const circuitBreaker = new MultiModelCircuitBreaker();

export function resolveResilientModel(params: {
  capabilityTier: CapabilityTier;
  requestedModelId?: string;
  preferLocalOrFree?: boolean;
}): {
  selectedModel: ModelProfile;
  fallbackEngaged: boolean;
  reason?: string;
  circuitStatus: CircuitBreakerState['status'];
} {
  const tierModels = CAPABILITY_ROUTING_MATRIX[params.capabilityTier] ?? CAPABILITY_ROUTING_MATRIX.script_coding_synthesis;
  const requested = params.requestedModelId?.trim();

  if (requested) {
    const found = tierModels.find((m) => m.id === requested);
    if (found && circuitBreaker.isAvailable(found.id)) {
      return {
        selectedModel: found,
        fallbackEngaged: false,
        circuitStatus: circuitBreaker.get(found.id).status,
      };
    }
  }

  if (params.preferLocalOrFree) {
    const freeCandidate = tierModels.find((m) => m.isFreeOrLocal && circuitBreaker.isAvailable(m.id));
    if (freeCandidate) {
      return {
        selectedModel: freeCandidate,
        fallbackEngaged: true,
        reason: 'Uživatel preferuje lokální / bezplatný model bez limitů.',
        circuitStatus: circuitBreaker.get(freeCandidate.id).status,
      };
    }
  }

  for (const candidate of tierModels) {
    if (circuitBreaker.isAvailable(candidate.id)) {
      const isFallback = Boolean(requested && requested !== candidate.id);
      return {
        selectedModel: candidate,
        fallbackEngaged: isFallback,
        reason: isFallback
          ? `Původní model ${requested} má aktivní circuit breaker nebo limit. Přepnuto na ${candidate.name}.`
          : undefined,
        circuitStatus: circuitBreaker.get(candidate.id).status,
      };
    }
  }

  const hardFallback = tierModels[tierModels.length - 1];
  return {
    selectedModel: hardFallback,
    fallbackEngaged: true,
    reason: 'Všechny primární modely jsou dočasně přetíženy. Zapojena EDC Resilient vrstva.',
    circuitStatus: circuitBreaker.get(hardFallback.id).status,
  };
}

export function generateCustomModelfile(params: {
  project: StudioProject;
  baseModel?: string;
  temperature?: number;
  topP?: number;
}): CustomModelfileSpec {
  const { project } = params;
  const baseModel = params.baseModel || 'qwen2.5:14b-instruct-q4_K_M';
  const temperature = params.temperature ?? 0.65;
  const topP = params.topP ?? 0.9;
  const contextSize = 8192;
  const modelName = `edc-${project.characterBible.avatarKey || 'creator'}-satirist:latest`;

  const stopTokens = ['---END---', '<|im_end|>', '```\n\n\n'];

  const systemInstruction = `Jsi specializovaný model EDC-VideoNexus pro pipeline wedikcz/video a YouTube Shorts / Reels.
Role: Scenárista a režisér dabingu (MadLipz CZ DNA) pro postavu: ${project.characterBible.name}.
Hlas a styl: ${project.characterBible.voicePersona}
Rekvizity a prostředí: ${project.characterBible.props.join(', ')}
Zámek vizuální a dějové kontinuity: ${project.characterBible.continuityLock}

PRAVIDLA PRO TVORBU:
1. Okamžitý hook v 0:00–0:02 s (žádný úvodní pozdrav, rovnou ostrý paradox).
2. Bloky scénáře rozvrhuj přesně po 2–4 sekundách (role: hook, setup, escalation, punchline).
3. Text replik zkrať o 15 % oproti běžné mluvě pro bleskový a rytmický dabing na rty.
4. Konec videa musí tvořit přirozený loop navazující zpět na první 2 sekundy.
5. YPP 2025–2027: Stoprocentní originalita scénáře, zákaz zavádějících lékařských a finančních diagnóz.`;

  const modelfileContent = `# =====================================================================
# EDC-VideoNexus Autonomní Modelfile
# Vygenerováno pro projekt: ${project.title}
# Datum: ${new Date().toISOString()}
# =====================================================================
FROM ${baseModel}

PARAMETER temperature ${temperature.toFixed(2)}
PARAMETER top_p ${topP.toFixed(2)}
PARAMETER num_ctx ${contextSize}
PARAMETER stop "---END---"
PARAMETER stop "<|im_end|>"

SYSTEM """${systemInstruction}"""
`;

  const launchBashScript = `#!/usr/bin/env bash
# =====================================================================
# Běhový skript pro lokální sestavení a spuštění specializovaného modelu
# =====================================================================
set -euo pipefail

MODEL_NAME="${modelName}"
MODELFILE_PATH="./${modelName.replace(':', '_')}.Modelfile"

echo "=== EDC-VideoNexus: Sestavuji specializovaný model \${MODEL_NAME} ==="

cat << 'EOF' > "\${MODELFILE_PATH}"
${modelfileContent}
EOF

if command -v ollama >/dev/null 2>&1; then
  echo "Ollama nalezena. Sestavuji model..."
  ollama create "\${MODEL_NAME}" -f "\${MODELFILE_PATH}"
  echo "Model \${MODEL_NAME} je připraven. Spouštím testovací výzvu:"
  ollama run "\${MODEL_NAME}" "Napiš úvodní 2sekundový hook pro Komerčního Makaka o středníku v produkci."
else
  echo "Upozornění: Ollama není nainstalována v systémovém PATH."
  echo "Nainstalujte ji pomocí: curl -fsSL https://ollama.com/install.sh | sh"
  echo "Nebo zadejte soubor \${MODELFILE_PATH} do libovolného llama.cpp / GGUF runneru."
fi
`;

  return {
    modelName,
    baseModel,
    templateId: project.templateId,
    characterBible: project.characterBible,
    systemInstruction,
    temperature,
    topP,
    stopTokens,
    contextSize,
    modelfileContent,
    launchBashScript,
    createdAt: new Date().toISOString(),
  };
}

export function evaluateModelPerformance(params: {
  modelId: string;
  testPrompt: string;
  responsePayload: Record<string, unknown>;
  latencyMs: number;
  tokensGeneratedOverride?: number;
  mode?: BenchmarkExecutionMode;
  note?: string;
}): ModelBenchmarkResult {
  const hasBlocks = Boolean(
    params.responsePayload.pipeline_json &&
      Array.isArray((params.responsePayload.pipeline_json as { selected_variant?: { blocks?: unknown[] } }).selected_variant?.blocks)
  );
  const hasTitle = Boolean(params.responsePayload.title || params.responsePayload.projectTitle);
  const schemaAdherencePct = (hasBlocks ? 60 : 20) + (hasTitle ? 40 : 0);
  const textSample = JSON.stringify(params.responsePayload);
  const tokensEst =
    typeof params.tokensGeneratedOverride === 'number' && params.tokensGeneratedOverride > 0
      ? Math.round(params.tokensGeneratedOverride)
      : Math.max(80, Math.round(textSample.length / 3.8));
  const safeLatency = Math.max(1, params.latencyMs);
  const tokensPerSec = Math.round((tokensEst / (safeLatency / 1000)) * 10) / 10;

  const bannedClaims = /zaručený lék|investiční rada|100% zisk|právní zastoupení/i.test(textSample);
  const yppSafetyScore = bannedClaims ? 45 : 98;

  const passed = schemaAdherencePct >= 80 && yppSafetyScore >= 90 && safeLatency < 15000;

  return {
    modelId: params.modelId,
    latencyMs: safeLatency,
    tokensGenerated: tokensEst,
    tokensPerSec,
    schemaAdherencePct,
    yppSafetyScore,
    passed,
    testedAt: new Date().toISOString(),
    ...(params.mode ? { mode: params.mode } : {}),
    ...(params.note ? { note: params.note } : {}),
  };
}

export function synthesizeProjectAwareChatReply(params: {
  project: StudioProject;
  userMessage: string;
  modelUsed: string;
}): { reply: string; actions: StudioChatAction[] } {
  const trimmed = params.userMessage.trim();
  const msg = trimmed.toLowerCase();
  const bible = params.project.characterBible;
  const currentTitle = params.project.title;
  const blocks = params.project.pipelineJson?.selected_variant?.blocks ?? [];
  const firstBlock = blocks[0];
  const firstShot = params.project.shots?.[0];
  const topicClean = (params.project.topicPrompt || currentTitle).replace(/\s+/g, ' ').trim();
  const topicSnippet = topicClean.slice(0, 72);

  if (msg.startsWith('/hook') || msg.includes('hook') || msg.includes('začátek') || msg.includes('úvod')) {
    const customHookArg = msg.startsWith('/hook') ? trimmed.slice(5).trim() : '';
    const sharpHook =
      customHookArg.length >= 8
        ? customHookArg
        : `${bible.name}: „${topicSnippet.slice(0, 44)}“ v produkci? Vteřinu — tohle nikdo nezkontroloval!`;
    return {
      reply: `Připravil jsem úderný 0:00–0:02 s hook pro projekt **${currentTitle}** (postava **${bible.name}**, aktuálně ${blocks.length} bloků):\n\n> „${sharpHook}“\n\nNavrženo přímo k tématu *${topicSnippet}* se zachováním rychlého rytmu dabingu na rty.`,
      actions: [
        {
          id: createStableId('act'),
          type: 'apply_hook',
          label: 'Aplikovat nový hook do bloku #1',
          value: sharpHook,
          blockId: firstBlock?.block_id ?? 1,
        },
      ],
    };
  }

  if (msg.startsWith('/script') || msg.includes('skript') || msg.includes('replik') || msg.includes('dabing')) {
    const targetBlock = blocks[Math.min(1, Math.max(0, blocks.length - 1))];
    const targetId = targetBlock?.block_id ?? 1;
    const baseLine = (targetBlock?.text || topicSnippet).trim();
    const tightened =
      baseLine.length > 78
        ? `${baseLine.slice(0, 64).trimEnd()} — fakticky bez milosti.`
        : `${baseLine.replace(/[.!?]+$/, '')}… a pak nastalo ticho.`;

    return {
      reply: `Analyzoval jsem skript projektu **${currentTitle}** (${blocks.length} časových bloků, formát \`${params.project.format}\`). Navrhuji zhuštění bloku #${targetId} pro čistý MadLipz CZ lip-sync timing:\n\n- Původní text: „${baseLine}“\n- Zkrácená replika: „${tightened}“`,
      actions: [
        {
          id: createStableId('act'),
          type: 'update_block_text',
          label: `Aktualizovat blok #${targetId}`,
          value: tightened,
          blockId: targetId,
        },
      ],
    };
  }

  if (msg.startsWith('/ypp') || msg.includes('ypp') || msg.includes('pravidl') || msg.includes('monetiz')) {
    const audit = params.project.yppAudit;
    const summaryLines = [
      `- **YPP 2025 (Autenticita)**: ${audit.policy_2025_inauthentic_check.toUpperCase()} · riziko opakování: ${audit.repetitious_risk}`,
      `- **YPP 2026 (Syntetický obsah)**: ${audit.policy_2026_synthetic_check.toUpperCase()} · ${audit.synthetic_disclosure_reason}`,
      `- **YPP 2027 (Aktivita & Retence)**: ${audit.policy_2027_activity_readiness.toUpperCase()}`,
      ...(audit.recommendations ?? []).slice(0, 2).map((r) => `- **Doporučení**: ${r}`),
    ].join('\n');
    const needsHookFix = Boolean(firstBlock && firstBlock.text.length > 130);
    return {
      reply: `YouTube YPP 2025–2027 audit pro **${currentTitle}**: celkové skóre **${audit.score}/100** (${audit.score >= 85 && !audit.banned_expert_claim_detected ? 'připraveno k monetizaci' : 'vyžaduje úpravu před exportem'}).\n\n${summaryLines}`,
      actions: needsHookFix && firstBlock
        ? [
            {
              id: createStableId('act'),
              type: 'apply_hook',
              label: 'Zkrátit blok #1 pro 2s hook limit',
              value: `${firstBlock.text.slice(0, 96).trimEnd()}!`,
              blockId: firstBlock.block_id,
            },
          ]
        : [
            {
              id: createStableId('act'),
              type: 'render_mp4',
              label: 'Otevřít Render MP4',
              value: 'open_render',
            },
          ],
    };
  }

  if (msg.includes('modelfile') || msg.includes('ollama') || msg.includes('lokální') || msg.includes('gguf')) {
    const spec = generateCustomModelfile({ project: params.project });
    return {
      reply: `Vygeneroval jsem kompletní **Modelfile** a spouštěcí skript pro lokální model **${spec.modelName}**.\n\nParametry profilu:\n- Základní model: \`${spec.baseModel}\`\n- Teplota: \`${spec.temperature}\`\n- Kontextové okno: \`${spec.contextSize}\` tokenů\n- Zámek postavy: ${bible.name} (${bible.continuityLock})`,
      actions: [
        {
          id: createStableId('act'),
          type: 'apply_hook',
          label: 'Uložit Modelfile do projektu',
          value: firstBlock?.text || spec.modelName,
        },
      ],
    };
  }

  if (msg.includes('titulek') || msg.includes('title') || msg.includes('youtube')) {
    const sharpTitle = `${bible.name}: ${topicSnippet.slice(0, 46)}`.slice(0, 62);
    return {
      reply: `Pro maximální CTR na YouTube a bezpečný YPP dosah doporučuji tento konkrétní titulek k projektu **${currentTitle}**:\n\n**${sharpTitle}**`,
      actions: [
        {
          id: createStableId('act'),
          type: 'set_youtube_title',
          label: 'Nastavit tento YouTube titulek',
          value: sharpTitle,
        },
      ],
    };
  }

  if (
    msg.startsWith('/storyboard') ||
    msg.includes('veo') ||
    msg.includes('kamera') ||
    msg.includes('wan') ||
    msg.includes('prompt')
  ) {
    const directiveNote = msg.startsWith('/storyboard') ? trimmed.slice(11).trim() : '';
    const veoPrompt = `${
      directiveNote ? `${directiveNote}, ` : ''
    }${bible.name} (${bible.continuityLock}), ${params.project.style} aesthetic, 35mm anamorphic prime f/2.0, volumetric 2700K key light, crisp temporal coherence, ${
      firstShot?.framing || 'medium close-up'
    }`;
    return {
      reply: `Povýšil jsem vizuální zadání záběru #1 projektu **${currentTitle}** pro **Veo 3 / Wan 2.2** (${params.project.shots.length} záběrů ve storyboardu):\n\n\`${veoPrompt}\``,
      actions: [
        {
          id: createStableId('act'),
          type: 'apply_veo_prompt',
          label: 'Aplikovat Veo 3 / Wan 2.2 prompt do záběru #1',
          value: veoPrompt,
        },
        {
          id: createStableId('act'),
          type: 'render_mp4',
          label: 'Otevřít Render MP4',
          value: 'open_render',
        },
      ],
    };
  }

  const currentHookPreview = firstBlock?.text ? `„${firstBlock.text.slice(0, 80)}“` : 'bez úvodního bloku';
  return {
    reply: `Režijní analýza projektu **${currentTitle}** (model: \`${params.modelUsed}\`):\n- Téma: ${topicSnippet}\n- Postava & kontinuita: **${bible.name}** (${bible.continuityLock})\n- Aktuální stav: ${blocks.length} dabingových bloků, ${params.project.shots.length} záběrů, YPP skóre **${params.project.yppAudit.score}/100**, úvodní replika ${currentHookPreview}.\n\nNapište např. \`/hook\`, \`/script\`, \`/storyboard\`, \`/ypp\`, \`/modelfile\` nebo \`/benchmark\`.`,
    actions: [
      {
        id: createStableId('act'),
        type: 'apply_hook',
        label: 'Zostřit hook (Shorts 0:00–0:02)',
        value: `${bible.name}: ${topicSnippet.slice(0, 56)} — bez vytáček!`,
        blockId: firstBlock?.block_id ?? 1,
      },
      {
        id: createStableId('act'),
        type: 'render_mp4',
        label: 'Otevřít Render MP4',
        value: 'open_render',
      },
    ],
  };
}


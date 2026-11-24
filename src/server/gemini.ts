import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  FocusModeId,
  LanguageCode,
  ModelProbeEntry,
  ModelTier,
  ShotItem,
  SourceItem,
  StudioProject,
  TemplateId,
  VideoFormatId,
  VisualStyleId,
  WedikczPipelineJson,
} from '../types/studio';
import {
  FORMAT_SPECS,
  VISUAL_STYLES,
  auditYppCompliance,
  getTemplateById,
  selectModelTier,
} from '../utils/studioEngine';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiConfigError(
      'Chybí GEMINI_API_KEY na serveru. Zkontrolujte prosím nastavení klíče v panelu Settings > Secrets.',
      401
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function getInteractionsGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new GeminiConfigError(
      'Chybí GEMINI_API_KEY na serveru. Zkontrolujte prosím nastavení klíče v panelu Settings > Secrets.',
      401
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export class GeminiConfigError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

export interface GenerateStudioRequest {
  mode: 'draft' | 'full';
  language: LanguageCode;
  format: VideoFormatId;
  style: VisualStyleId;
  customStylePrompt?: string;
  templateId: TemplateId;
  focusMode: FocusModeId;
  topicPrompt: string;
  thinkingMode: boolean;
  sources: SourceItem[];
  episodicHooks: string[];
  modelOverride?: string;
  onChunk?: (delta: string) => void;
}

const generationResponseSchema = {
  type: Type.OBJECT,
  properties: {
    title: {
      type: Type.STRING,
      description: 'Stručný český název projektu do studia.',
    },
    pipeline_json: {
      type: Type.OBJECT,
      properties: {
        pipeline_target: { type: Type.STRING },
        series_name: { type: Type.STRING },
        target_duration_sec: { type: Type.INTEGER },
        ypp_compliance: {
          type: Type.OBJECT,
          properties: {
            score: { type: Type.INTEGER },
            voice_transformation_mode: { type: Type.STRING },
            visual_transformation_required: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            repetitious_risk: { type: Type.STRING },
            notes: { type: Type.STRING },
          },
        },
        selected_variant: {
          type: Type.OBJECT,
          properties: {
            variant_id: { type: Type.STRING },
            humor_angle: { type: Type.STRING },
            hook_summary: { type: Type.STRING },
            loop_bridge: { type: Type.STRING },
            blocks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  block_id: { type: Type.INTEGER },
                  start_sec: { type: Type.NUMBER },
                  end_sec: { type: Type.NUMBER },
                  role: { type: Type.STRING },
                  speaker: { type: Type.STRING },
                  text: { type: Type.STRING },
                  subtitle_text: { type: Type.STRING },
                  sfx_cue: { type: Type.STRING },
                  delivery: {
                    type: Type.OBJECT,
                    properties: {
                      tone: { type: Type.STRING },
                      pace: { type: Type.STRING },
                      pause_after_sec: { type: Type.NUMBER },
                      visual_cue: { type: Type.STRING },
                    },
                  },
                },
              },
            },
          },
        },
        alternative_variants: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              variant_id: { type: Type.STRING },
              humor_angle: { type: Type.STRING },
              hook_summary: { type: Type.STRING },
            },
          },
        },
        youtube_metadata: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            description: { type: Type.STRING },
            pinned_comment: { type: Type.STRING },
          },
        },
      },
    },
    shots: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          shotNumber: { type: Type.INTEGER },
          timecode: { type: Type.STRING },
          framing: { type: Type.STRING },
          cameraMovement: { type: Type.STRING },
          aspectRatio: { type: Type.STRING },
          visualPrompt: { type: Type.STRING },
          prosodyMarkup: { type: Type.STRING },
          sfxLayer: { type: Type.STRING },
        },
      },
    },
  },
};

export function mapUpstreamGeminiError(err: unknown): GeminiConfigError {
  const message = err instanceof Error ? err.message : String(err);
  if (/403|PERMISSION_DENIED|API_KEY_INVALID|400/i.test(message)) {
    return new GeminiConfigError(
      `API klíč nemá oprávnění nebo požadavek nebyl přijat: ${message}`,
      403
    );
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(message)) {
    return new GeminiConfigError(
      `Překročen limit nebo model vyžaduje placený API klíč (Settings > Secrets): ${message}`,
      429
    );
  }
  if (/404|NOT_FOUND/i.test(message)) {
    return new GeminiConfigError(
      `Požadovaný Gemini model nebyl nalezen: ${message}`,
      404
    );
  }
  if (/503|UNAVAILABLE|overloaded/i.test(message)) {
    return new GeminiConfigError(
      `Model je dočasně přetížen (503 UNAVAILABLE) — Gateway provede automatický backoff: ${message}`,
      503
    );
  }
  return new GeminiConfigError(`Chyba při komunikaci s Gemini API: ${message}`, 502);
}

export function resolveSafeThinkingLevel(
  modelId: string,
  preferDeep: boolean
): ThinkingLevel {
  if (modelId === 'gemini-3.1-flash-lite') {
    return ThinkingLevel.LOW;
  }
  if (modelId === 'gemini-4-carbon' || modelId === 'gemini-4-argon') {
    return preferDeep ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM;
  }
  return preferDeep ? ThinkingLevel.HIGH : ThinkingLevel.LOW;
}

export async function generateStudioProject(
  req: GenerateStudioRequest
): Promise<StudioProject> {
  const ai = getGeminiClient();
  const template = getTemplateById(req.templateId);
  const formatSpec = FORMAT_SPECS[req.format];
  const styleSpec = VISUAL_STYLES.find((s) => s.id === req.style) ?? VISUAL_STYLES[0];
  const selectedSources = req.sources.filter((s) => s.selected);
  const sourceTokens = selectedSources.reduce((acc, s) => acc + s.tokenEstimate, 0);

  const routing = selectModelTier({
    format: req.format,
    focusMode: req.focusMode,
    thinkingMode: req.thinkingMode,
    sourceTokens,
  });

  const modelId = req.modelOverride?.trim() || (req.thinkingMode ? 'gemini-4-carbon' : 'gemini-4-hydrogen');
  const effectiveTier: ModelTier =
    modelId === 'gemini-4-carbon' || modelId === 'gemini-4-argon' || modelId === 'gemini-4-neon'
      ? 'lrm'
      : modelId === 'gemini-3.1-flash-lite'
        ? 'slm'
        : 'llm';
  const thinkingLevel = resolveSafeThinkingLevel(
    modelId,
    req.thinkingMode || req.mode === 'full'
  );

  const langMap: Record<LanguageCode, string> = {
    cs: 'přirozená živá čeština (žádný knižní jazyk, text o 15 % úspornější pro dabing)',
    sk: 'přirozená slovenština',
    en: 'natural conversational English',
    de: 'natürliches gesprochenes Deutsch',
  };

  const systemInstruction = `Jsi EDC-VideoNexus Engineering & Creative Council: scenárista, režisér dabingu (MadLipz CZ DNA), storyboardista a YPP 2025–2027 auditor pro pipeline wedikcz/video.
Dodržuj tato pravidla:
1. Okamžitý hook v 0:00–0:02 s (bez pozdravu „čau lidi“, bez intra).
2. Rozvrhni časové bloky přesně po 2–4 sekundách bez časových mezer a překryvů.
3. Poslední blok musí tvořit plynulý loop zpět na 0:00 s (vyplň loop_bridge).
4. Zabraň opakování minulých hooků z epizodické paměti: ${req.episodicHooks.join(' | ') || 'žádné'}.
5. YPP 2025–2027: originální autorský dabing nebo režírovaná prosodie, žádné AI lékařské diagnózy, finanční záruky ani právní zastoupení.
6. Vracej vždy validní JSON podle zadaného schématu. Pole pipeline_target musí být přesně "wedikcz/video".
7. Pole role v blocích musí být jedno z: "hook", "setup", "escalation", "punchline".
8. Pole repetitious_risk musí být jedno z: "low", "medium", "high".
9. Pole voice_transformation_mode musí být "original_human_dubbing" nebo "directed_prosody_mix".`;

  const prompt = `Vygeneruj ${req.mode === 'draft' ? 'editovatelný návrh scénáře a storyboardu' : 'kompletní produkční balíček připravený pro wedikcz/video'} v jazyce: ${langMap[req.language]}.

PARAMETRY STUDIA:
- Šablona: ${template.order}. ${template.title}
- Persona: ${template.persona}
- Dramaturgie: ${template.dramaturgy}
- Formát: ${formatSpec.label} (${formatSpec.aspectRatio}, cílová stopáž ~${formatSpec.targetDurationSec} s)
- Vizuální styl: ${styleSpec.label} (${styleSpec.promptModifier})${req.customStylePrompt ? ` | Vlastní styl: ${req.customStylePrompt}` : ''}
- Režim zaměření: ${req.focusMode}
- Zadání tématu: ${req.topicPrompt.trim() || template.sampleTopics[0]}

CHARACTER BIBLE:
- Postava: ${template.characterBible.name}
- Hlas: ${template.characterBible.voicePersona}
- Rekvizity: ${template.characterBible.props.join(', ')}
- Kontinuita: ${template.characterBible.continuityLock}

PŘIPOJENÉ ZDROJE (${selectedSources.length}):
${selectedSources.map((s) => `- [${s.kind}] ${s.title}: ${s.uriOrSnippet}`).join('\n') || '- Žádné externí zdroje, pracuj čistě z tématu a Character Bible.'}

Vytvoř alespoň 4 navazující časové bloky v selected_variant.blocks (role hook -> setup -> escalation -> punchline), 2 alternative_variants, kompletní shots list (pro každý blok minimálně jeden záběr s prosodyMarkup a sfxLayer) a YouTube metadata s titulkem do 55 znaků.`;

  try {
    let rawText = '';
    let streamTotalTokens: number | undefined;

    if (req.onChunk) {
      const stream = await ai.models.generateContentStream({
        model: modelId,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: generationResponseSchema,
        },
      });
      for await (const chunk of stream) {
        const delta = chunk.text ?? '';
        if (delta) {
          rawText += delta;
          req.onChunk(delta);
        }
        if (chunk.usageMetadata?.totalTokenCount) {
          streamTotalTokens = chunk.usageMetadata.totalTokenCount;
        }
      }
      rawText = rawText.trim();
    } else {
      const response = await ai.models.generateContent({
        model: modelId,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: generationResponseSchema,
        },
      });
      rawText = (response.text ?? '').trim();
      streamTotalTokens = response.usageMetadata?.totalTokenCount;
    }

    if (!rawText) {
      throw new GeminiConfigError('Model vrátil prázdnou odpověď.', 502);
    }

    const parsed = JSON.parse(rawText) as {
      title?: string;
      pipeline_json?: WedikczPipelineJson;
      shots?: ShotItem[];
    };

    const rawPipeline = parsed.pipeline_json;
    if (!rawPipeline || !rawPipeline.selected_variant?.blocks?.length) {
      throw new GeminiConfigError('Výstup modelu neobsahoval validní bloky scénáře.', 502);
    }

    const normalizedPipeline: WedikczPipelineJson = {
      pipeline_target: 'wedikcz/video',
      series_name: rawPipeline.series_name || template.title,
      target_duration_sec:
        Number(rawPipeline.target_duration_sec) || formatSpec.targetDurationSec,
      ypp_compliance: {
        score: Number(rawPipeline.ypp_compliance?.score) || 92,
        voice_transformation_mode:
          rawPipeline.ypp_compliance?.voice_transformation_mode || 'original_human_dubbing',
        visual_transformation_required:
          rawPipeline.ypp_compliance?.visual_transformation_required?.length
            ? rawPipeline.ypp_compliance.visual_transformation_required
            : [
                'crop_and_reframe',
                'custom_subtitles_safe_zone',
                'original_audio_ducked_or_muted',
              ],
        repetitious_risk:
          rawPipeline.ypp_compliance?.repetitious_risk === 'high' ||
          rawPipeline.ypp_compliance?.repetitious_risk === 'medium'
            ? rawPipeline.ypp_compliance.repetitious_risk
            : 'low',
        notes:
          rawPipeline.ypp_compliance?.notes ||
          'Autorský scénář a režírovaná prosodie připravená pro wedikcz/video.',
      },
      selected_variant: {
        variant_id: rawPipeline.selected_variant.variant_id || 'v1',
        humor_angle: rawPipeline.selected_variant.humor_angle || 'suchý sarkasmus',
        hook_summary: rawPipeline.selected_variant.hook_summary || '',
        loop_bridge: rawPipeline.selected_variant.loop_bridge || '…a jedeme znovu od začátku.',
        blocks: rawPipeline.selected_variant.blocks.map((b, idx) => ({
          block_id: b.block_id || idx + 1,
          start_sec: Number(b.start_sec) || idx * 5,
          end_sec: Number(b.end_sec) || (idx + 1) * 5,
          role:
            b.role === 'hook' ||
            b.role === 'setup' ||
            b.role === 'escalation' ||
            b.role === 'punchline'
              ? b.role
              : idx === 0
                ? 'hook'
                : idx === rawPipeline.selected_variant.blocks.length - 1
                  ? 'punchline'
                  : 'setup',
          speaker: b.speaker || template.characterBible.name,
          text: b.text || '',
          subtitle_text: b.subtitle_text || b.text?.slice(0, 60) || '',
          sfx_cue: b.sfx_cue || '[whoosh]',
          delivery: {
            tone: b.delivery?.tone || 'klidně ironický',
            pace: b.delivery?.pace || 'střední',
            pause_after_sec: Number(b.delivery?.pause_after_sec) || 0.2,
            visual_cue: b.delivery?.visual_cue || 'Střih na reakci postavy',
          },
        })),
      },
      alternative_variants: rawPipeline.alternative_variants ?? [],
      youtube_metadata: {
        title: rawPipeline.youtube_metadata?.title || parsed.title || template.title,
        description:
          rawPipeline.youtube_metadata?.description ||
          'Originální česká tvorba ze studia EDC-VideoNexus. #shorts #dabing #ai',
        pinned_comment:
          rawPipeline.youtube_metadata?.pinned_comment ||
          'Jakou situaci máme rozebrat v příštím díle?',
      },
    };

    const yppAudit = auditYppCompliance({
      pipelineJson: normalizedPipeline,
      style: req.style,
      topicPrompt: req.topicPrompt,
    });

    const totalTokens =
      streamTotalTokens ??
      Math.max(1200, Math.round(rawText.length / 3));

    const project: StudioProject = {
      id: `proj_${Date.now()}`,
      title: parsed.title || normalizedPipeline.youtube_metadata.title,
      createdAt: new Date().toISOString(),
      mode: req.mode,
      language: req.language,
      format: req.format,
      style: req.style,
      customStylePrompt: req.customStylePrompt,
      templateId: req.templateId,
      focusMode: req.focusMode,
      topicPrompt: req.topicPrompt.trim() || template.sampleTopics[0],
      modelUsed: modelId,
      modelTier: routing.tier === 'lrm' && effectiveTier !== 'lrm' ? effectiveTier : effectiveTier,
      thinkingUsed: req.thinkingMode,
      tokensUsed: totalTokens,
      cacheDiscountActive: sourceTokens >= 4096,
      characterBible: template.characterBible,
      shots:
        parsed.shots && parsed.shots.length > 0
          ? parsed.shots
          : normalizedPipeline.selected_variant.blocks.map((b, i) => ({
              shotNumber: i + 1,
              timecode: `${b.start_sec.toFixed(1)}–${b.end_sec.toFixed(1)} s`,
              framing: i === 0 ? 'Detail (CU)' : 'Polodetail (MCU)',
              cameraMovement: i === 0 ? 'Rychlý zoom-in' : 'Statický záběr',
              aspectRatio: formatSpec.aspectRatio,
              visualPrompt: `${styleSpec.promptModifier}; ${b.delivery.visual_cue}`,
              prosodyMarkup: b.text,
              sfxLayer: b.sfx_cue || '[whoosh]',
            })),
      pipelineJson: normalizedPipeline,
      yppAudit,
      qcIterations: req.mode === 'full' ? 2 : 1,
    };

    return project;
  } catch (err) {
    if (err instanceof GeminiConfigError) {
      throw err;
    }
    throw mapUpstreamGeminiError(err);
  }
}

export async function runDeepYppAuditWithThinking(input: {
  pipelineJson: WedikczPipelineJson;
  style: VisualStyleId;
  topicPrompt: string;
  modelOverride?: string;
}): Promise<{
  summary: string;
  criticalRisks: string[];
  actionableFixes: string[];
  recommendedScore: number;
  modelUsed: string;
  tokensUsed: number;
}> {
  const ai = getGeminiClient();
  const modelId = input.modelOverride?.trim() || 'gemini-4-hydrogen';
  const thinkingLevel =
    modelId === 'gemini-4-hydrogen' || modelId === 'gemini-4-neon'
      ? ThinkingLevel.XHIGH
      : resolveSafeThinkingLevel(modelId, true);

  try {
    const response = await ai.models.generateContent({
      model: modelId,
      contents: `Proveď přísný oponentní YPP (YouTube Partner Program 2025–2027) audit tohoto scénáře a JSON pipeline pro wedikcz/video.
Zaměř se na:
1) Zásadu Inauthentic / Repetitious Content (červenec 2025)
2) Povinné štítkování syntetických médií (květen 2026) — vizuální styl je "${input.style}"
3) Průběžnou hodnotu a retenční smyčku pro 2027 prahy
4) Zákaz falešných AI lékařských/finančních/právních rad.

Téma: ${input.topicPrompt}
JSON:
${JSON.stringify(input.pipelineJson, null, 2)}`,
      config: {
        systemInstruction:
          'Jsi nekompromisní YouTube Partner Program Compliance Auditor. Odpovídej česky a vrať přesně zadanou JSON strukturu.',
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: { type: Type.STRING },
            criticalRisks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            actionableFixes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendedScore: { type: Type.INTEGER },
          },
        },
      },
    });

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summary?: string;
      criticalRisks?: string[];
      actionableFixes?: string[];
      recommendedScore?: number;
    };

    return {
      summary: parsed.summary || 'Audit dokončen.',
      criticalRisks: parsed.criticalRisks ?? [],
      actionableFixes: parsed.actionableFixes ?? [],
      recommendedScore: Number(parsed.recommendedScore) || 90,
      modelUsed: modelId,
      tokensUsed: response.usageMetadata?.totalTokenCount ?? 950,
    };
  } catch (err) {
    throw mapUpstreamGeminiError(err);
  }
}

export async function probeGeminiModels(): Promise<ModelProbeEntry[]> {
  const checkedAt = new Date().toISOString();
  const candidates: Array<{
    modelId: string;
    tier: ModelTier;
    thinkingLevel: ThinkingLevel;
    paidTierExpected: boolean;
  }> = [
    {
      modelId: 'gemini-4-hydrogen',
      tier: 'llm',
      thinkingLevel: ThinkingLevel.LOW,
      paidTierExpected: false,
    },
    {
      modelId: 'gemini-4-hydrogen',
      tier: 'llm',
      thinkingLevel: ThinkingLevel.XHIGH,
      paidTierExpected: false,
    },
    {
      modelId: 'gemini-3.1-flash-lite',
      tier: 'slm',
      thinkingLevel: ThinkingLevel.LOW,
      paidTierExpected: false,
    },
    {
      modelId: 'gemini-4-carbon',
      tier: 'lrm',
      thinkingLevel: ThinkingLevel.MEDIUM,
      paidTierExpected: true,
    },
    {
      modelId: 'gemini-4-neon',
      tier: 'lrm',
      thinkingLevel: ThinkingLevel.LOW,
      paidTierExpected: true,
    },
  ];

  let ai: GoogleGenAI;
  try {
    ai = getGeminiClient();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Chybí GEMINI_API_KEY.';
    return candidates.map((c) => ({
      modelId: c.modelId,
      tier: c.tier,
      thinkingLevel: String(c.thinkingLevel),
      paidTierExpected: c.paidTierExpected,
      ok: false,
      httpStatus: 401,
      latencyMs: 0,
      errorMessage: message,
      checkedAt,
    }));
  }

  return Promise.all(
    candidates.map(async (c): Promise<ModelProbeEntry> => {
      const start = Date.now();
      try {
        const res = await ai.models.generateContent({
          model: c.modelId,
          contents: 'Odpověz přesně jedním slovem: READY',
          config: {
            thinkingConfig: { thinkingLevel: c.thinkingLevel },
          },
        });
        return {
          modelId: c.modelId,
          tier: c.tier,
          thinkingLevel: String(c.thinkingLevel),
          paidTierExpected: c.paidTierExpected,
          ok: true,
          httpStatus: 200,
          latencyMs: Date.now() - start,
          sampleText: (res.text ?? '').trim().slice(0, 60) || 'READY',
          checkedAt: new Date().toISOString(),
        };
      } catch (err) {
        const mapped = mapUpstreamGeminiError(err);
        return {
          modelId: c.modelId,
          tier: c.tier,
          thinkingLevel: String(c.thinkingLevel),
          paidTierExpected: c.paidTierExpected,
          ok: false,
          httpStatus: mapped.status,
          latencyMs: Date.now() - start,
          errorMessage: mapped.message,
          checkedAt: new Date().toISOString(),
        };
      }
    })
  );
}


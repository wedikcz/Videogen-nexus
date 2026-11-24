import { Type } from '@google/genai';
import type {
  MadLipzBlock,
  ShotItem,
  SourceItem,
  StudioProject,
  VisualEngineTarget,
} from '../types/studio';
import {
  auditYppCompliance,
  getTemplateById,
  VISUAL_STYLES,
} from '../utils/studioEngine';
import { autoHealProject, runCriticAudit } from '../utils/hardcoreEngines';
import {
  GeminiConfigError,
  generateStudioProject,
  getGeminiClient,
  mapUpstreamGeminiError,
  resolveSafeThinkingLevel,
} from './gemini';

export interface ActionExecutionResult {
  project: StudioProject;
  tokensUsed: number;
  modelUsed: string;
  note: string;
}

async function runStructuredPrompt<T>(params: {
  modelId: string;
  preferDeep?: boolean;
  systemInstruction: string;
  prompt: string;
  responseSchema: Record<string, unknown>;
  onChunk?: (delta: string) => void;
}): Promise<{ data: T; tokensUsed: number }> {
  const ai = getGeminiClient();
  const thinkingLevel = resolveSafeThinkingLevel(params.modelId, Boolean(params.preferDeep));

  try {
    let rawText = '';
    let totalTokens: number | undefined;

    if (params.onChunk) {
      const stream = await ai.models.generateContentStream({
        model: params.modelId,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
      for await (const chunk of stream) {
        const delta = chunk.text ?? '';
        if (delta) {
          rawText += delta;
          params.onChunk(delta);
        }
        if (chunk.usageMetadata?.totalTokenCount) {
          totalTokens = chunk.usageMetadata.totalTokenCount;
        }
      }
    } else {
      const response = await ai.models.generateContent({
        model: params.modelId,
        contents: params.prompt,
        config: {
          systemInstruction: params.systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: params.responseSchema,
        },
      });
      rawText = response.text ?? '';
      totalTokens = response.usageMetadata?.totalTokenCount;
    }

    const cleaned = rawText.trim();
    if (!cleaned) {
      throw new GeminiConfigError('Model vrátil prázdnou odpověď.', 502);
    }

    return {
      data: JSON.parse(cleaned) as T,
      tokensUsed: totalTokens ?? Math.max(350, Math.round(cleaned.length / 3)),
    };
  } catch (err) {
    if (err instanceof GeminiConfigError) throw err;
    throw mapUpstreamGeminiError(err);
  }
}

export async function regenerateSingleBlockAI(params: {
  project: StudioProject;
  blockId: number;
  instruction?: string;
  modelId?: string;
  onChunk?: (delta: string) => void;
}): Promise<ActionExecutionResult> {
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const blocks = params.project.pipelineJson.selected_variant.blocks;
  const target = blocks.find((b) => b.block_id === params.blockId) ?? blocks[0];
  if (!target) {
    throw new GeminiConfigError('Projekt neobsahuje žádný dabingový blok k regeneraci.', 400);
  }

  const neighbors = blocks
    .map((b) => `#${b.block_id} (${b.role}, ${b.start_sec}-${b.end_sec}s): ${b.text}`)
    .join('\n');

  const { data, tokensUsed } = await runStructuredPrompt<{
    text?: string;
    subtitle_text?: string;
    sfx_cue?: string;
    tone?: string;
    pace?: string;
    visual_cue?: string;
  }>({
    modelId: modelUsed,
    preferDeep: false,
    onChunk: params.onChunk,
    systemInstruction:
      'Jsi český režisér dabingu (MadLipz CZ DNA). Přepiš pouze zadaný blok tak, aby byl údernější, o 15 % úspornější pro řeč, navazoval na sousední bloky a splňoval YPP 2025–2027. Titulek max 46 znaků.',
    prompt: `Projekt: ${params.project.title}
Postava: ${params.project.characterBible.name} (${params.project.characterBible.voicePersona})
Úhel humoru: ${params.project.pipelineJson.selected_variant.humor_angle}
Kontext všech bloků:
${neighbors}

Cílový blok k přegenerování: #${target.block_id} (${target.role}, ${target.start_sec}–${target.end_sec} s)
Aktuální text: "${target.text}"
Doplňující pokyn: ${params.instruction?.trim() || 'Zostři pointu a rytmus na rty při zachování stopáže.'}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING },
        subtitle_text: { type: Type.STRING },
        sfx_cue: { type: Type.STRING },
        tone: { type: Type.STRING },
        pace: { type: Type.STRING },
        visual_cue: { type: Type.STRING },
      },
    },
  });

  const nextBlocks: MadLipzBlock[] = blocks.map((b) =>
    b.block_id === target.block_id
      ? {
          ...b,
          text: data.text?.trim() || b.text,
          subtitle_text: (data.subtitle_text?.trim() || data.text?.trim() || b.subtitle_text).slice(0, 48),
          sfx_cue: data.sfx_cue?.trim() || b.sfx_cue,
          delivery: {
            ...b.delivery,
            tone: data.tone?.trim() || b.delivery.tone,
            pace: data.pace?.trim() || b.delivery.pace,
            visual_cue: data.visual_cue?.trim() || b.delivery.visual_cue,
          },
        }
      : b
  );

  const nextShots = params.project.shots.map((shot, idx) =>
    idx === blocks.findIndex((b) => b.block_id === target.block_id)
      ? {
          ...shot,
          prosodyMarkup: data.text?.trim() || shot.prosodyMarkup,
          sfxLayer: data.sfx_cue?.trim() || shot.sfxLayer,
        }
      : shot
  );

  const draftProject: StudioProject = {
    ...params.project,
    updatedAt: new Date().toISOString(),
    modelUsed,
    tokensUsed: params.project.tokensUsed + tokensUsed,
    qcIterations: params.project.qcIterations + 1,
    shots: nextShots,
    pipelineJson: {
      ...params.project.pipelineJson,
      selected_variant: {
        ...params.project.pipelineJson.selected_variant,
        blocks: nextBlocks,
      },
    },
  };

  draftProject.yppAudit = auditYppCompliance({
    pipelineJson: draftProject.pipelineJson,
    style: draftProject.style,
    topicPrompt: draftProject.topicPrompt,
  });

  const critic = runCriticAudit(draftProject);
  const finalProject = critic.passed ? draftProject : autoHealProject(draftProject);

  return {
    project: finalProject,
    tokensUsed,
    modelUsed,
    note: `Blok #${target.block_id} (${target.role}) byl přegenerován modelem ${modelUsed}.`,
  };
}

export async function regenerateStoryboardShotsAI(params: {
  project: StudioProject;
  instruction?: string;
  modelId?: string;
  onChunk?: (delta: string) => void;
}): Promise<ActionExecutionResult> {
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const styleSpec = VISUAL_STYLES.find((s) => s.id === params.project.style) ?? VISUAL_STYLES[0];
  const blocks = params.project.pipelineJson.selected_variant.blocks;

  const { data, tokensUsed } = await runStructuredPrompt<{
    shots?: ShotItem[];
  }>({
    modelId: modelUsed,
    preferDeep: true,
    onChunk: params.onChunk,
    systemInstruction:
      'Jsi kameraman a režisér storyboardu pro LTX 2.5 / Wan 2.2 a wedikcz/video. Vytvoř přesný seznam záběrů sladěný 1:1 s časovými bloky, bez porušení osy a s výraznou dynamikou kamery.',
    prompt: `Projekt: ${params.project.title}
Formát: ${params.project.format}
Vizuální styl: ${styleSpec.label} (${styleSpec.promptModifier})
Character Bible: ${params.project.characterBible.name} — ${params.project.characterBible.continuityLock}
Pokyn režie: ${params.instruction?.trim() || 'Zostři pohyb kamery, přidej pattern-interrupt rámování a konkrétní SFX vrstvy.'}

Bloky časové osy:
${blocks.map((b) => `#${b.block_id} [${b.start_sec.toFixed(1)}-${b.end_sec.toFixed(1)}s] ${b.role}: "${b.text}" | cue: ${b.delivery.visual_cue}`).join('\n')}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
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
    },
  });

  const nextShots: ShotItem[] =
    data.shots && data.shots.length > 0
      ? data.shots.map((s, idx) => ({
          shotNumber: Number(s.shotNumber) || idx + 1,
          timecode:
            s.timecode?.trim() ||
            (blocks[idx] ? `${blocks[idx].start_sec.toFixed(1)}–${blocks[idx].end_sec.toFixed(1)} s` : `${idx * 3}–${(idx + 1) * 3} s`),
          framing: s.framing?.trim() || 'Polodetail (MCU)',
          cameraMovement: s.cameraMovement?.trim() || 'Plynulý nájezd kamery',
          aspectRatio: s.aspectRatio?.trim() || params.project.shots[0]?.aspectRatio || '9:16',
          visualPrompt: s.visualPrompt?.trim() || `${styleSpec.promptModifier}`,
          prosodyMarkup: s.prosodyMarkup?.trim() || blocks[idx]?.text || '',
          sfxLayer: s.sfxLayer?.trim() || blocks[idx]?.sfx_cue || '[whoosh]',
        }))
      : params.project.shots;

  const updated: StudioProject = {
    ...params.project,
    updatedAt: new Date().toISOString(),
    modelUsed,
    tokensUsed: params.project.tokensUsed + tokensUsed,
    qcIterations: params.project.qcIterations + 1,
    shots: nextShots,
  };

  return {
    project: updated,
    tokensUsed,
    modelUsed,
    note: `Přerežírováno ${nextShots.length} záběrů storyboardu modelem ${modelUsed}.`,
  };
}

export async function regenerateVariantScriptAI(params: {
  project: StudioProject;
  humorAngle: string;
  instruction?: string;
  modelId?: string;
  onChunk?: (delta: string) => void;
}): Promise<ActionExecutionResult> {
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const blocks = params.project.pipelineJson.selected_variant.blocks;

  const { data, tokensUsed } = await runStructuredPrompt<{
    hook_summary?: string;
    loop_bridge?: string;
    youtube_title?: string;
    blocks?: MadLipzBlock[];
  }>({
    modelId: modelUsed,
    preferDeep: true,
    onChunk: params.onChunk,
    systemInstruction:
      'Jsi scenárista a dabér MadLipz CZ. Přepiš všechny časové bloky do nového úhlu humoru při zachování časového rozvržení (hook 0:00–0:02s, plynulý loop_bridge na konci, titulky max 46 znaků).',
    prompt: `Projekt: ${params.project.title}
Téma: ${params.project.topicPrompt}
Postava: ${params.project.characterBible.name}
Cílový nový úhel humoru: ${params.humorAngle}
Pokyn: ${params.instruction?.trim() || 'Vytvoř svěží variantu se silným úderem v prvních 2 sekundách a nečekanou pointou.'}

Zachovej stopáž těchto ${blocks.length} bloků:
${blocks.map((b) => `#${b.block_id} (${b.role}) ${b.start_sec.toFixed(1)}-${b.end_sec.toFixed(1)}s: "${b.text}"`).join('\n')}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        hook_summary: { type: Type.STRING },
        loop_bridge: { type: Type.STRING },
        youtube_title: { type: Type.STRING },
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
  });

  const nextBlocks =
    data.blocks && data.blocks.length > 0
      ? data.blocks.map((b, idx) => {
          const orig = blocks[idx];
          return {
            block_id: orig?.block_id ?? b.block_id ?? idx + 1,
            start_sec: orig ? orig.start_sec : Number(b.start_sec) || idx * 4,
            end_sec: orig ? orig.end_sec : Number(b.end_sec) || (idx + 1) * 4,
            role: orig?.role ?? (idx === 0 ? 'hook' : idx === blocks.length - 1 ? 'punchline' : 'setup'),
            speaker: b.speaker?.trim() || params.project.characterBible.name,
            text: b.text?.trim() || orig?.text || '',
            subtitle_text: (b.subtitle_text?.trim() || b.text?.trim() || '').slice(0, 48),
            sfx_cue: b.sfx_cue?.trim() || orig?.sfx_cue || '[whoosh]',
            delivery: {
              tone: b.delivery?.tone?.trim() || 'úderně',
              pace: b.delivery?.pace?.trim() || 'svižně',
              pause_after_sec: Number(b.delivery?.pause_after_sec) || 0.2,
              visual_cue: b.delivery?.visual_cue?.trim() || orig?.delivery.visual_cue || 'Reakční střih',
            },
          };
        })
      : blocks;

  const updatedDraft: StudioProject = {
    ...params.project,
    updatedAt: new Date().toISOString(),
    modelUsed,
    tokensUsed: params.project.tokensUsed + tokensUsed,
    qcIterations: params.project.qcIterations + 1,
    shots: params.project.shots.map((s, idx) => ({
      ...s,
      prosodyMarkup: nextBlocks[idx]?.text || s.prosodyMarkup,
      sfxLayer: nextBlocks[idx]?.sfx_cue || s.sfxLayer,
    })),
    pipelineJson: {
      ...params.project.pipelineJson,
      selected_variant: {
        ...params.project.pipelineJson.selected_variant,
        humor_angle: params.humorAngle,
        hook_summary: data.hook_summary?.trim() || params.project.pipelineJson.selected_variant.hook_summary,
        loop_bridge: data.loop_bridge?.trim() || params.project.pipelineJson.selected_variant.loop_bridge,
        blocks: nextBlocks,
      },
      youtube_metadata: {
        ...params.project.pipelineJson.youtube_metadata,
        title: data.youtube_title?.trim() || params.project.pipelineJson.youtube_metadata.title,
      },
    },
  };

  updatedDraft.yppAudit = auditYppCompliance({
    pipelineJson: updatedDraft.pipelineJson,
    style: updatedDraft.style,
    topicPrompt: updatedDraft.topicPrompt,
  });

  const critic = runCriticAudit(updatedDraft);
  const healed = critic.passed ? updatedDraft : autoHealProject(updatedDraft);

  return {
    project: healed,
    tokensUsed,
    modelUsed,
    note: `Varianta scénáře byla přegenerována pro úhel „${params.humorAngle}“.`,
  };
}

export async function enhanceVisualPromptsAI(params: {
  project: StudioProject;
  engine: VisualEngineTarget;
  modelId?: string;
}): Promise<ActionExecutionResult> {
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const styleSpec = VISUAL_STYLES.find((s) => s.id === params.project.style) ?? VISUAL_STYLES[0];

  const { data, tokensUsed } = await runStructuredPrompt<{
    prompts?: Array<{
      shotNumber: number;
      visualPrompt: string;
      cameraMovement: string;
    }>;
  }>({
    modelId: modelUsed,
    preferDeep: false,
    systemInstruction:
      'Jsi prompt engineer pro generativní video enginy LTX 2.5, Wan 2.2 a Flux Pro. Přepiš visualPrompt u každého záběru do vysoce konkrétní filmové angličtiny se zachováním postavy, rekvizit a barevné palety.',
    prompt: `Cílový engine: ${params.engine}
Styl: ${styleSpec.label} (${styleSpec.promptModifier})
Postava: ${params.project.characterBible.name} | Rekvizity: ${params.project.characterBible.props.join(', ')} | Kontinuita: ${params.project.characterBible.continuityLock}

Záběry:
${params.project.shots.map((s) => `#${s.shotNumber} (${s.timecode}, ${s.framing}): ${s.visualPrompt} | ${s.cameraMovement}`).join('\n')}`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        prompts: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              shotNumber: { type: Type.INTEGER },
              visualPrompt: { type: Type.STRING },
              cameraMovement: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const map = new Map<number, { visualPrompt: string; cameraMovement: string }>();
  for (const p of data.prompts ?? []) {
    map.set(p.shotNumber, p);
  }

  const updated: StudioProject = {
    ...params.project,
    updatedAt: new Date().toISOString(),
    modelUsed,
    tokensUsed: params.project.tokensUsed + tokensUsed,
    shots: params.project.shots.map((s) => {
      const enhanced = map.get(s.shotNumber);
      return enhanced
        ? {
            ...s,
            visualPrompt: enhanced.visualPrompt?.trim() || s.visualPrompt,
            cameraMovement: enhanced.cameraMovement?.trim() || s.cameraMovement,
          }
        : s;
    }),
  };

  return {
    project: updated,
    tokensUsed,
    modelUsed,
    note: `Vizuální prompty pro ${params.engine} byly obohaceny AI (${modelUsed}).`,
  };
}

export async function runSemanticCriticHealAI(params: {
  project: StudioProject;
  extraNotes?: string[];
  modelId?: string;
  onChunk?: (delta: string) => void;
}): Promise<ActionExecutionResult> {
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const preCritic = runCriticAudit(params.project);
  const preYpp = auditYppCompliance({
    pipelineJson: params.project.pipelineJson,
    style: params.project.style,
    topicPrompt: params.project.topicPrompt,
  });

  const issuesList = [
    ...preCritic.issues.map((i) => `[${i.severity}] ${i.title}: ${i.detail}`),
    ...preYpp.recommendations.map((r) => `[YPP] ${r}`),
    ...(params.extraNotes ?? []),
  ];

  const { data, tokensUsed } = await runStructuredPrompt<{
    loop_bridge?: string;
    blocks?: Array<{
      block_id: number;
      text: string;
      subtitle_text: string;
    }>;
  }>({
    modelId: modelUsed,
    preferDeep: true,
    onChunk: params.onChunk,
    systemInstruction:
      'Jsi Critic & YPP Self-Healing Agent. Oprav veškeré sémantické chyby ve scénáři (odstraň duplicitní věty mezi bloky, odstraň zakázané lékařské/finanční/právní rady, zkrať titulky pod 46 znaků, zostři úvodní hook a doplň smyčkový můstek).',
    prompt: `Projekt: ${params.project.title}
Nalezené problémy ke sémantické opravě:
${issuesList.join('\n') || 'Zostři originalitu, odstraň případnou repetitivnost a maximalizuj YPP 2025–2027 skóre.'}

Aktuální bloky:
${params.project.pipelineJson.selected_variant.blocks.map((b) => `#${b.block_id} (${b.role}, ${b.start_sec}-${b.end_sec}s): text="${b.text}" | sub="${b.subtitle_text}"`).join('\n')}
Aktuální loop_bridge: "${params.project.pipelineJson.selected_variant.loop_bridge}"`,
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        loop_bridge: { type: Type.STRING },
        blocks: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              block_id: { type: Type.INTEGER },
              text: { type: Type.STRING },
              subtitle_text: { type: Type.STRING },
            },
          },
        },
      },
    },
  });

  const updatesById = new Map<number, { text: string; subtitle_text: string }>();
  for (const b of data.blocks ?? []) {
    updatesById.set(b.block_id, b);
  }

  const semanticMerged: StudioProject = {
    ...params.project,
    updatedAt: new Date().toISOString(),
    modelUsed,
    tokensUsed: params.project.tokensUsed + tokensUsed,
    pipelineJson: {
      ...params.project.pipelineJson,
      selected_variant: {
        ...params.project.pipelineJson.selected_variant,
        loop_bridge:
          data.loop_bridge?.trim() ||
          params.project.pipelineJson.selected_variant.loop_bridge,
        blocks: params.project.pipelineJson.selected_variant.blocks.map((b) => {
          const patch = updatesById.get(b.block_id);
          return patch
            ? {
                ...b,
                text: patch.text?.trim() || b.text,
                subtitle_text: (patch.subtitle_text?.trim() || patch.text?.trim() || b.subtitle_text).slice(0, 48),
              }
            : b;
        }),
      },
    },
  };

  // Run deterministic Auto-Heal on top to guarantee zero timing gaps, valid YPP flags, and clean subtitles
  const finalProject = autoHealProject(semanticMerged);
  const postCritic = runCriticAudit(finalProject);

  return {
    project: finalProject,
    tokensUsed,
    modelUsed,
    note: `AI Sémantická oprava + Auto-Heal dokončena (Critic ${postCritic.score}/100, YPP ${finalProject.yppAudit.score}/100).`,
  };
}

export async function generateNextEpisodeAI(params: {
  baseProject: StudioProject;
  episodicHooks: string[];
  sources: SourceItem[];
  directionHint?: string;
  modelOverride?: string;
  onChunk?: (delta: string) => void;
}): Promise<StudioProject> {
  const tpl = getTemplateById(params.baseProject.templateId);
  const nextTopic = params.directionHint?.trim()
    ? `${params.directionHint.trim()} (navázání na sérii „${params.baseProject.pipelineJson.series_name}“ po epizodě „${params.baseProject.title}“)`
    : `Další díl série „${params.baseProject.pipelineJson.series_name}“: nové pokračování navazující na „${params.baseProject.title}“ s jiným úhlem než „${params.baseProject.pipelineJson.selected_variant.humor_angle}“ (${tpl.continuationPlans[0]})`;

  const rawNext = await generateStudioProject({
    mode: 'full',
    language: params.baseProject.language,
    format: params.baseProject.format,
    style: params.baseProject.style,
    customStylePrompt: params.baseProject.customStylePrompt,
    templateId: params.baseProject.templateId,
    focusMode: params.baseProject.focusMode,
    topicPrompt: nextTopic,
    thinkingMode: params.baseProject.thinkingUsed,
    sources: params.sources,
    episodicHooks: [
      ...params.episodicHooks,
      params.baseProject.pipelineJson.selected_variant.blocks[0]?.text ?? '',
    ].filter(Boolean),
    modelOverride: params.modelOverride,
    onChunk: params.onChunk,
  });

  const critic = runCriticAudit(rawNext);
  return critic.passed ? rawNext : autoHealProject(rawNext);
}

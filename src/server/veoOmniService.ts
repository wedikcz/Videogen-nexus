import fs from 'fs';
import path from 'path';
import { Type } from '@google/genai';
import type {
  GeneratedVideoAsset,
  StudioProject,
  VeoWanVideoSpec,
} from '../types/studio';
import { createStableId } from '../utils/studioEngine';
import {
  buildUnifiedVideoPrompt,
  validateVeoOmniConstraints,
} from '../utils/videoDirectorEngine';
import {
  GeminiConfigError,
  getGeminiClient,
  getInteractionsGeminiClient,
  mapUpstreamGeminiError,
  resolveSafeThinkingLevel,
} from './gemini';

export const MEDIA_DIR = path.resolve(process.cwd(), '.data', 'media');

export function ensureMediaDir(): void {
  if (!fs.existsSync(MEDIA_DIR)) {
    fs.mkdirSync(MEDIA_DIR, { recursive: true });
  }
}

export function saveMediaFile(filename: string, buffer: Buffer): string {
  ensureMediaDir();
  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const fullPath = path.join(MEDIA_DIR, safeName);
  fs.writeFileSync(fullPath, buffer);
  return `/api/media/${safeName}`;
}

function parseDataUrl(dataUrl: string): { mimeType: string; base64: string } | null {
  const match = dataUrl.match(/^data:(.+?);base64,(.+)$/i);
  if (!match) return null;
  return {
    mimeType: match[1].split(';')[0].trim(),
    base64: match[2],
  };
}

function resolveExistingMediaBase64(mediaUrl: string): { mimeType: string; base64: string } | null {
  const cleanName = path.basename(mediaUrl.replace('/api/media/', ''));
  const target = path.join(MEDIA_DIR, cleanName);
  if (!fs.existsSync(target)) return null;
  const buf = fs.readFileSync(target);
  const ext = path.extname(cleanName).toLowerCase();
  const mimeType =
    ext === '.webm'
      ? 'video/webm'
      : ext === '.png'
        ? 'image/png'
        : ext === '.wav'
          ? 'audio/wav'
          : 'video/mp4';
  return {
    mimeType,
    base64: buf.toString('base64'),
  };
}

export interface VeoDirectorBlueprintResult {
  enhancedPrompt: string;
  negativePrompt: string;
  foleySfxPrompt: string;
  ambiencePrompt: string;
  musicCuePrompt: string;
  dialogueText: string;
  directorNotes: string;
  tokensUsed: number;
  modelUsed: string;
}

export async function compileAiDirectorBlueprintServer(params: {
  spec: VeoWanVideoSpec;
  project?: StudioProject;
  modelId?: string;
  onChunk?: (delta: string) => void;
}): Promise<VeoDirectorBlueprintResult> {
  const ai = getGeminiClient();
  const modelUsed = params.modelId?.trim() || 'gemini-4-hydrogen';
  const thinkingLevel = resolveSafeThinkingLevel(modelUsed, true);

  const systemInstruction = `Jsi hlavní filmový režisér, kameraman a sound designer pro Veo 3, Wan 2.2 (14B MoE) a LTX 2.5.
Tvým úkolem je povýšit uživatelův nápad do přesného, filmově konkrétního režijního zadání pro generátor videa:
- enhancedPrompt: bohatý filmový popis v angličtině se zřetelným pohybem kamery, fyzikou hmoty/tekutin/oblečení, osvětlením, materiály a jasnou akcí postavy (max 700 znaků).
- negativePrompt: přesné anglické zábrany proti artefaktům, morfování prstů a textovým vodoznakům.
- foleySfxPrompt, ambiencePrompt, musicCuePrompt: konkrétní vrstvy zvuku pro Veo 3 native audio a WebAudio syntézu.
- dialogueText: úderná replika v jazyce projektu (max 14 slov pro snadný lip-sync).
- directorNotes: stručné české shrnutí proč toto nastavení vyhrává nad konkurencí (YPP originalita, rytmus, fyzika).`;

  const prompt = `Projekt: ${params.project?.title ?? 'Samostatná scéna'}
Postava: ${params.project?.characterBible.name ?? 'Výchozí protagonista'} (${params.project?.characterBible.continuityLock ?? 'stálý design'})
Režim generování: ${params.spec.mode}
Formát: ${params.spec.aspectRatio}, ${params.spec.durationSec}s @ ${params.spec.fps}fps
Kamera: ${params.spec.cameraMotion} (intenzita ${params.spec.motionIntensity}/10, zóna ${params.spec.motionBrushZone}), objektiv ${params.spec.lensFocalMm}mm
Osvětlení: ${params.spec.lighting} | Fyzika: ${params.spec.physicsPreset}
Původní popis scény: ${params.spec.prompt}
Původní replika: ${params.spec.dialogueText}`;

  try {
    let rawText = '';
    let totalTokens: number | undefined;

    const schema = {
      type: Type.OBJECT,
      properties: {
        enhancedPrompt: { type: Type.STRING },
        negativePrompt: { type: Type.STRING },
        foleySfxPrompt: { type: Type.STRING },
        ambiencePrompt: { type: Type.STRING },
        musicCuePrompt: { type: Type.STRING },
        dialogueText: { type: Type.STRING },
        directorNotes: { type: Type.STRING },
      },
      required: [
        'enhancedPrompt',
        'negativePrompt',
        'foleySfxPrompt',
        'ambiencePrompt',
        'musicCuePrompt',
        'dialogueText',
        'directorNotes',
      ],
    };

    if (params.onChunk) {
      const stream = await ai.models.generateContentStream({
        model: modelUsed,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: schema,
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
      const res = await ai.models.generateContent({
        model: modelUsed,
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
          responseMimeType: 'application/json',
          responseSchema: schema,
        },
      });
      rawText = res.text ?? '';
      totalTokens = res.usageMetadata?.totalTokenCount;
    }

    const parsed = JSON.parse(rawText.trim()) as Partial<VeoDirectorBlueprintResult>;
    return {
      enhancedPrompt: parsed.enhancedPrompt?.trim() || params.spec.prompt,
      negativePrompt: parsed.negativePrompt?.trim() || params.spec.negativePrompt,
      foleySfxPrompt: parsed.foleySfxPrompt?.trim() || params.spec.foleySfxPrompt,
      ambiencePrompt: parsed.ambiencePrompt?.trim() || params.spec.ambiencePrompt,
      musicCuePrompt: parsed.musicCuePrompt?.trim() || params.spec.musicCuePrompt,
      dialogueText: parsed.dialogueText?.trim() || params.spec.dialogueText,
      directorNotes: parsed.directorNotes?.trim() || 'Režijní blueprint připraven.',
      tokensUsed: totalTokens ?? 480,
      modelUsed,
    };
  } catch (err) {
    if (err instanceof GeminiConfigError) throw err;
    throw mapUpstreamGeminiError(err);
  }
}

export async function generateOmniVideoServer(params: {
  spec: VeoWanVideoSpec;
  project?: StudioProject;
  parentAssetId?: string;
}): Promise<{ asset: GeneratedVideoAsset; tokensUsed: number }> {
  const ai = getInteractionsGeminiClient();
  const validation = validateVeoOmniConstraints(params.spec);
  if (!validation.valid) {
    throw new GeminiConfigError(validation.errors[0], 400);
  }

  const compiledPrompt = buildUnifiedVideoPrompt(params.spec, params.project);
  const durationLabel = `${validation.clampedDurationSec}s` as '3s' | '4s' | '5s' | '6s' | '7s' | '8s' | '9s' | '10s' | '11s' | '12s' | '13s' | '14s' | '15s';

  type InteractionInputItem =
    | { type: 'text'; text: string }
    | { type: 'image'; data: string; mime_type: string }
    | { type: 'video'; data: string; mime_type: string };

  const inputItems: InteractionInputItem[] = [];

  if (params.spec.mode === 'image_to_video' && params.spec.startKeyframeDataUrl) {
    const parsed = parseDataUrl(params.spec.startKeyframeDataUrl);
    if (parsed) {
      inputItems.push({ type: 'image', data: parsed.base64, mime_type: parsed.mimeType });
    }
  } else if (params.spec.mode === 'first_last_frame') {
    const startParsed = params.spec.startKeyframeDataUrl
      ? parseDataUrl(params.spec.startKeyframeDataUrl)
      : null;
    const endParsed = params.spec.endKeyframeDataUrl
      ? parseDataUrl(params.spec.endKeyframeDataUrl)
      : null;
    if (startParsed) {
      inputItems.push({ type: 'image', data: startParsed.base64, mime_type: startParsed.mimeType });
    }
    if (endParsed) {
      inputItems.push({ type: 'image', data: endParsed.base64, mime_type: endParsed.mimeType });
    }
  } else if (params.spec.mode === 'ingredients' && params.spec.referenceImageDataUrls) {
    for (const refUrl of params.spec.referenceImageDataUrls.slice(0, 6)) {
      const parsed = parseDataUrl(refUrl);
      if (parsed) {
        inputItems.push({ type: 'image', data: parsed.base64, mime_type: parsed.mimeType });
      }
    }
  } else if (
    (params.spec.mode === 'video_to_video' || params.spec.mode === 'extend_video') &&
    !params.spec.previousInteractionId
  ) {
    const inlineVid = params.spec.sourceVideoDataUrl
      ? parseDataUrl(params.spec.sourceVideoDataUrl)
      : params.spec.sourceVideoMediaUrl
        ? resolveExistingMediaBase64(params.spec.sourceVideoMediaUrl)
        : null;
    if (inlineVid) {
      inputItems.push({ type: 'video', data: inlineVid.base64, mime_type: inlineVid.mimeType });
    }
  }

  const actionText =
    params.spec.mode === 'extend_video'
      ? `Extend seamlessly from the final frame of the clip for ${validation.clampedDurationSec}s: ${compiledPrompt}`
      : compiledPrompt;

  inputItems.push({ type: 'text', text: actionText });

  const requestInput: string | InteractionInputItem[] =
    inputItems.length === 1 && !params.spec.previousInteractionId
      ? actionText
      : inputItems;

  try {
    // Use Interactions API (`gemini-omni-1.2-flash`) strictly per Google GenAI Omni specification
    const interaction = await (ai.interactions.create as Function)(
      {
        model: 'gemini-omni-1.2-flash',
        input: requestInput,
        ...(params.spec.previousInteractionId
          ? { previous_interaction_id: params.spec.previousInteractionId }
          : {}),
        store: true,
        background: false,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: params.spec.aspectRatio,
          duration: durationLabel,
          resolution: params.spec.resolution,
        },
      },
      { timeout: 300000 }
    );

    const outputVideo = interaction?.output_video as
      | { data?: string; uri?: string; mime_type?: string }
      | undefined;

    let mediaUrl = '';
    let sizeBytes = 0;
    const mimeType = outputVideo?.mime_type || 'video/mp4';

    if (outputVideo?.data) {
      const buf = Buffer.from(outputVideo.data, 'base64');
      sizeBytes = buf.length;
      const ext = mimeType.includes('webm') ? 'webm' : 'mp4';
      const assetId = createStableId('vid');
      mediaUrl = saveMediaFile(`${assetId}.${ext}`, buf);
    } else if (outputVideo?.uri) {
      mediaUrl = outputVideo.uri;
    } else {
      throw new GeminiConfigError('Omni Flash dokončil interakci bez video výstupu.', 502);
    }

    const asset: GeneratedVideoAsset = {
      id: createStableId('vasset'),
      projectId: params.project?.id ?? 'standalone',
      mode: params.spec.mode,
      engine: 'veo_omni_flash',
      modelUsed: 'gemini-omni-1.2-flash',
      prompt: params.spec.prompt,
      compiledPrompt,
      aspectRatio: params.spec.aspectRatio,
      durationSec: validation.clampedDurationSec,
      resolution: params.spec.resolution,
      fps: params.spec.fps,
      seed: params.spec.seed,
      cameraMotion: params.spec.cameraMotion,
      physicsPreset: params.spec.physicsPreset,
      mediaUrl,
      mimeType,
      interactionId: interaction?.id,
      parentAssetId: params.parentAssetId,
      hasNativeAudio: params.spec.enableNativeAudio,
      createdAt: new Date().toISOString(),
      sizeBytes,
    };

    return {
      asset,
      tokensUsed: 2400,
    };
  } catch (err) {
    if (err instanceof GeminiConfigError) throw err;
    throw mapUpstreamGeminiError(err);
  }
}

export async function generateKeyframeImageServer(params: {
  prompt: string;
  aspectRatio: '16:9' | '9:16';
}): Promise<{ mediaUrl: string; dataUrl: string; tokensUsed: number; modelUsed: string }> {
  const ai = getInteractionsGeminiClient();
  const modelUsed = 'gemini-3.1-flash-lite-image';

  try {
    const interaction = await (ai.interactions.create as Function)({
      model: modelUsed,
      input: params.prompt,
      response_modalities: ['image', 'text'],
      generation_config: {
        image_config: {
          aspect_ratio: params.aspectRatio,
          image_size: '1K',
        },
      },
    });

    const outImg = interaction?.output_image as
      | { data?: string; mime_type?: string }
      | undefined;
    if (!outImg?.data) {
      throw new GeminiConfigError('Model nevrátil vygenerovaný keyframe obrázek.', 502);
    }

    const mimeType = outImg.mime_type || 'image/png';
    const buf = Buffer.from(outImg.data, 'base64');
    const filename = `${createStableId('keyframe')}.png`;
    const mediaUrl = saveMediaFile(filename, buf);

    return {
      mediaUrl,
      dataUrl: `data:${mimeType};base64,${outImg.data}`,
      tokensUsed: 420,
      modelUsed,
    };
  } catch (err) {
    if (err instanceof GeminiConfigError) throw err;
    throw mapUpstreamGeminiError(err);
  }
}

export async function generateVeoSpeechAudioServer(params: {
  dialogueText: string;
  voiceName: VeoWanVideoSpec['voiceName'];
  actingStyle: string;
  backchannelTags: boolean;
}): Promise<{ audioUrl: string; modelUsed: string; tokensUsed: number }> {
  const ai = getInteractionsGeminiClient();
  const modelUsed = 'gemini-3.8-flash-lite-tts';
  const spokenText = params.backchannelTags
    ? `${params.dialogueText.trim()} |yeah|`
    : params.dialogueText.trim();

  try {
    const interaction = await (ai.interactions.create as Function)({
      model: modelUsed,
      input: [
        {
          type: 'text',
          text: spokenText,
          annotations: [
            {
              type: 'speech_metadata',
              speaker: 'Protagonista',
              style: params.actingStyle || 'expressive natural delivery',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [{ speaker: 'Protagonista', voice: params.voiceName }],
      },
    });

    const outAudio = interaction?.output_audio as
      | { data?: string; mime_type?: string }
      | undefined;

    if (!outAudio?.data) {
      throw new GeminiConfigError('TTS model nevrátil audio stopu.', 502);
    }

    const buf = Buffer.from(outAudio.data, 'base64');
    const audioUrl = saveMediaFile(`${createStableId('tts')}.wav`, buf);

    return {
      audioUrl,
      modelUsed,
      tokensUsed: 260,
    };
  } catch (err) {
    if (err instanceof GeminiConfigError) throw err;
    throw mapUpstreamGeminiError(err);
  }
}

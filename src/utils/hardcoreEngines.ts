import type {
  CompiledVisualPrompt,
  CriticIssue,
  CriticReport,
  FocusModeId,
  MadLipzBlock,
  SmartInputKind,
  StudioProject,
  TemplateId,
  VideoFormatId,
  VisualEngineTarget,
  VisualStyleId,
} from '../types/studio';
import { FORMAT_SPECS, VISUAL_STYLES, auditYppCompliance } from './studioEngine';

const BANNED_GREETING_RX = /^(čau\s+lidi|ahoj\s+všichni|vítám\s+vás|hey\s+guys|hello\s+everyone|dobrý\s+den)[,!.\s]*/i;

export function classifySmartInput(rawInput: string, fileName?: string): SmartInputKind {
  const trimmed = rawInput.trim();
  const lowerName = (fileName ?? '').toLowerCase();

  if (/^https?:\/\/(www\.)?github\.com\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+/i.test(trimmed)) {
    return 'github_repo';
  }
  if (/^https?:\/\/(www\.)?(youtube\.com|youtu\.be)\//i.test(trimmed)) {
    return 'youtube_url';
  }
  if (/^https?:\/\/\S+$/i.test(trimmed)) {
    return 'web_url';
  }
  if (
    lowerName.endsWith('.srt') ||
    lowerName.endsWith('.vtt') ||
    /\d{2}:\d{2}:\d{2}[,.]\d{3}\s+-->\s+\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(trimmed)
  ) {
    return 'srt_or_transcript';
  }
  if (
    lowerName.endsWith('.json') ||
    lowerName.endsWith('.csv') ||
    lowerName.endsWith('.ts') ||
    lowerName.endsWith('.py') ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    /(^|\n)(export\s+|function\s+|const\s+|def\s+|import\s+)/.test(trimmed)
  ) {
    return 'code_or_data';
  }
  return 'raw_idea';
}

export function recommendRoutingForInput(
  inputKind: SmartInputKind,
  textSample: string
): {
  recommendedTemplate: TemplateId;
  recommendedFormat: VideoFormatId;
  recommendedStyle: VisualStyleId;
  recommendedFocusMode: FocusModeId;
} {
  const lower = textSample.toLowerCase();

  if (inputKind === 'github_repo' || inputKind === 'code_or_data') {
    return {
      recommendedTemplate: 'expertni_panel',
      recommendedFormat: 'vysvetleni',
      recommendedStyle: 'klasicky',
      recommendedFocusMode: 'reverzni_inzenyrstvi',
    };
  }

  if (inputKind === 'youtube_url' || inputKind === 'srt_or_transcript') {
    return {
      recommendedTemplate: 'viral_meme_factory',
      recommendedFormat: 'kratky',
      recommendedStyle: 'kawaii',
      recommendedFocusMode: 'madlipz_cz',
    };
  }

  if (/jezevec|bobr|vydra|zvíř|les|chalup|přírod|rybník/.test(lower)) {
    return {
      recommendedTemplate: 'vidlacky_pruvodce',
      recommendedFormat: 'medium',
      recommendedStyle: 'retro_tisk',
      recommendedFocusMode: 'sablony',
    };
  }

  if (/meeting|korporát|sprint|manažer|onboarding|parodi|satir/.test(lower)) {
    return {
      recommendedTemplate: 'chytre_parodie',
      recommendedFormat: 'medium',
      recommendedStyle: 'starodavny',
      recommendedFocusMode: 'sablony',
    };
  }

  if (/návod|tutorial|jak\s+na|krok\s+za\s+krokem|termux|gguf|cloudflare|architektur/.test(lower)) {
    return {
      recommendedTemplate: 'edukacni_explainer',
      recommendedFormat: 'large',
      recommendedStyle: 'tabule',
      recommendedFocusMode: 'sablony',
    };
  }

  return {
    recommendedTemplate: 'komercni_makak',
    recommendedFormat: 'kratky',
    recommendedStyle: 'vystrihovankovy',
    recommendedFocusMode: 'sablony',
  };
}

export function isPublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function runCriticAudit(project: StudioProject): CriticReport {
  const blocks = project.pipelineJson.selected_variant.blocks;
  const issues: CriticIssue[] = [];
  const checksTotal = 8;

  const firstBlock = blocks[0];
  if (!firstBlock || firstBlock.start_sec > 0.5 || firstBlock.end_sec > 3.2) {
    issues.push({
      code: 'hook_timing',
      severity: 'error',
      title: 'Úvodní hook přesahuje limit 3,2 s',
      detail: 'První blok musí začít do 0,5 s a udeřit pointou nejpozději do 3,2 s pro udržení retence.',
      autoFixable: true,
    });
  }

  if (firstBlock && BANNED_GREETING_RX.test(firstBlock.text.trim())) {
    issues.push({
      code: 'no_greeting_fluff',
      severity: 'warning',
      title: 'Zbytečný pozdrav v úvodním hooku',
      detail: 'Pozdravy typu „Čau lidi“ snižují 3s retenci. Začněte rovnou paradoxem nebo faktem.',
      autoFixable: true,
    });
  }

  let hasContinuityProblem = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.end_sec <= b.start_sec) {
      hasContinuityProblem = true;
      break;
    }
    if (i > 0) {
      const prev = blocks[i - 1];
      if (b.start_sec < prev.end_sec - 0.05 || b.start_sec - prev.end_sec > 0.5) {
        hasContinuityProblem = true;
        break;
      }
    }
  }
  if (hasContinuityProblem) {
    issues.push({
      code: 'timeline_continuity',
      severity: 'error',
      title: 'Časové překryvy nebo mezery na ose',
      detail: 'Některé dabingové bloky se překrývají nebo mají mezi sebou mezeru větší než 0,5 s.',
      autoFixable: true,
    });
  }

  const longSubtitles = blocks.filter((b) => b.subtitle_text.trim().length > 48);
  if (longSubtitles.length > 0) {
    issues.push({
      code: 'subtitle_safe_length',
      severity: 'warning',
      title: `${longSubtitles.length}× titulek delší než 48 znaků`,
      detail: 'Titulky nad 48 znaků se v bezpečné zóně Shorts/Reels zalamují do 3 a více řádků.',
      autoFixable: true,
    });
  }

  if (project.pipelineJson.selected_variant.loop_bridge.trim().length < 10) {
    issues.push({
      code: 'loop_bridge_present',
      severity: 'warning',
      title: 'Slabý nebo chybějící smyčkový můstek',
      detail: 'Smyčkový konec (`loop_bridge`) by měl mít alespoň 10 znaků a plynule navázat na 0:00 s.',
      autoFixable: true,
    });
  }

  const transforms = project.pipelineJson.ypp_compliance.visual_transformation_required ?? [];
  const voiceMode = project.pipelineJson.ypp_compliance.voice_transformation_mode;
  if (
    transforms.length < 2 ||
    (voiceMode !== 'original_human_dubbing' && voiceMode !== 'directed_prosody_mix')
  ) {
    issues.push({
      code: 'ypp_transformations',
      severity: 'error',
      title: 'Nedostatečné YPP transformace audia/videa',
      detail: 'Vyžadovány jsou min. 2 vizuální transformace a režírovaná prosodie nebo autorský dabing.',
      autoFixable: true,
    });
  }

  if (project.shots.length < blocks.length) {
    issues.push({
      code: 'shot_sync',
      severity: 'warning',
      title: 'Neúplný storyboard vůči dabingovým blokům',
      detail: `Chybí záběry pro ${blocks.length - project.shots.length} bloků scénáře.`,
      autoFixable: true,
    });
  }

  const normalizedLines = blocks.map((b) => b.text.trim().toLowerCase()).filter(Boolean);
  if (new Set(normalizedLines).size < normalizedLines.length) {
    issues.push({
      code: 'no_duplicate_lines',
      severity: 'error',
      title: 'Duplicitní replika mezi bloky',
      detail: 'Opakování identického textu zvyšuje riziko označení za repetitivní obsah (YPP 2025).',
      autoFixable: false,
    });
  }

  const checksPassed = Math.max(0, checksTotal - issues.length);
  const penalty = issues.reduce((acc, item) => acc + (item.severity === 'error' ? 16 : 7), 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));

  return {
    passed: issues.every((i) => i.severity !== 'error') && score >= 85,
    score,
    checksTotal,
    checksPassed,
    issues,
  };
}

function shortenSubtitleSafe(text: string, maxLen = 48): string {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 20 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

export function autoHealProject(project: StudioProject): StudioProject {
  const cloned = structuredClone(project);
  const formatSpec = FORMAT_SPECS[cloned.format] ?? FORMAT_SPECS.kratky;
  const styleSpec = VISUAL_STYLES.find((s) => s.id === cloned.style) ?? VISUAL_STYLES[0];

  let cursor = 0;
  const healedBlocks: MadLipzBlock[] = cloned.pipelineJson.selected_variant.blocks.map(
    (block, idx) => {
      let cleanText = block.text.trim();
      if (idx === 0) {
        cleanText = cleanText.replace(BANNED_GREETING_RX, '').trim() || cleanText;
      }

      const rawDuration = Math.max(1.8, block.end_sec - block.start_sec);
      const duration = idx === 0 ? Math.min(2.6, Math.max(1.8, rawDuration)) : Math.min(6.0, rawDuration);
      const startSec = Number(cursor.toFixed(1));
      const endSec = Number((cursor + duration).toFixed(1));
      cursor = endSec;

      const subBase = block.subtitle_text.trim() || cleanText;
      const safeSub = shortenSubtitleSafe(subBase, 48);

      return {
        ...block,
        block_id: idx + 1,
        start_sec: startSec,
        end_sec: endSec,
        text: cleanText,
        subtitle_text: safeSub,
        sfx_cue: block.sfx_cue?.trim() || (idx === 0 ? '[whoosh]' : '[pop]'),
      };
    }
  );

  cloned.pipelineJson.selected_variant.blocks = healedBlocks;
  if (healedBlocks.length > 0) {
    cloned.pipelineJson.target_duration_sec = Math.round(
      healedBlocks[healedBlocks.length - 1].end_sec
    );
  }

  if (cloned.pipelineJson.selected_variant.loop_bridge.trim().length < 10) {
    const firstWords = healedBlocks[0]?.text.split(' ').slice(0, 4).join(' ') || 'začínáme';
    cloned.pipelineJson.selected_variant.loop_bridge = `…a přesně proto se vracíme k: ${firstWords}.`;
  }

  const existingTransforms = new Set(
    cloned.pipelineJson.ypp_compliance.visual_transformation_required ?? []
  );
  existingTransforms.add('crop_and_reframe');
  existingTransforms.add('custom_subtitles_safe_zone');
  existingTransforms.add('original_audio_ducked_or_muted');
  cloned.pipelineJson.ypp_compliance.visual_transformation_required =
    Array.from(existingTransforms);

  if (
    cloned.pipelineJson.ypp_compliance.voice_transformation_mode !== 'original_human_dubbing' &&
    cloned.pipelineJson.ypp_compliance.voice_transformation_mode !== 'directed_prosody_mix'
  ) {
    cloned.pipelineJson.ypp_compliance.voice_transformation_mode = 'directed_prosody_mix';
  }

  // Synchronize shots count with blocks
  cloned.shots = healedBlocks.map((b, idx) => {
    const existing = cloned.shots[idx];
    return {
      shotNumber: idx + 1,
      timecode: `${b.start_sec.toFixed(1)}–${b.end_sec.toFixed(1)} s`,
      framing: existing?.framing || (idx === 0 ? 'Detail (CU)' : 'Polodetail (MCU)'),
      cameraMovement: existing?.cameraMovement || (idx === 0 ? 'Rychlý punch-in zoom' : 'Jemný push-in'),
      aspectRatio: existing?.aspectRatio || formatSpec.aspectRatio,
      visualPrompt:
        existing?.visualPrompt || `${styleSpec.promptModifier}; ${b.delivery.visual_cue}`,
      prosodyMarkup: b.text,
      sfxLayer: b.sfx_cue || '[clean]',
    };
  });

  cloned.yppAudit = auditYppCompliance({
    pipelineJson: cloned.pipelineJson,
    style: cloned.style,
    topicPrompt: cloned.topicPrompt,
  });
  cloned.pipelineJson.ypp_compliance.score = cloned.yppAudit.score;
  cloned.qcIterations = (cloned.qcIterations || 1) + 1;
  cloned.updatedAt = new Date().toISOString();

  return cloned;
}

export function compileVisualPrompts(
  project: StudioProject,
  options?: {
    engine?: VisualEngineTarget;
    seed?: number;
    cfgScale?: number;
    fps?: number;
  }
): CompiledVisualPrompt[] {
  const engine: VisualEngineTarget =
    options?.engine ??
    (project.characterBible.avatarKey === 'wan_2_2' ? 'wan_2_2' : 'ltx_2_5');
  const baseSeed = options?.seed ?? 420815;
  const cfgScale = options?.cfgScale ?? (engine === 'ltx_2_5' ? 3.5 : 5.0);
  const fps = options?.fps ?? 24;

  const isVertical = project.format === 'kratky';
  const resolution = isVertical ? '768x1344' : '1344x768';
  const styleSpec = VISUAL_STYLES.find((s) => s.id === project.style) ?? VISUAL_STYLES[0];
  const styleModifier =
    project.style === 'vlastni' && project.customStylePrompt?.trim()
      ? project.customStylePrompt.trim()
      : styleSpec.promptModifier;

  const negativePrompt =
    'blurry, watermark, subtitle burn-in, deformed hands, extra limbs, inconsistent face, flat lighting, stock photo watermark, lowres';

  return project.shots.map((shot, idx) => {
    const block = project.pipelineJson.selected_variant.blocks[idx];
    const durationSec = block
      ? Number(Math.max(1.5, block.end_sec - block.start_sec).toFixed(1))
      : 3.0;

    return {
      shotNumber: shot.shotNumber,
      timecode: shot.timecode,
      engine,
      resolution,
      fps,
      durationSec,
      seed: baseSeed + idx,
      cfgScale,
      positivePrompt: `[${project.characterBible.name}] ${shot.framing}, ${shot.cameraMovement}. ${shot.visualPrompt}. Style: ${styleModifier}. Props: ${project.characterBible.props.join(', ')}. Continuity: ${project.characterBible.continuityLock}`,
      negativePrompt,
      cameraMotion: shot.cameraMovement,
      continuityTag: `${project.characterBible.id}_lock_v1`,
    };
  });
}

function formatSrtTimestamp(seconds: number, separator: ',' | '.'): string {
  const safeMs = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(safeMs / 3600000);
  const mins = Math.floor((safeMs % 3600000) / 60000);
  const secs = Math.floor((safeMs % 60000) / 1000);
  const ms = safeMs % 1000;

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}${separator}${String(ms).padStart(3, '0')}`;
}

export function generateSrtSubtitles(blocks: MadLipzBlock[]): string {
  return blocks
    .map((block, index) => {
      const start = formatSrtTimestamp(block.start_sec, ',');
      const end = formatSrtTimestamp(block.end_sec, ',');
      const line = block.subtitle_text.trim() || block.text.trim();
      return `${index + 1}\n${start} --> ${end}\n${line}`;
    })
    .join('\n\n');
}

export function generateVttSubtitles(blocks: MadLipzBlock[]): string {
  const cues = blocks
    .map((block) => {
      const start = formatSrtTimestamp(block.start_sec, '.');
      const end = formatSrtTimestamp(block.end_sec, '.');
      const line = block.subtitle_text.trim() || block.text.trim();
      return `${start} --> ${end}\n${line}`;
    })
    .join('\n\n');
  return `WEBVTT\n\n${cues}`;
}

export function generateWedikczRenderScript(project: StudioProject): string {
  const isVertical = project.format === 'kratky';
  const scaleExpr = isVertical ? '1080:1920' : '1920:1080';
  const safeId = project.id.replace(/[^a-zA-Z0-9_-]/g, '_');

  return `#!/usr/bin/env bash
set -euo pipefail

# EDC-VideoNexus · wedikcz/video YPP-Safe Render Script
# Projekt: ${project.title}
# Formát: ${project.format} (${isVertical ? '9:16' : '16:9'}) · YPP skóre: ${project.yppAudit.score}/100

JSON_FILE="${safeId}_wedikcz_video.json"
SRT_FILE="${safeId}_subtitles.srt"
INPUT_VIDEO="\${1:-raw_input.mp4}"
VOICE_AUDIO="\${2:-voiceover_cz.wav}"
OUTPUT_VIDEO="${safeId}_ypp_safe.mp4"

# 1. Spuštění wedikcz/video pipeline (pokud je dostupné render_ypp_safe.py)
if [ -f "render_ypp_safe.py" ]; then
  python3 render_ypp_safe.py \\
    --input "$INPUT_VIDEO" \\
    --pipeline-json "$JSON_FILE" \\
    --subtitles "$SRT_FILE" \\
    --voiceover "$VOICE_AUDIO" \\
    --output "$OUTPUT_VIDEO"
else
  # 2. Záložní přímý FFmpeg YPP-Safe pass (reframe + bezpečné titulky + loudness -14 LUFS)
  ffmpeg -y -i "$INPUT_VIDEO" -i "$VOICE_AUDIO" \\
    -filter_complex "[0:v]scale=${scaleExpr}:force_original_aspect_ratio=increase,crop=${scaleExpr},subtitles=$SRT_FILE:force_style='Alignment=2,MarginV=120,Fontsize=20,Outline=2'[v];[1:a]loudnorm=I=-14:TP=-1.5:LRA=11[a]" \\
    -map "[v]" -map "[a]" \\
    -c:v libx264 -preset medium -crf 19 -c:a aac -b:a 192k \\
    -shortest "$OUTPUT_VIDEO"
fi

echo "Hotovo: $OUTPUT_VIDEO"
`;
}

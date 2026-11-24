import type {
  GeneratedVideoAsset,
  StudioChatAction,
  StudioProject,
  VideoExportFormat,
  VideoFormatVariant,
} from '../types/studio';
import { auditYppCompliance, createStableId } from './studioEngine';

export interface FormatCatalogEntry {
  format: VideoExportFormat;
  label: string;
  shortTag: string;
  description: string;
  variant?: VideoFormatVariant;
}

const FORMAT_CATALOG: Array<{
  format: VideoExportFormat;
  label: string;
  shortTag: string;
  description: string;
}> = [
  {
    format: 'mp4',
    label: 'MP4 (H.264 + AAC)',
    shortTag: 'MP4',
    description: 'Univerzální formát pro YouTube, Shorts, Reels, iOS i prohlížeče',
  },
  {
    format: 'mov',
    label: 'MOV (HQ Master)',
    shortTag: 'MOV',
    description: 'Střihový master pro DaVinci Resolve, Premiere a Final Cut',
  },
  {
    format: 'webm',
    label: 'WebM (VP8/VP9)',
    shortTag: 'WebM',
    description: 'Nativní webový kontejner s nízkou velikostí souboru',
  },
  {
    format: 'gif',
    label: 'GIF (Animovaný náhled)',
    shortTag: 'GIF',
    description: 'Rychlá animovaná smyčka pro sociální sítě a dokumentaci',
  },
];

export function normalizeAssetVariants(asset: GeneratedVideoAsset): VideoFormatVariant[] {
  const byKey = new Map<string, VideoFormatVariant>();
  for (const v of asset.variants ?? []) {
    const q = v.quality ?? 'hq';
    byKey.set(`${v.format}:${q}`, { ...v, quality: q });
  }
  const primaryExt = asset.mimeType.includes('mp4')
    ? 'mp4'
    : asset.mediaUrl.toLowerCase().endsWith('.mov')
      ? 'mov'
      : asset.mediaUrl.toLowerCase().endsWith('.gif')
        ? 'gif'
        : 'webm';
  if (!byKey.has(`${primaryExt}:hq`) && asset.mediaUrl) {
    byKey.set(`${primaryExt}:hq`, {
      format: primaryExt,
      mediaUrl: asset.mediaUrl,
      mimeType: asset.mimeType || (primaryExt === 'mp4' ? 'video/mp4' : 'video/webm'),
      sizeBytes: asset.sizeBytes ?? 0,
      codecLabel: primaryExt === 'mp4' ? 'H.264 + AAC' : 'WebM',
      createdAt: asset.createdAt,
      quality: 'hq',
      resolutionLabel: asset.resolution,
    });
  }
  return Array.from(byKey.values());
}

export function getAvailableAssetFormats(asset: GeneratedVideoAsset): FormatCatalogEntry[] {
  const variants = normalizeAssetVariants(asset);
  const byFmt = new Map<VideoExportFormat, VideoFormatVariant>();
  for (const v of variants) {
    // Prefer HQ variant in download/export catalog, fall back to draft if HQ absent
    const existing = byFmt.get(v.format);
    if (!existing || (existing.quality === 'draft' && v.quality !== 'draft')) {
      byFmt.set(v.format, v);
    }
  }

  return FORMAT_CATALOG.map((item) => ({
    ...item,
    variant: byFmt.get(item.format),
  }));
}

export function pickPreferredPlayableUrl(asset: GeneratedVideoAsset): {
  mediaUrl: string;
  mimeType: string;
  format: VideoExportFormat;
} {
  const variants = normalizeAssetVariants(asset);
  const mp4 =
    variants.find((v) => v.format === 'mp4' && v.quality !== 'draft') ??
    variants.find((v) => v.format === 'mp4');
  if (mp4) {
    return { mediaUrl: mp4.mediaUrl, mimeType: mp4.mimeType, format: 'mp4' };
  }
  const webm =
    variants.find((v) => v.format === 'webm' && v.quality !== 'draft') ??
    variants.find((v) => v.format === 'webm');
  if (webm) {
    return { mediaUrl: webm.mediaUrl, mimeType: webm.mimeType, format: 'webm' };
  }
  return {
    mediaUrl: asset.mediaUrl,
    mimeType: asset.mimeType || 'video/webm',
    format: asset.mimeType.includes('mp4') ? 'mp4' : 'webm',
  };
}

export interface PlayableVariantSelection {
  mediaUrl: string;
  mimeType: string;
  format: 'mp4' | 'webm';
  quality: 'hq' | 'draft';
  codecLabel: string;
  sizeBytes: number;
  bitrateKbps?: number;
  resolutionLabel?: string;
  isExactMatch: boolean;
  hasDraftVariant: boolean;
  hasHqVariant: boolean;
}

export function pickPlayableVariant(
  asset: GeneratedVideoAsset,
  preferredFormat: 'mp4' | 'webm' = 'mp4',
  preferredQuality: 'hq' | 'draft' = 'hq'
): PlayableVariantSelection {
  const variants = normalizeAssetVariants(asset).filter(
    (v): v is VideoFormatVariant & { format: 'mp4' | 'webm' } =>
      v.format === 'mp4' || v.format === 'webm'
  );

  const hasDraftVariant = variants.some((v) => v.quality === 'draft');
  const hasHqVariant = variants.some((v) => (v.quality ?? 'hq') === 'hq');

  const exact = variants.find(
    (v) => v.format === preferredFormat && (v.quality ?? 'hq') === preferredQuality
  );
  const sameQualityOtherFmt = variants.find(
    (v) => (v.quality ?? 'hq') === preferredQuality
  );
  const sameFormatOtherQuality = variants.find((v) => v.format === preferredFormat);
  const anyVariant = variants[0];

  const chosen = exact ?? sameQualityOtherFmt ?? sameFormatOtherQuality ?? anyVariant;
  if (chosen) {
    return {
      mediaUrl: chosen.mediaUrl,
      mimeType: chosen.mimeType,
      format: chosen.format,
      quality: chosen.quality ?? 'hq',
      codecLabel: chosen.codecLabel,
      sizeBytes: chosen.sizeBytes,
      bitrateKbps: chosen.bitrateKbps,
      resolutionLabel: chosen.resolutionLabel ?? asset.resolution,
      isExactMatch: Boolean(exact),
      hasDraftVariant,
      hasHqVariant,
    };
  }

  return {
    mediaUrl: asset.mediaUrl,
    mimeType: asset.mimeType || (preferredFormat === 'mp4' ? 'video/mp4' : 'video/webm'),
    format: asset.mimeType.includes('mp4') ? 'mp4' : 'webm',
    quality: 'hq',
    codecLabel: asset.mimeType.includes('mp4') ? 'H.264' : 'WebM',
    sizeBytes: asset.sizeBytes ?? 0,
    resolutionLabel: asset.resolution,
    isExactMatch: false,
    hasDraftVariant,
    hasHqVariant: true,
  };
}

export function formatBytesCompact(sizeBytes?: number): string {
  if (!sizeBytes || sizeBytes <= 0) return '—';
  if (sizeBytes < 1024) return `${sizeBytes} B`;
  const kb = sizeBytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function parseChatActionsAndReply(rawText: string): {
  reply: string;
  suggestedActions: StudioChatAction[];
} {
  const marker = '---ACTIONS_JSON---';
  const idx = rawText.indexOf(marker);
  if (idx === -1) {
    return { reply: rawText.trim(), suggestedActions: [] };
  }

  const reply = rawText.slice(0, idx).trim();
  const jsonPart = rawText.slice(idx + marker.length).trim();
  const cleaned = jsonPart
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as Array<{
      type?: StudioChatAction['type'];
      label?: string;
      value?: string;
      blockId?: number;
    }>;
    if (!Array.isArray(parsed)) {
      return { reply, suggestedActions: [] };
    }
    const allowedTypes = new Set<StudioChatAction['type']>([
      'apply_hook',
      'update_block_text',
      'set_youtube_title',
      'apply_veo_prompt',
      'render_mp4',
    ]);
    const suggestedActions: StudioChatAction[] = parsed
      .filter((a) => a && allowedTypes.has(a.type as StudioChatAction['type']) && typeof a.label === 'string')
      .slice(0, 4)
      .map((a) => ({
        id: createStableId('act'),
        type: a.type!,
        label: a.label!.trim().slice(0, 64),
        value: typeof a.value === 'string' ? a.value.trim() : '',
        blockId: typeof a.blockId === 'number' ? a.blockId : undefined,
      }));
    return { reply, suggestedActions };
  } catch {
    return { reply, suggestedActions: [] };
  }
}

export function applyChatActionToProject(
  project: StudioProject,
  action: StudioChatAction
): StudioProject {
  const now = new Date().toISOString();
  switch (action.type) {
    case 'apply_hook': {
      const nextBlocks = project.pipelineJson.selected_variant.blocks.map((b, i) =>
        i === 0 ? { ...b, text: action.value, subtitle_text: action.value } : b
      );
      const nextPipeline = {
        ...project.pipelineJson,
        selected_variant: {
          ...project.pipelineJson.selected_variant,
          hook_summary: action.value,
          blocks: nextBlocks,
        },
      };
      return {
        ...project,
        updatedAt: now,
        pipelineJson: nextPipeline,
        yppAudit: auditYppCompliance({
          pipelineJson: nextPipeline,
          style: project.style,
          topicPrompt: project.topicPrompt,
        }),
      };
    }
    case 'update_block_text': {
      const targetId = action.blockId ?? project.pipelineJson.selected_variant.blocks[0]?.block_id ?? 1;
      const nextPipeline = {
        ...project.pipelineJson,
        selected_variant: {
          ...project.pipelineJson.selected_variant,
          blocks: project.pipelineJson.selected_variant.blocks.map((b) =>
            b.block_id === targetId
              ? { ...b, text: action.value, subtitle_text: action.value }
              : b
          ),
        },
      };
      return {
        ...project,
        updatedAt: now,
        pipelineJson: nextPipeline,
        yppAudit: auditYppCompliance({
          pipelineJson: nextPipeline,
          style: project.style,
          topicPrompt: project.topicPrompt,
        }),
      };
    }
    case 'set_youtube_title': {
      const nextPipeline = {
        ...project.pipelineJson,
        youtube_metadata: {
          ...project.pipelineJson.youtube_metadata,
          title: action.value || project.pipelineJson.youtube_metadata.title,
        },
      };
      return {
        ...project,
        updatedAt: now,
        title: action.value || project.title,
        pipelineJson: nextPipeline,
        yppAudit: auditYppCompliance({
          pipelineJson: nextPipeline,
          style: project.style,
          topicPrompt: project.topicPrompt,
        }),
      };
    }
    case 'apply_veo_prompt': {
      const nextShots = project.shots.map((s, idx) =>
        idx === 0 ? { ...s, visualPrompt: action.value || s.visualPrompt } : s
      );
      return {
        ...project,
        updatedAt: now,
        shots: nextShots,
      };
    }
    case 'render_mp4':
      return project;
  }
}

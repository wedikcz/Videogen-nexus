import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  GeneratedVideoAsset,
  VideoExportFormat,
  VideoFormatVariant,
  VideoQualityTier,
} from '../types/studio';
import { normalizeAssetVariants } from '../utils/videoFormatHelpers';
import { MEDIA_DIR, ensureMediaDir } from './veoOmniService';

const execFileAsync = promisify(execFile);

async function hasAudioTrack(filePath: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v',
        'error',
        '-select_streams',
        'a',
        '-show_entries',
        'stream=index',
        '-of',
        'csv=p=0',
        filePath,
      ],
      { timeout: 10000 }
    );
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function transcodeMediaFormat(params: {
  sourceFilename: string;
  assetId: string;
  targetFormat: VideoExportFormat;
  quality?: VideoQualityTier;
}): Promise<VideoFormatVariant> {
  ensureMediaDir();
  const quality: VideoQualityTier = params.quality === 'draft' ? 'draft' : 'hq';
  const safeSource = path.basename(params.sourceFilename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const sourcePath = path.join(MEDIA_DIR, safeSource);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Zdrojový mediální soubor „${safeSource}“ nebyl nalezen.`);
  }

  const safeId = path.basename(params.assetId).replace(/[^a-zA-Z0-9._-]/g, '_');
  const suffix = quality === 'draft' ? '_draft' : '';
  const outFilename = `${safeId}${suffix}.${params.targetFormat}`;
  const outPath = path.join(MEDIA_DIR, outFilename);
  const withAudio = await hasAudioTrack(sourcePath);

  let args: string[];
  let mimeType: string;
  let codecLabel: string;
  let bitrateKbps: number | undefined;
  let resolutionLabel: string | undefined;

  switch (params.targetFormat) {
    case 'mp4':
      if (quality === 'draft') {
        args = [
          '-y',
          '-i',
          sourcePath,
          '-vf',
          "scale='min(480,iw)':-2",
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '34',
          '-maxrate',
          '320k',
          '-bufsize',
          '640k',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          ...(withAudio ? ['-c:a', 'aac', '-b:a', '64k'] : ['-an']),
          outPath,
        ];
        codecLabel = withAudio ? 'H.264 Draft 320k + AAC' : 'H.264 Draft 320k';
        bitrateKbps = 320;
        resolutionLabel = '360p/480p Draft';
      } else {
        args = [
          '-y',
          '-i',
          sourcePath,
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '20',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          ...(withAudio ? ['-c:a', 'aac', '-b:a', '192k'] : ['-an']),
          outPath,
        ];
        codecLabel = withAudio ? 'H.264 + AAC' : 'H.264';
        bitrateKbps = 2400;
      }
      mimeType = 'video/mp4';
      break;

    case 'mov':
      args = [
        '-y',
        '-i',
        sourcePath,
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '16',
        '-pix_fmt',
        'yuv420p',
        ...(withAudio ? ['-c:a', 'aac', '-b:a', '256k'] : ['-an']),
        '-f',
        'mov',
        outPath,
      ];
      mimeType = 'video/quicktime';
      codecLabel = withAudio ? 'MOV H.264 HQ + AAC' : 'MOV H.264 HQ';
      bitrateKbps = 4500;
      break;

    case 'webm':
      if (quality === 'draft') {
        args = [
          '-y',
          '-i',
          sourcePath,
          '-vf',
          "scale='min(480,iw)':-2",
          '-c:v',
          'libvpx-vp9',
          '-crf',
          '38',
          '-b:v',
          '260k',
          '-deadline',
          'realtime',
          '-cpu-used',
          '8',
          ...(withAudio ? ['-c:a', 'libopus', '-b:a', '48k'] : ['-an']),
          outPath,
        ];
        codecLabel = withAudio ? 'VP9 Draft 260k + Opus' : 'VP9 Draft 260k';
        bitrateKbps = 260;
        resolutionLabel = '360p/480p Draft';
      } else {
        args = [
          '-y',
          '-i',
          sourcePath,
          '-c:v',
          'libvpx-vp9',
          '-crf',
          '28',
          '-b:v',
          '0',
          '-deadline',
          'realtime',
          ...(withAudio ? ['-c:a', 'libopus', '-b:a', '128k'] : ['-an']),
          outPath,
        ];
        codecLabel = withAudio ? 'VP9 + Opus' : 'VP9';
        bitrateKbps = 1800;
      }
      mimeType = 'video/webm';
      break;

    case 'gif':
      args = [
        '-y',
        '-i',
        sourcePath,
        '-vf',
        'fps=15,scale=360:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
        '-loop',
        '0',
        outPath,
      ];
      mimeType = 'image/gif';
      codecLabel = 'Animated GIF 15fps';
      break;
  }

  await execFileAsync('ffmpeg', args, { timeout: 60000 });
  const stat = fs.statSync(outPath);
  if (stat.size < 128) {
    throw new Error(`FFmpeg vytvořil prázdný výstup pro formát ${params.targetFormat.toUpperCase()}.`);
  }

  return {
    format: params.targetFormat,
    mediaUrl: `/api/media/${outFilename}`,
    mimeType,
    sizeBytes: stat.size,
    codecLabel,
    createdAt: new Date().toISOString(),
    quality,
    bitrateKbps,
    resolutionLabel,
  };
}

export async function transcodeAssetAndUpdate(params: {
  asset: GeneratedVideoAsset;
  targetFormat: VideoExportFormat;
  quality?: VideoQualityTier;
}): Promise<GeneratedVideoAsset> {
  const quality: VideoQualityTier = params.quality === 'draft' ? 'draft' : 'hq';
  const existingVariants = normalizeAssetVariants(params.asset);
  const webmOrSource =
    existingVariants.find((v) => v.format === 'webm' && v.quality !== 'draft') ??
    existingVariants.find((v) => v.format === 'mp4' && v.quality !== 'draft') ??
    existingVariants[0];

  const sourceUrl = webmOrSource?.mediaUrl || params.asset.mediaUrl;
  const sourceFilename = path.basename(sourceUrl.replace('/api/media/', ''));

  const newVariant = await transcodeMediaFormat({
    sourceFilename,
    assetId: params.asset.id,
    targetFormat: params.targetFormat,
    quality,
  });

  const mergedMap = new Map<string, VideoFormatVariant>();
  for (const v of existingVariants) {
    mergedMap.set(`${v.format}:${v.quality ?? 'hq'}`, v);
  }
  mergedMap.set(`${newVariant.format}:${newVariant.quality ?? 'hq'}`, newVariant);

  const nextAsset: GeneratedVideoAsset = {
    ...params.asset,
    variants: Array.from(mergedMap.values()),
  };

  // Promote HQ MP4 as primary mediaUrl so players use universal H.264 MP4 by default
  if (params.targetFormat === 'mp4' && quality === 'hq') {
    nextAsset.mediaUrl = newVariant.mediaUrl;
    nextAsset.mimeType = newVariant.mimeType;
    nextAsset.sizeBytes = newVariant.sizeBytes;
  }

  return nextAsset;
}

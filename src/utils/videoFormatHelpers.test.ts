import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PROJECTS } from '../data/seedProjects';
import {
  applyChatActionToProject,
  getAvailableAssetFormats,
  parseChatActionsAndReply,
  pickPlayableVariant,
  pickPreferredPlayableUrl,
} from './videoFormatHelpers';
import type { GeneratedVideoAsset } from '../types/studio';

test('pickPreferredPlayableUrl prefers MP4 variant over WebM when available', () => {
  const asset: GeneratedVideoAsset = {
    id: 'vid_1',
    projectId: 'proj_makak_01',
    mode: 'text_to_video',
    engine: 'client_webm_compositor',
    modelUsed: 'Client Compositor',
    prompt: 'Test scene',
    compiledPrompt: 'Test scene',
    aspectRatio: '9:16',
    durationSec: 3,
    resolution: '540x960',
    fps: 24,
    seed: 1,
    cameraMotion: 'dolly_in',
    physicsPreset: 'real_newtonian',
    mediaUrl: '/api/media/vid_1.webm',
    mimeType: 'video/webm',
    variants: [
      {
        format: 'webm',
        mediaUrl: '/api/media/vid_1.webm',
        mimeType: 'video/webm',
        sizeBytes: 65000,
        codecLabel: 'WebM VP8',
        createdAt: '2026-11-23T19:00:00Z',
      },
      {
        format: 'mp4',
        mediaUrl: '/api/media/vid_1.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 112000,
        codecLabel: 'H.264 + AAC',
        createdAt: '2026-11-23T19:00:01Z',
      },
    ],
    hasNativeAudio: true,
    createdAt: '2026-11-23T19:00:00Z',
    sizeBytes: 65000,
  };

  const preferred = pickPreferredPlayableUrl(asset);
  assert.equal(preferred.format, 'mp4');
  assert.equal(preferred.mediaUrl, '/api/media/vid_1.mp4');

  const catalog = getAvailableAssetFormats(asset);
  assert.equal(catalog.length, 4);
  assert.equal(catalog.find((c) => c.format === 'mp4')?.variant?.sizeBytes, 112000);
  assert.equal(catalog.find((c) => c.format === 'mov')?.variant, undefined);
});

test('parseChatActionsAndReply separates clean markdown reply from suggested actions JSON', () => {
  const raw = `Tady je ostřejší český hook pro Makaka.\n\n---ACTIONS_JSON---\n[{"type":"apply_hook","label":"Použít nový hook","value":"Středník v JSONu právě vyhodil milionářský startup do vzduchu."}]`;
  const parsed = parseChatActionsAndReply(raw);
  assert.equal(parsed.reply, 'Tady je ostřejší český hook pro Makaka.');
  assert.equal(parsed.suggestedActions.length, 1);
  assert.equal(parsed.suggestedActions[0].type, 'apply_hook');
});

test('applyChatActionToProject updates hook and shot prompt cleanly', () => {
  const base = SEED_PROJECTS[0];
  const updatedHook = applyChatActionToProject(base, {
    id: 'act_1',
    type: 'apply_hook',
    label: 'Hook',
    value: 'Nový ostrý hook v češtině',
  });
  assert.equal(updatedHook.pipelineJson.selected_variant.blocks[0].text, 'Nový ostrý hook v češtině');
  assert.equal(updatedHook.pipelineJson.selected_variant.hook_summary, 'Nový ostrý hook v češtině');

  const updatedVeo = applyChatActionToProject(updatedHook, {
    id: 'act_2',
    type: 'apply_veo_prompt',
    label: 'Veo prompt',
    value: 'Macro 35mm paper diorama close-up',
  });
  assert.equal(updatedVeo.shots[0].visualPrompt, 'Macro 35mm paper diorama close-up');
});

test('pickPlayableVariant switches between HQ master and low-bitrate Draft preview for MP4 and WebM', () => {
  const asset: GeneratedVideoAsset = {
    id: 'vid_quality_1',
    projectId: 'proj_makak_01',
    mode: 'text_to_video',
    engine: 'client_webm_compositor',
    modelUsed: 'FFmpeg MP4',
    prompt: 'Quality switch test',
    compiledPrompt: 'Quality switch test',
    aspectRatio: '9:16',
    durationSec: 4,
    resolution: '720x1280',
    fps: 24,
    seed: 7,
    cameraMotion: 'dolly_in',
    physicsPreset: 'real_newtonian',
    mediaUrl: '/api/media/vid_quality_1.mp4',
    mimeType: 'video/mp4',
    variants: [
      {
        format: 'mp4',
        quality: 'hq',
        mediaUrl: '/api/media/vid_quality_1.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 980000,
        bitrateKbps: 2400,
        codecLabel: 'H.264 + AAC',
        createdAt: '2026-11-24T00:00:00Z',
      },
      {
        format: 'mp4',
        quality: 'draft',
        mediaUrl: '/api/media/vid_quality_1_draft.mp4',
        mimeType: 'video/mp4',
        sizeBytes: 185000,
        bitrateKbps: 320,
        resolutionLabel: '360p/480p Draft',
        codecLabel: 'H.264 Draft 320k',
        createdAt: '2026-11-24T00:00:01Z',
      },
      {
        format: 'webm',
        quality: 'hq',
        mediaUrl: '/api/media/vid_quality_1.webm',
        mimeType: 'video/webm',
        sizeBytes: 740000,
        bitrateKbps: 1800,
        codecLabel: 'VP9 + Opus',
        createdAt: '2026-11-24T00:00:02Z',
      },
    ],
    hasNativeAudio: true,
    createdAt: '2026-11-24T00:00:00Z',
    sizeBytes: 980000,
  };

  const hqMp4 = pickPlayableVariant(asset, 'mp4', 'hq');
  assert.equal(hqMp4.mediaUrl, '/api/media/vid_quality_1.mp4');
  assert.equal(hqMp4.quality, 'hq');
  assert.equal(hqMp4.isExactMatch, true);
  assert.equal(hqMp4.hasDraftVariant, true);

  const draftMp4 = pickPlayableVariant(asset, 'mp4', 'draft');
  assert.equal(draftMp4.mediaUrl, '/api/media/vid_quality_1_draft.mp4');
  assert.equal(draftMp4.quality, 'draft');
  assert.equal(draftMp4.bitrateKbps, 320);
  assert.equal(draftMp4.isExactMatch, true);

  const hqWebm = pickPlayableVariant(asset, 'webm', 'hq');
  assert.equal(hqWebm.mediaUrl, '/api/media/vid_quality_1.webm');
  assert.equal(hqWebm.format, 'webm');
  assert.equal(hqWebm.isExactMatch, true);

  // Fallback when draft webm isn't present yet: falls back to draft MP4
  const draftWebmFallback = pickPlayableVariant(asset, 'webm', 'draft');
  assert.equal(draftWebmFallback.quality, 'draft');
  assert.equal(draftWebmFallback.isExactMatch, false);
});


import test from 'node:test';
import assert from 'node:assert/strict';
import { SEED_PROJECTS } from '../data/seedProjects';
import {
  autoHealProject,
  classifySmartInput,
  compileVisualPrompts,
  generateSrtSubtitles,
  generateVttSubtitles,
  generateWedikczRenderScript,
  isPublicHttpUrl,
  recommendRoutingForInput,
  runCriticAudit,
} from './hardcoreEngines';

test('classifies smart-all-to-video inputs and recommends appropriate template/format/style', () => {
  assert.equal(classifySmartInput('https://github.com/wedikcz/video'), 'github_repo');
  assert.equal(classifySmartInput('https://youtu.be/dQw4w9WgXcQ'), 'youtube_url');
  assert.equal(classifySmartInput('https://example.com/article'), 'web_url');
  assert.equal(
    classifySmartInput('1\n00:00:00,000 --> 00:00:02,000\nPrvní replika'),
    'srt_or_transcript'
  );
  assert.equal(classifySmartInput('export function test() { return 1; }', 'index.ts'), 'code_or_data');
  assert.equal(classifySmartInput('Jak se nebát jezevce v českém lese'), 'raw_idea');

  const repoRoute = recommendRoutingForInput('github_repo', 'https://github.com/wedikcz/video');
  assert.equal(repoRoute.recommendedTemplate, 'expertni_panel');
  assert.equal(repoRoute.recommendedFocusMode, 'reverzni_inzenyrstvi');

  const animalRoute = recommendRoutingForInput('raw_idea', 'Proč se nebát jezevce za chalupou');
  assert.equal(animalRoute.recommendedTemplate, 'vidlacky_pruvodce');
  assert.equal(animalRoute.recommendedStyle, 'retro_tisk');
});

test('blocks private/localhost SSRF URLs and allows public HTTPS URLs', () => {
  assert.equal(isPublicHttpUrl('https://github.com/wedikcz/video'), true);
  assert.equal(isPublicHttpUrl('http://localhost:3000/api/vault'), false);
  assert.equal(isPublicHttpUrl('http://127.0.0.1:8080'), false);
  assert.equal(isPublicHttpUrl('http://169.254.169.254/latest/meta-data'), false);
  assert.equal(isPublicHttpUrl('http://192.168.1.10'), false);
  assert.equal(isPublicHttpUrl('file:///etc/passwd'), false);
});

test('detects Critic issues and deterministically auto-heals broken project timeline and subtitles', () => {
  const broken = structuredClone(SEED_PROJECTS[0]);
  broken.pipelineJson.selected_variant.blocks[0].start_sec = 1.2;
  broken.pipelineJson.selected_variant.blocks[0].end_sec = 5.8;
  broken.pipelineJson.selected_variant.blocks[0].text =
    'Čau lidi, tohle je strašně dlouhý úvodní pozdrav před začátkem';
  broken.pipelineJson.selected_variant.blocks[0].subtitle_text =
    'Tento titulek je mnohem delší než čtyřicet osm znaků a zlomí se na tři řádky v bezpečné zóně';
  broken.pipelineJson.selected_variant.blocks[1].start_sec = 2.0; // overlap!
  broken.pipelineJson.selected_variant.loop_bridge = 'krátké';
  broken.shots = broken.shots.slice(0, 1);

  const auditBefore = runCriticAudit(broken);
  assert.equal(auditBefore.passed, false);
  assert.ok(auditBefore.issues.length >= 5);

  const healed = autoHealProject(broken);
  const auditAfter = runCriticAudit(healed);
  assert.equal(auditAfter.passed, true);
  assert.ok(auditAfter.score >= 95);
  assert.equal(healed.pipelineJson.selected_variant.blocks[0].start_sec, 0);
  assert.ok(healed.pipelineJson.selected_variant.blocks[0].end_sec <= 3.0);
  assert.ok(!healed.pipelineJson.selected_variant.blocks[0].text.startsWith('Čau lidi'));
  assert.ok(healed.pipelineJson.selected_variant.blocks[0].subtitle_text.length <= 48);
  assert.equal(healed.shots.length, healed.pipelineJson.selected_variant.blocks.length);
});

test('compiles LTX 2.5 / Wan 2.2 structured visual prompts and generates SRT, VTT, and bash render script', () => {
  const proj = SEED_PROJECTS[0];
  const compiled = compileVisualPrompts(proj, { engine: 'ltx_2_5', seed: 100 });
  assert.equal(compiled.length, proj.shots.length);
  assert.equal(compiled[0].engine, 'ltx_2_5');
  assert.equal(compiled[0].resolution, '768x1344');
  assert.equal(compiled[0].seed, 100);
  assert.ok(compiled[0].positivePrompt.includes(proj.characterBible.name));

  const srt = generateSrtSubtitles(proj.pipelineJson.selected_variant.blocks);
  assert.match(srt, /^1\n00:00:00,000 --> 00:00:02,200/m);

  const vtt = generateVttSubtitles(proj.pipelineJson.selected_variant.blocks);
  assert.match(vtt, /^WEBVTT\n\n00:00:00\.000 --> 00:00:02\.200/m);

  const script = generateWedikczRenderScript(proj);
  assert.ok(script.includes('render_ypp_safe.py'));
  assert.ok(script.includes('1080:1920'));
  assert.ok(script.includes('loudnorm'));
});

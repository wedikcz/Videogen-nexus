import type { StudioProject, VeoWanVideoSpec } from '../types/studio';
import { CAMERA_RIG_MOTIONS, LIGHTING_PRESETS, PHYSICS_PRESETS } from './videoDirectorEngine';

export interface ClientCompositorResult {
  blob: Blob;
  base64: string;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
}

function loadOptionalImage(src?: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function pickSupportedWebmMime(): string {
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return 'video/webm';
}

function getLightingPalette(lighting: VeoWanVideoSpec['lighting']): {
  bgTop: string;
  bgBottom: string;
  glow: string;
  accent: string;
} {
  switch (lighting) {
    case 'golden_hour':
      return { bgTop: '#24140d', bgBottom: '#572812', glow: 'rgba(251, 146, 60, 0.36)', accent: '#fb923c' };
    case 'neon_cyberpunk':
      return { bgTop: '#0b0e1f', bgBottom: '#1c1033', glow: 'rgba(34, 211, 238, 0.34)', accent: '#22d3ee' };
    case 'moonlight_noir':
      return { bgTop: '#060911', bgBottom: '#121c2e', glow: 'rgba(96, 165, 250, 0.28)', accent: '#60a5fa' };
    case 'overcast_diffused':
      return { bgTop: '#1d2430', bgBottom: '#334155', glow: 'rgba(203, 213, 225, 0.24)', accent: '#cbd5e1' };
    case 'volumetric_godrays':
      return { bgTop: '#141118', bgBottom: '#2d2318', glow: 'rgba(250, 204, 21, 0.3)', accent: '#facc15' };
    default:
      return { bgTop: '#0d1321', bgBottom: '#1a253b', glow: 'rgba(59, 130, 246, 0.32)', accent: '#3b82f6' };
  }
}

export async function renderClientMotionWebm(params: {
  spec: VeoWanVideoSpec;
  project?: StudioProject;
  onProgress?: (pct: number) => void;
}): Promise<ClientCompositorResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Prohlížeč nepodporuje MediaRecorder pro lokální WebM render.');
  }

  const { spec, project, onProgress } = params;
  const width = spec.aspectRatio === '16:9' ? 960 : 540;
  const height = spec.aspectRatio === '16:9' ? 540 : 960;
  const durationSec = Math.min(15, Math.max(3, Math.round(spec.durationSec || 5)));
  const fps = Math.min(30, Math.max(24, spec.fps || 24));
  const totalFrames = durationSec * fps;

  const [startImg, endImg, ...refImgs] = await Promise.all([
    loadOptionalImage(spec.startKeyframeDataUrl),
    loadOptionalImage(spec.endKeyframeDataUrl),
    ...(spec.referenceImageDataUrls ?? []).slice(0, 3).map((u) => loadOptionalImage(u)),
  ]);
  const validRefs = refImgs.filter((im): im is HTMLImageElement => Boolean(im));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Nelze inicializovat 2D canvas kontext.');
  }

  const canvasStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream(canvasStream.getVideoTracks());

  // Paint initial frame immediately so headless Chromium video track has live frames before start()
  const palette = getLightingPalette(spec.lighting);
  const initGrad = ctx.createLinearGradient(0, 0, 0, height);
  initGrad.addColorStop(0, palette.bgTop);
  initGrad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = initGrad;
  ctx.fillRect(0, 0, width, height);

  // Optional WebAudio synthesized foley + ambience bed (only attach if AudioContext is running)
  let audioCtx: AudioContext | null = null;
  let attachAudio = false;
  if (spec.enableNativeAudio && typeof AudioContext !== 'undefined') {
    try {
      audioCtx = new AudioContext();
      if (audioCtx.state === 'suspended') {
        await Promise.race([
          audioCtx.resume(),
          new Promise((r) => setTimeout(r, 250)),
        ]);
      }
      if (audioCtx.state === 'running') {
        const dest = audioCtx.createMediaStreamDestination();
        const masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.18;
        masterGain.connect(dest);

        // Warm sub-bass pulse
        const osc = audioCtx.createOscillator();
        osc.type = spec.lighting === 'neon_cyberpunk' ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(110, audioCtx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(146.83, audioCtx.currentTime + durationSec * 0.6);
        osc.frequency.exponentialRampToValueAtTime(98, audioCtx.currentTime + durationSec);

        const filter = audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 420;
        osc.connect(filter);
        filter.connect(masterGain);
        osc.start();
        osc.stop(audioCtx.currentTime + durationSec + 0.1);

        for (const track of dest.stream.getAudioTracks()) {
          combinedStream.addTrack(track);
          attachAudio = true;
        }
      }
    } catch {
      // AudioContext blocked or unavailable; continue cleanly with video track
    }
  }

  let mimeType = attachAudio ? pickSupportedWebmMime() : 'video/webm;codecs=vp8';
  if (typeof MediaRecorder !== 'undefined' && !MediaRecorder.isTypeSupported(mimeType)) {
    mimeType = 'video/webm';
  }
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combinedStream, {
    mimeType,
    videoBitsPerSecond: 2_600_000,
  });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  // Deterministic pseudo-random particles seeded by spec.seed
  const particles = Array.from({ length: 34 }, (_, idx) => {
    const s = Math.abs(Math.sin(spec.seed + idx * 19.37) * 10000);
    return {
      x: (s % 1) * width,
      y: ((s * 7.13) % 1) * height,
      r: 2 + ((s * 3.1) % 6),
      vx: (((s * 5.7) % 1) - 0.5) * (spec.motionIntensity * 18),
      vy: (((s * 9.3) % 1) - 0.5) * (spec.motionIntensity * 22),
    };
  });

  const subtitleLine =
    spec.dialogueText.trim() ||
    project?.pipelineJson.selected_variant.blocks[0]?.subtitle_text ||
    spec.prompt.slice(0, 48);

  const recordingPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      reject(new Error('Chyba MediaRecorderu při zápisu WebM streamu.'));
    };
  });

  recorder.start(150);

  const frameDelayMs = Math.max(16, Math.round(1000 / fps));
  for (let frame = 0; frame < totalFrames; frame++) {
    const progress = totalFrames > 1 ? frame / (totalFrames - 1) : 1;
    const tSec = progress * durationSec;

    // Camera motion transforms
    let scale = 1.0 + progress * 0.08;
    let tx = 0;
    let ty = 0;
    let rot = 0;

    switch (spec.cameraMotion) {
      case 'dolly_in':
        scale = 1.0 + progress * (0.08 + spec.motionIntensity * 0.015);
        break;
      case 'dolly_out':
        scale = 1.24 - progress * 0.22;
        break;
      case 'orbit_360':
        tx = Math.sin(progress * Math.PI * 2) * (width * 0.045);
        ty = Math.cos(progress * Math.PI * 2) * (height * 0.02);
        rot = Math.sin(progress * Math.PI * 2) * 0.02;
        scale = 1.08;
        break;
      case 'crane_up':
        ty = (0.5 - progress) * (height * 0.09);
        scale = 1.1;
        break;
      case 'fpv_drone':
        tx = Math.sin(progress * Math.PI * 3) * (width * 0.05);
        ty = Math.cos(progress * Math.PI * 2) * (height * 0.04);
        rot = Math.sin(progress * Math.PI * 2.5) * 0.035;
        scale = 1.12 + progress * 0.08;
        break;
      case 'whip_pan':
        tx = Math.sin(progress * Math.PI) * (width * 0.14);
        scale = 1.14;
        break;
      case 'handheld_16mm':
        tx = Math.sin(tSec * 7.5) * 6;
        ty = Math.cos(tSec * 6.2) * 5;
        rot = Math.sin(tSec * 4.4) * 0.008;
        scale = 1.05;
        break;
      case 'bullet_time':
        rot = (progress - 0.5) * 0.09;
        scale = 1.12;
        break;
      case 'tripod_lock':
        scale = 1.0;
        break;
      case 'rack_focus':
        scale = 1.03 + Math.sin(progress * Math.PI) * 0.06;
        break;
    }

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, palette.bgTop);
    bgGrad.addColorStop(1, palette.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.translate(width / 2 + tx, height / 2 + ty);
    ctx.rotate(rot);
    ctx.scale(scale, scale);

    // Render keyframes / ingredients / procedural studio scene
    const drawCover = (img: HTMLImageElement, alpha: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      const ratio = Math.max(width / img.width, height / img.height);
      const dw = img.width * ratio;
      const dh = img.height * ratio;
      ctx.drawImage(img, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    };

    if (spec.mode === 'first_last_frame' && startImg && endImg) {
      drawCover(startImg, 1 - progress);
      drawCover(endImg, progress);
    } else if (startImg) {
      drawCover(startImg, 1);
    } else if (validRefs.length > 0) {
      const refIdx = Math.min(validRefs.length - 1, Math.floor(progress * validRefs.length));
      drawCover(validRefs[refIdx], 0.92);
    } else {
      // Rich procedural studio artwork layer
      const radial = ctx.createRadialGradient(
        Math.sin(progress * Math.PI) * 70,
        -height * 0.1,
        24,
        0,
        0,
        Math.max(width, height) * 0.65
      );
      radial.addColorStop(0, palette.glow);
      radial.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = radial;
      ctx.fillRect(-width / 2, -height / 2, width, height);

      // Architectural grid planes reacting to camera parallax
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      const step = 48;
      for (let gx = -width; gx <= width; gx += step) {
        ctx.beginPath();
        ctx.moveTo(gx, -height / 2);
        ctx.lineTo(gx, height / 2);
        ctx.stroke();
      }
      for (let gy = -height; gy <= height; gy += step) {
        ctx.beginPath();
        ctx.moveTo(-width / 2, gy);
        ctx.lineTo(width / 2, gy);
        ctx.stroke();
      }

      // Central kinetic silhouette / focal subject
      const pulseR = 68 + Math.sin(tSec * 2.6) * 8;
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -height * 0.04, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.beginPath();
      ctx.arc(0, -height * 0.04, pulseR - 10, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        (project?.characterBible.name ?? 'EDC STUDIO').slice(0, 22),
        0,
        -height * 0.04 + 7
      );
    }

    // Physics particles simulation
    for (const p of particles) {
      const gravityBias =
        spec.physicsPreset === 'zero_gravity'
          ? -12
          : spec.physicsPreset === 'real_newtonian'
            ? 24
            : 8;
      const px = ((p.x + p.vx * tSec + width * 10) % width) - width / 2;
      const py = ((p.y + (p.vy + gravityBias) * tSec + height * 10) % height) - height / 2;
      ctx.fillStyle =
        spec.physicsPreset === 'stylized_stopmotion'
          ? 'rgba(251, 191, 36, 0.55)'
          : 'rgba(255, 255, 255, 0.42)';
      ctx.beginPath();
      if (spec.physicsPreset === 'stylized_stopmotion') {
        ctx.rect(px, py, p.r * 1.6, p.r * 1.1);
      } else {
        ctx.arc(px, py, p.r * 0.7, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.restore();

    // Subtle film vignette + YPP-safe HUD & Subtitle Band
    const vig = ctx.createRadialGradient(
      width / 2,
      height / 2,
      Math.min(width, height) * 0.25,
      width / 2,
      height / 2,
      Math.max(width, height) * 0.75
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    // Top-left minimal camera slate
    ctx.fillStyle = 'rgba(11, 14, 20, 0.68)';
    ctx.fillRect(16, 16, width - 32, 34);
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 12px monospace';
    ctx.textAlign = 'left';
    const camLabel = (CAMERA_RIG_MOTIONS[spec.cameraMotion] ?? CAMERA_RIG_MOTIONS.dolly_in).label;
    const physLabel = (PHYSICS_PRESETS[spec.physicsPreset] ?? PHYSICS_PRESETS.real_newtonian).label;
    const lightLabel = (LIGHTING_PRESETS[spec.lighting] ?? LIGHTING_PRESETS.studio_three_point).label;

    ctx.fillText(
      `${camLabel.toUpperCase()} · ${spec.lensFocalMm}MM · ${physLabel.toUpperCase()} · SEED ${spec.seed}`,
      26,
      37
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = palette.accent;
    ctx.fillText(`${tSec.toFixed(1)}s / ${durationSec}s`, width - 26, 37);

    // YPP-safe centered subtitle block
    if (subtitleLine) {
      const boxY = height - 118;
      ctx.fillStyle = 'rgba(11, 14, 20, 0.82)';
      ctx.fillRect(24, boxY, width - 48, 66);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${spec.aspectRatio === '16:9' ? 20 : 18}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(subtitleLine.slice(0, 44), width / 2, boxY + 29);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 12px monospace';
      ctx.fillText(lightLabel, width / 2, boxY + 52);
    }

    onProgress?.(Math.min(99, Math.round(((frame + 1) / totalFrames) * 100)));
    await new Promise((r) => setTimeout(r, frameDelayMs));
  }

  try {
    if (recorder.state === 'recording') {
      recorder.requestData();
    }
  } catch {
    // Ignore requestData errors on browsers that flush on stop
  }
  await new Promise((r) => setTimeout(r, 80));
  if (recorder.state !== 'inactive') {
    recorder.stop();
  }
  const blob = await recordingPromise;
  if (audioCtx) {
    try {
      await audioCtx.close();
    } catch {
      // Ignore cleanup error
    }
  }
  if (!blob || blob.size < 512) {
    throw new Error('Prohlížeč nevygeneroval platný WebM stream (prázdný buffer). Zkuste render spustit znovu.');
  }
  onProgress?.(100);

  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Nepodařilo se převést WebM blob na Base64.'));
    reader.readAsDataURL(blob);
  });

  return {
    blob,
    base64,
    mimeType,
    width,
    height,
    durationSec,
  };
}

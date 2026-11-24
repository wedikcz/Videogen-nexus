import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  MessageSquareText,
  Smartphone,
  Monitor,
} from 'lucide-react';
import type { MadLipzBlock, StudioProject } from '../types/studio';
import { AvatarPortrait, StyleArtwork } from './StyleArtwork';

interface StoryboardPreviewPlayerProps {
  project: StudioProject;
}

function playCueTone(cue?: string) {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const lower = (cue ?? '').toLowerCase();

    if (lower.includes('whoosh')) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(180, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(520, ctx.currentTime + 0.14);
    } else if (lower.includes('record') || lower.includes('scratch')) {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.12);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(540, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(760, ctx.currentTime + 0.08);
    }

    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 220);
  } catch {
    // Web Audio blocked or unavailable in headless browser
  }
}

function speakCzechBlock(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = window.speechSynthesis.getVoices();
    const csVoice = voices.find((v) => v.lang.toLowerCase().startsWith('cs'));
    if (csVoice) {
      utterance.voice = csVoice;
    }
    utterance.lang = 'cs-CZ';
    utterance.rate = 1.06;
    window.speechSynthesis.speak(utterance);
  } catch {
    // Speech synthesis unavailable
  }
}

export function StoryboardPreviewPlayer({ project }: StoryboardPreviewPlayerProps) {
  const blocks = project.pipelineJson.selected_variant.blocks;
  const totalDuration = useMemo(() => {
    const lastEnd = blocks.length > 0 ? blocks[blocks.length - 1].end_sec : 18;
    return Math.max(4, lastEnd, project.pipelineJson.target_duration_sec || 0);
  }, [blocks, project.pipelineJson.target_duration_sec]);

  const [aspectMode, setAspectMode] = useState<'vertical' | 'landscape'>(
    project.format === 'kratky' ? 'vertical' : 'landscape'
  );
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const lastTriggeredBlockId = useRef<number | null>(null);

  const activeBlockIndex = useMemo(() => {
    if (blocks.length === 0) return -1;
    const idx = blocks.findIndex(
      (b) => currentSec >= b.start_sec && currentSec < b.end_sec
    );
    return idx >= 0 ? idx : blocks.length - 1;
  }, [blocks, currentSec]);

  const activeBlock: MadLipzBlock | undefined =
    activeBlockIndex >= 0 ? blocks[activeBlockIndex] : undefined;
  const activeShot =
    activeBlockIndex >= 0
      ? project.shots[activeBlockIndex] ?? project.shots[0]
      : project.shots[0];

  useEffect(() => {
    setIsPlaying(false);
    setCurrentSec(0);
    lastTriggeredBlockId.current = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }, [project.id]);

  useEffect(() => {
    if (!isPlaying) return;
    const stepMs = 80;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = Number((prev + stepMs / 1000).toFixed(2));
        if (next >= totalDuration) {
          lastTriggeredBlockId.current = null;
          return 0;
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, totalDuration]);

  useEffect(() => {
    if (!isPlaying || !activeBlock) return;
    if (lastTriggeredBlockId.current === activeBlock.block_id) return;
    lastTriggeredBlockId.current = activeBlock.block_id;
    if (sfxEnabled) {
      playCueTone(activeBlock.sfx_cue);
    }
    if (ttsEnabled) {
      speakCzechBlock(activeBlock.text);
    }
  }, [isPlaying, activeBlock, sfxEnabled, ttsEnabled]);

  function handleTogglePlay() {
    if (isPlaying) {
      setIsPlaying(false);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    } else {
      lastTriggeredBlockId.current = null;
      setIsPlaying(true);
    }
  }

  function handleRestart() {
    lastTriggeredBlockId.current = null;
    setCurrentSec(0);
    setIsPlaying(true);
  }

  function handleJumpToBlock(block: MadLipzBlock) {
    lastTriggeredBlockId.current = null;
    setCurrentSec(block.start_sec);
  }

  const progressPercent = Math.min(100, Math.round((currentSec / totalDuration) * 100));

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Video Canvas Stage Simulator */}
      <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Interaktivní náhled & dabing
          </h2>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B0E14] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setAspectMode('vertical')}
              aria-pressed={aspectMode === 'vertical'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                aspectMode === 'vertical'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>9:16</span>
            </button>
            <button
              type="button"
              onClick={() => setAspectMode('landscape')}
              aria-pressed={aspectMode === 'landscape'}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                aspectMode === 'landscape'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
              <span>16:9</span>
            </button>
          </div>
        </div>

        {/* Video Frame */}
        <div className="flex justify-center rounded-xl border border-slate-200 dark:border-white/[0.06] bg-slate-100 dark:bg-[#0B0E14] p-3">
          <div
            data-testid="storyboard-preview-stage"
            className={`relative overflow-hidden rounded-2xl border border-white/15 bg-slate-950 text-white shadow-sm ${
              aspectMode === 'vertical'
                ? 'w-full max-w-[232px] aspect-[9/16]'
                : 'w-full aspect-video'
            }`}
          >
            {/* Visual style backdrop with subtle motion */}
            <div
              className={`absolute inset-0 transition-transform duration-700 ${
                isPlaying ? 'scale-105' : 'scale-100'
              } opacity-80`}
            >
              <StyleArtwork styleId={project.style} preserveAspectRatio="xMidYMid slice" />
            </div>

            {/* Contrast scrim */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/25 to-black/85"
            />

            {/* Top camera/cue bar */}
            <div className="relative z-10 flex items-center justify-between gap-2 px-3.5 pt-3 text-[11px] font-mono text-slate-200">
              <span className="truncate">
                {activeShot ? `Záběr #${activeShot.shotNumber} · ${activeShot.framing}` : 'Preview'}
              </span>
              <span className="tabular-nums shrink-0">
                {currentSec.toFixed(1)}s / {totalDuration.toFixed(1)}s
              </span>
            </div>

            {/* Center character & camera cue */}
            <div className="relative z-10 flex flex-col items-center justify-center px-4 pt-6 pb-20 text-center h-full">
              <div
                className={`transition-transform duration-300 ${
                  isPlaying ? 'scale-105' : 'scale-100'
                }`}
              >
                <AvatarPortrait avatarKey={project.characterBible.avatarKey} />
              </div>

              <div className="mt-3 text-xs font-semibold text-blue-200">
                {activeBlock?.speaker ?? project.characterBible.name}
              </div>
              {activeShot && (
                <div className="mt-1 text-[11px] text-slate-300 max-w-[240px] line-clamp-2">
                  {activeShot.cameraMovement}
                </div>
              )}
              {activeBlock?.sfx_cue && (
                <div className="mt-2 font-mono text-[11px] text-amber-300">
                  SFX: {activeBlock.sfx_cue}
                </div>
              )}
            </div>

            {/* Safe-zone subtitles */}
            <div className="absolute inset-x-3 bottom-4 z-20 rounded-xl bg-black/75 px-3 py-2 text-center border border-white/10">
              <div className="text-xs sm:text-sm font-bold leading-snug text-white">
                {activeBlock?.subtitle_text || activeBlock?.text || project.title}
              </div>
            </div>
          </div>
        </div>

        {/* Transport & Audio synthesis controls */}
        <div className="space-y-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-[#0B0E14]">
            <div
              className="h-full bg-blue-600 dark:bg-blue-500 transition-all"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Pozastavit</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Přehrát náhled</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleRestart}
                aria-label="Přehrát od začátku"
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-white/10 bg-slate-50 dark:bg-[#0B0E14] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Od 0:00</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSfxEnabled((v) => !v)}
                aria-pressed={sfxEnabled}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  sfxEnabled
                    ? 'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : 'border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                {sfxEnabled ? (
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Web Audio SFX</span>
              </button>

              <button
                type="button"
                onClick={() => setTtsEnabled((v) => !v)}
                aria-pressed={ttsEnabled}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  ttsEnabled
                    ? 'border-blue-500 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : 'border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                }`}
              >
                <MessageSquareText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>TTS Dabing</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Right: Interactive Cue Sheet & Loop Bridge */}
      <section className="lg:col-span-6 rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Časové značky a prosodie dabingu
          </h2>
          <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {blocks.length} bloků
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-white/[0.06]">
          {blocks.map((block) => {
            const isCurrent = activeBlock?.block_id === block.block_id;
            return (
              <button
                key={block.block_id}
                type="button"
                onClick={() => handleJumpToBlock(block)}
                className={`w-full text-left py-3 px-3 rounded-xl transition-colors ${
                  isCurrent
                    ? 'bg-blue-600/10 dark:bg-blue-600/15'
                    : 'hover:bg-slate-50 dark:hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {block.start_sec.toFixed(1)}–{block.end_sec.toFixed(1)} s · {block.role.toUpperCase()}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {block.sfx_cue || '[clean]'}
                  </span>
                </div>
                <p className="mt-1 text-sm text-slate-900 dark:text-slate-100">{block.text}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Titulek: {block.subtitle_text} · Tón: {block.delivery.tone} ({block.delivery.pace})
                </p>
              </button>
            );
          })}
        </div>

        <div className="border-t border-slate-200 dark:border-white/[0.08] pt-3 text-xs text-slate-600 dark:text-slate-400">
          <strong className="text-slate-900 dark:text-slate-100">Smyčkový přechod na 0:00 s:</strong>{' '}
          {project.pipelineJson.selected_variant.loop_bridge}
        </div>
      </section>
    </div>
  );
}

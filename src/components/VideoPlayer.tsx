import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Film,
  Gauge,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  GeneratedVideoAsset,
  VideoExportFormat,
  VideoQualityTier,
} from '../types/studio';
import {
  formatBytesCompact,
  getAvailableAssetFormats,
  pickPlayableVariant,
} from '../utils/videoFormatHelpers';

export interface VideoPlayerProps {
  assets: GeneratedVideoAsset[];
  onTranscode?: (
    assetId: string,
    format: VideoExportFormat,
    quality: VideoQualityTier
  ) => Promise<void> | void;
  onQuickRender?: () => Promise<void> | void;
  onOpenVeoStudio?: () => void;
  quickRendering?: boolean;
  quickRenderPct?: number;
  transcodingKey?: string | null;
}

function formatSecTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const mins = Math.floor(sec / 60);
  const rem = Math.floor(sec % 60);
  const tenths = Math.floor((sec % 1) * 10);
  return `${mins}:${rem.toString().padStart(2, '0')}.${tenths}`;
}

export function VideoPlayer({
  assets,
  onTranscode,
  onQuickRender,
  onOpenVeoStudio,
  quickRendering = false,
  quickRenderPct = 0,
  transcodingKey = null,
}: VideoPlayerProps) {
  const [selectedAssetId, setSelectedAssetId] = useState<string>(assets[0]?.id ?? '');
  const [preferredFormat, setPreferredFormat] = useState<'mp4' | 'webm'>('mp4');
  const [preferredQuality, setPreferredQuality] = useState<VideoQualityTier>('hq');

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isLooping, setIsLooping] = useState(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pendingResumeRef = useRef<{ time: number; shouldPlay: boolean } | null>(null);

  useEffect(() => {
    if (assets.length > 0 && !assets.some((a) => a.id === selectedAssetId)) {
      setSelectedAssetId(assets[0].id);
    }
  }, [assets, selectedAssetId]);

  const activeAsset = useMemo(
    () => assets.find((a) => a.id === selectedAssetId) ?? assets[0],
    [assets, selectedAssetId]
  );

  const selection = useMemo(
    () =>
      activeAsset
        ? pickPlayableVariant(activeAsset, preferredFormat, preferredQuality)
        : null,
    [activeAsset, preferredFormat, preferredQuality]
  );

  const exportCatalog = useMemo(
    () => (activeAsset ? getAvailableAssetFormats(activeAsset) : []),
    [activeAsset]
  );

  function captureResumePoint() {
    const vid = videoRef.current;
    if (vid) {
      pendingResumeRef.current = {
        time: Number.isFinite(vid.currentTime) ? vid.currentTime : 0,
        shouldPlay: !vid.paused,
      };
    }
  }

  async function handleSelectQuality(nextQuality: VideoQualityTier) {
    if (nextQuality === preferredQuality && selection?.isExactMatch) return;
    captureResumePoint();
    setMediaError(null);
    setPreferredQuality(nextQuality);

    // If user requested Draft preview and no draft variant exists yet, synthesize it automatically
    if (nextQuality === 'draft' && activeAsset && selection && !selection.hasDraftVariant && onTranscode) {
      await onTranscode(activeAsset.id, preferredFormat, 'draft');
    }
  }

  async function handleSelectFormat(nextFormat: 'mp4' | 'webm') {
    captureResumePoint();
    setMediaError(null);
    setPreferredFormat(nextFormat);

    // Trigger on-demand transcode if that exact format+quality variant does not yet exist
    if (activeAsset && onTranscode) {
      const check = pickPlayableVariant(activeAsset, nextFormat, preferredQuality);
      if (!check.isExactMatch) {
        await onTranscode(activeAsset.id, nextFormat, preferredQuality);
      }
    }
  }

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
  }, [playbackRate, selection?.mediaUrl]);

  function handleTogglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      void vid.play().catch(() => {
        setMediaError('Prohlížeč zablokoval automatické spuštění se zvukem — zkuste ztlumit nebo kliknout znovu.');
      });
    } else {
      vid.pause();
    }
  }

  function handleSeek(nextSec: number) {
    const vid = videoRef.current;
    if (!vid || !Number.isFinite(nextSec)) return;
    vid.currentTime = nextSec;
    setCurrentTime(nextSec);
  }

  function handleFullscreen() {
    const vid = videoRef.current;
    if (vid && typeof vid.requestFullscreen === 'function') {
      void vid.requestFullscreen().catch(() => undefined);
    }
  }

  if (!activeAsset || !selection) {
    return (
      <section
        data-testid="storyboard-video-player"
        className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-mono text-blue-600 dark:text-blue-400">
            <Film className="h-4 w-4" aria-hidden="true" />
            <span>VIDEOPLAYER (NATIVNÍ MP4 / WEBM · HQ &amp; DRAFT PŘEPÍNAČ)</span>
          </div>
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-50">
            Zatím nebyl vyrenderován žádný video klip
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Vyrenderujte video v MP4 + nízkodatovém Draft náhledu pro okamžité nativní přehrávání a přepínání zdrojů.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onQuickRender && (
            <button
              type="button"
              disabled={quickRendering}
              onClick={() => void onQuickRender()}
              data-testid="videoplayer-empty-render-btn"
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50 transition-colors"
            >
              {quickRendering ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {quickRendering
                  ? `Renderuji MP4 + Draft (${quickRenderPct}%)…`
                  : 'Vyrenderovat MP4 + Draft náhled'}
              </span>
            </button>
          )}
          {onOpenVeoStudio && (
            <button
              type="button"
              onClick={onOpenVeoStudio}
              className="rounded-xl border border-slate-300 dark:border-white/15 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 transition-colors"
            >
              Otevřít Veo 3 / Wan 2.2 Studio
            </button>
          )}
        </div>
      </section>
    );
  }

  const isVertical = activeAsset.aspectRatio === '9:16';
  const activeTranscoding = transcodingKey !== null;
  const effectiveDuration = duration > 0 ? duration : activeAsset.durationSec || 1;

  return (
    <section
      data-testid="storyboard-video-player"
      className="rounded-2xl border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#131822] p-5 space-y-4"
    >
      {/* Header & Source Switcher Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-white/[0.06] pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-blue-600 dark:text-blue-400">
            <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>NATIVNÍ VIDEOPLAYER · MP4 / WEBM</span>
            <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
            <span className="text-slate-600 dark:text-slate-300" data-testid="videoplayer-active-source-meta">
              {selection.quality === 'draft' ? 'DRAFT NÁHLED (LOW BITRATE)' : 'HQ MASTER'} · {selection.format.toUpperCase()}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
            <span>{selection.codecLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{selection.resolutionLabel || activeAsset.resolution}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytesCompact(selection.sizeBytes)}</span>
            {selection.bitrateKbps && (
              <>
                <span aria-hidden="true">·</span>
                <span>{selection.bitrateKbps} kbps</span>
              </>
            )}
          </div>
        </div>

        {/* Source Switcher: Quality Tier + Container Format */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Quality Switcher */}
          <div
            role="group"
            aria-label="Přepínač kvality zdroje"
            className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B0E14] p-0.5 text-xs"
          >
            <button
              type="button"
              data-testid="video-quality-hq"
              disabled={activeTranscoding}
              aria-pressed={selection.quality === 'hq'}
              onClick={() => void handleSelectQuality('hq')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                selection.quality === 'hq'
                  ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-50 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Sparkles className="h-3 w-3 text-blue-500" aria-hidden="true" />
              <span>HQ Master</span>
            </button>
            <button
              type="button"
              data-testid="video-quality-draft"
              disabled={activeTranscoding}
              aria-pressed={selection.quality === 'draft'}
              onClick={() => void handleSelectQuality('draft')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
                selection.quality === 'draft'
                  ? 'bg-white dark:bg-[#1E2534] text-amber-700 dark:text-amber-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {transcodingKey?.endsWith(':draft') ? (
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
              ) : (
                <Gauge className="h-3 w-3 text-amber-500" aria-hidden="true" />
              )}
              <span>Draft náhled (Low Bitrate)</span>
            </button>
          </div>

          {/* Container Switcher: MP4 vs WebM */}
          <div
            role="group"
            aria-label="Přepínač video formátu"
            className="inline-flex items-center rounded-xl border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#0B0E14] p-0.5 text-xs"
          >
            <button
              type="button"
              data-testid="video-format-mp4"
              disabled={activeTranscoding}
              aria-pressed={selection.format === 'mp4'}
              onClick={() => void handleSelectFormat('mp4')}
              className={`rounded-lg px-2.5 py-1.5 font-mono font-semibold transition-colors ${
                selection.format === 'mp4'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              MP4
            </button>
            <button
              type="button"
              data-testid="video-format-webm"
              disabled={activeTranscoding}
              aria-pressed={selection.format === 'webm'}
              onClick={() => void handleSelectFormat('webm')}
              className={`rounded-lg px-2.5 py-1.5 font-mono font-semibold transition-colors ${
                selection.format === 'webm'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              WebM
            </button>
          </div>
        </div>
      </div>

      {/* Main Video Stage + Sidebar Info & Exports */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        <div className="lg:col-span-7 space-y-3">
          <div className="flex justify-center rounded-xl border border-slate-200 dark:border-white/[0.06] bg-slate-950 p-3">
            <video
              ref={videoRef}
              key={`${activeAsset.id}_${selection.mediaUrl}`}
              data-testid="videoplayer-video-element"
              src={selection.mediaUrl}
              loop={isLooping}
              muted={isMuted}
              playsInline
              preload="auto"
              onLoadedMetadata={(e) => {
                const vid = e.currentTarget;
                setDuration(Number.isFinite(vid.duration) ? vid.duration : 0);
                if (pendingResumeRef.current) {
                  const { time, shouldPlay } = pendingResumeRef.current;
                  pendingResumeRef.current = null;
                  if (time > 0 && time < (vid.duration || Infinity)) {
                    vid.currentTime = time;
                  }
                  if (shouldPlay) {
                    void vid.play().catch(() => undefined);
                  }
                }
              }}
              onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onError={() =>
                setMediaError(`Nepodařilo se načíst video zdroj (${selection.mediaUrl}).`)
              }
              className={`rounded-lg bg-black object-contain ${
                isVertical ? 'max-h-[380px] aspect-[9/16]' : 'w-full max-h-[380px] aspect-video'
              }`}
            />
          </div>

          {mediaError && (
            <div className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-200">
              {mediaError}
            </div>
          )}

          {/* Custom Native Transport Controls */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-3 space-y-2.5">
            <div className="flex items-center gap-3">
              <span className="font-mono text-[11px] tabular-nums text-slate-600 dark:text-slate-300 w-12">
                {formatSecTimecode(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={effectiveDuration}
                step={0.05}
                value={Math.min(currentTime, effectiveDuration)}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Časová osa videa"
                className="flex-1 accent-blue-600 cursor-pointer"
              />
              <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 w-12 text-right">
                {formatSecTimecode(effectiveDuration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-testid="videoplayer-play-btn"
                  onClick={handleTogglePlay}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Pauza</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Přehrát</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Zapnout zvuk' : 'Ztlumit zvuk'}
                  aria-pressed={isMuted}
                  className="rounded-lg border border-slate-300 dark:border-white/10 p-1.5 text-slate-700 dark:text-slate-200 hover:border-blue-500/40"
                >
                  {isMuted ? (
                    <VolumeX className="h-3.5 w-3.5 text-rose-500" aria-hidden="true" />
                  ) : (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsLooping((l) => !l)}
                  aria-pressed={isLooping}
                  title="Přehrávat ve smyčce (Shorts loop)"
                  className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isLooping
                      ? 'border-blue-500/40 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                      : 'border-slate-300 dark:border-white/10 text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Repeat className="h-3 w-3" aria-hidden="true" />
                  <span>Smyčka</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Rychlost přehrávání"
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  className="rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-2 py-1 text-[11px] font-mono text-slate-800 dark:text-slate-200"
                >
                  <option value={0.75}>0.75×</option>
                  <option value={1}>1.0×</option>
                  <option value={1.25}>1.25×</option>
                  <option value={1.5}>1.5×</option>
                </select>

                <button
                  type="button"
                  onClick={handleFullscreen}
                  aria-label="Celá obrazovka"
                  className="rounded-lg border border-slate-300 dark:border-white/10 p-1.5 text-slate-700 dark:text-slate-200 hover:border-blue-500/40"
                >
                  <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Active Source Details, Clip Switcher & Multi-Format Exports */}
        <div className="lg:col-span-5 space-y-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5 text-blue-500" aria-hidden="true" />
                <span>Přehrávaný stream a verze</span>
              </span>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {activeAsset.fps} fps
              </span>
            </div>

            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all">
              Zdroj: {selection.mediaUrl}
            </div>

            {!selection.isExactMatch && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                <span>
                  Varianta {preferredFormat.toUpperCase()} ({preferredQuality.toUpperCase()}) zatím neexistuje — přehrávám náhradní stream.
                </span>
                {onTranscode && (
                  <button
                    type="button"
                    disabled={activeTranscoding}
                    onClick={() => void onTranscode(activeAsset.id, preferredFormat, preferredQuality)}
                    className="shrink-0 rounded-md bg-amber-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                  >
                    Vytvořit nyní
                  </button>
                )}
              </div>
            )}

            {assets.length > 1 && (
              <div className="space-y-1 pt-1">
                <label
                  htmlFor="videoplayer-clip-select"
                  className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
                >
                  Vybrat klip ({assets.length} vyrenderovaných verzí):
                </label>
                <select
                  id="videoplayer-clip-select"
                  value={activeAsset.id}
                  onChange={(e) => {
                    setMediaError(null);
                    setSelectedAssetId(e.target.value);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-white/10 bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {assets.map((a, idx) => (
                    <option key={a.id} value={a.id}>
                      #{idx + 1} · {a.modelUsed} ({a.durationSec}s · {a.resolution})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Export Catalog */}
          <div className="rounded-xl border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0E14] p-3.5 space-y-2.5">
            <div className="font-semibold text-slate-900 dark:text-slate-100">
              Exportní formáty &amp; stažení
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {exportCatalog.map((entry) =>
                entry.variant ? (
                  <a
                    key={entry.format}
                    href={entry.variant.mediaUrl}
                    download={`${activeAsset.id}.${entry.format}`}
                    className="inline-flex items-center justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-600/10 px-3 py-2 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-600/20 transition-colors"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{entry.shortTag}</span>
                    </span>
                    <span className="font-mono text-[11px]">
                      {formatBytesCompact(entry.variant.sizeBytes)}
                    </span>
                  </a>
                ) : (
                  <button
                    key={entry.format}
                    type="button"
                    disabled={activeTranscoding || !onTranscode}
                    onClick={() => void onTranscode?.(activeAsset.id, entry.format, 'hq')}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/15 bg-white dark:bg-[#131822] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/40 disabled:opacity-50 transition-colors"
                  >
                    {transcodingKey === `${entry.format}:hq` && (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    )}
                    <span>Převést na {entry.shortTag}</span>
                  </button>
                )
              )}
            </div>

            {onOpenVeoStudio && (
              <button
                type="button"
                onClick={onOpenVeoStudio}
                className="w-full rounded-lg border border-slate-300 dark:border-white/10 py-1.5 text-center text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:border-blue-500/40 transition-colors"
              >
                Otevřít ve Veo 3 / Wan 2.2 Studiu →
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

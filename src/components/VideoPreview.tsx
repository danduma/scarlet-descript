import { useEffect, useRef, type RefObject } from "react";
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import type { CutSpan, ScarletTimeline } from "../../shared/types";
import { formatTime } from "@/lib/format";

interface VideoPreviewProps {
  videoRef: RefObject<HTMLVideoElement | null>;
  audioRef: RefObject<HTMLAudioElement | null>;
  currentTime: number;
  duration: number;
  playing: boolean;
  playbackRate: number;
  volume: number;
  muted: boolean;
  activeOverlay: { mediaId: string; name: string; src: string } | null;
  cuts: CutSpan[];
  timeline: ScarletTimeline;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onStepBy: (delta: number) => void;
  onPlaybackRateChange: (rate: number) => void;
  onVolumeChange: (v: number) => void;
  onToggleMute: () => void;
}

const RATES = [1, 1.25, 1.5, 2];

export function VideoPreview({
  videoRef,
  audioRef,
  currentTime,
  duration,
  playing,
  playbackRate,
  volume,
  muted,
  activeOverlay,
  cuts,
  timeline,
  onSeek,
  onTogglePlay,
  onStepBy,
  onPlaybackRateChange,
  onVolumeChange,
  onToggleMute,
}: VideoPreviewProps) {
  const scrubRef = useRef<HTMLInputElement | null>(null);
  const volRef = useRef<HTMLInputElement | null>(null);

  // Sync Basecoat's `--slider-value` CSS variable for native range track fill
  useEffect(() => {
    if (scrubRef.current) {
      const pct = duration > 0 ? (Math.min(duration, currentTime) / duration) * 100 : 0;
      scrubRef.current.style.setProperty("--slider-value", `${pct}%`);
    }
  }, [currentTime, duration]);

  useEffect(() => {
    if (volRef.current) {
      volRef.current.style.setProperty("--slider-value", `${(muted ? 0 : volume) * 100}%`);
    }
  }, [volume, muted]);

  return (
    <aside className="flex h-full flex-col border-l border-border bg-muted/20 select-none">
      <audio ref={audioRef} preload="auto" />

      {/* Video Stage + Transport */}
      <div className="space-y-3 p-4">
        <div
          className="relative aspect-video w-full cursor-pointer overflow-hidden rounded-lg border border-border bg-black"
          onClick={onTogglePlay}
        >
          <video
            ref={videoRef}
            playsInline
            preload="auto"
            className="size-full bg-black object-contain"
          />

          {activeOverlay && (
            <img
              src={activeOverlay.src}
              alt={activeOverlay.name}
              className="pointer-events-none absolute inset-0 size-full object-contain"
            />
          )}
        </div>

        {/* Basecoat Range Scrubber + Cut Ticks */}
        <div className="space-y-1">
          <div className="relative flex items-center">
            {duration > 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 overflow-hidden rounded-full">
                {cuts.slice(0, 200).map((c) => (
                  <span
                    key={c.id}
                    className="absolute inset-y-0 w-px bg-muted-foreground/35"
                    style={{ left: `${(c.joinAt / duration) * 100}%` }}
                  />
                ))}
              </div>
            )}
            <input
              ref={scrubRef}
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={Math.min(duration || 1, currentTime)}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Timeline position"
              className="input w-full cursor-pointer"
            />
          </div>

          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums text-muted-foreground">
            <span>{formatTime(currentTime, true)}</span>
            <span>{formatTime(duration)}</span>
          </div>
        </div>

        {/* Transport Bar */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn"
              data-variant="ghost"
              data-size="icon-sm"
              data-tooltip="Back 5s (J)"
              onClick={() => onStepBy(-5)}
              aria-label="Back 5 seconds"
            >
              <RotateCcw className="size-3.5" />
            </button>

            <button
              type="button"
              className="btn w-20"
              data-variant="primary"
              data-size="sm"
              onClick={onTogglePlay}
            >
              {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              <span>{playing ? "Pause" : "Play"}</span>
            </button>

            <button
              type="button"
              className="btn"
              data-variant="ghost"
              data-size="icon-sm"
              data-tooltip="Forward 5s (L)"
              onClick={() => onStepBy(5)}
              aria-label="Forward 5 seconds"
            >
              <RotateCw className="size-3.5" />
            </button>
          </div>

          {/* Basecoat Button Group for Playback Speed */}
          <div className="button-group" role="group" aria-label="Playback speed">
            {RATES.map((r) => (
              <button
                key={r}
                type="button"
                className="btn px-2 font-mono text-[11px]"
                data-variant={playbackRate === r ? "secondary" : "outline"}
                data-size="xs"
                aria-pressed={playbackRate === r}
                onClick={() => onPlaybackRateChange(r)}
              >
                {r}x
              </button>
            ))}
          </div>
        </div>

        {/* Volume */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn"
            data-variant="ghost"
            data-size="icon-xs"
            onClick={onToggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted || volume === 0 ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
          </button>
          <input
            ref={volRef}
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            aria-label="Volume"
            className="input w-28 cursor-pointer"
          />
          <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round((muted ? 0 : volume) * 100)}%
          </span>
        </div>
      </div>

      <hr className="border-border" />

      {/* Flat Inspector: Tracks + Shortcuts */}
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Synced Tracks</h3>
          <div className="divide-y divide-border rounded-md border border-border bg-background">
            {timeline.tracks.map((tr) => (
              <div key={tr.id} className="flex items-center justify-between px-3 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-medium text-foreground">{tr.id}</span>
                  <span className="capitalize text-muted-foreground">{tr.kind}</span>
                </div>
                <span className="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {tr.clips.length} clips
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Shortcuts</h3>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Cut selection</span>
              <kbd className="kbd">⌫</kbd>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Play / Pause</span>
              <kbd className="kbd">Space</kbd>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Step ±5s</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="kbd">J</kbd>
                <kbd className="kbd">K</kbd>
                <kbd className="kbd">L</kbd>
              </span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Undo / Redo</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="kbd">⌘Z</kbd>
                <kbd className="kbd">⇧⌘Z</kbd>
              </span>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Find in script</span>
              <kbd className="kbd">⌘F</kbd>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Reorder section</span>
              <span className="text-[11px] text-foreground">Drag ⋮⋮ handle</span>
            </div>
          </div>
        </section>
      </div>
    </aside>
  );
}

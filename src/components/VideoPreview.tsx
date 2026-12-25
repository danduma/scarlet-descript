import type { RefObject } from "react";
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import type { CutSpan, ScarletTimeline } from "../../shared/types";
import { formatTime } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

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
  return (
    <aside className="flex h-full flex-col border-l bg-muted/20 select-none">
      <audio ref={audioRef} preload="auto" />

      {/* Video Stage + Transport */}
      <div className="space-y-3 p-4">
        <div
          className="relative aspect-video w-full cursor-pointer overflow-hidden rounded-lg border bg-black"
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

        {/* Timeline Scrubber (Radix Slider + hairline cut ticks) */}
        <div className="space-y-1.5">
          <div className="relative flex items-center py-1">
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
            <Slider
              value={[Math.min(duration || 1, currentTime)]}
              min={0}
              max={duration || 1}
              step={0.05}
              onValueChange={([v]) => {
                if (typeof v === "number") onSeek(v);
              }}
              aria-label="Timeline position"
              className="cursor-pointer"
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
            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => onStepBy(-5)}>
                  <RotateCcw className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Back 5s (J)</TooltipContent>
            </Tooltip>

            <Button type="button" variant="default" size="sm" onClick={onTogglePlay} className="w-20">
              {playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              <span>{playing ? "Pause" : "Play"}</span>
            </Button>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" onClick={() => onStepBy(5)}>
                  <RotateCw className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Forward 5s (L)</TooltipContent>
            </Tooltip>
          </div>

          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={String(playbackRate)}
            onValueChange={(v) => {
              if (v) onPlaybackRateChange(Number(v));
            }}
          >
            {RATES.map((r) => (
              <ToggleGroupItem key={r} value={String(r)} className="h-7 px-2 font-mono text-[11px]">
                {r}x
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>

        {/* Volume */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            onClick={onToggleMute}
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted || volume === 0 ? <VolumeX /> : <Volume2 />}
          </Button>
          <Slider
            value={[muted ? 0 : volume]}
            min={0}
            max={1}
            step={0.05}
            onValueChange={([v]) => {
              if (typeof v === "number") onVolumeChange(v);
            }}
            aria-label="Volume"
            className="w-28 cursor-pointer"
          />
          <span className="ml-auto font-mono text-[11px] tabular-nums text-muted-foreground">
            {Math.round((muted ? 0 : volume) * 100)}%
          </span>
        </div>
      </div>

      <Separator />

      {/* Inspector: Tracks + Shortcuts (flat, zero nested cards) */}
      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Synced Tracks</h3>
          <div className="divide-y rounded-md border bg-background">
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
              <Kbd>⌫</Kbd>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Play / Pause</span>
              <Kbd>Space</Kbd>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Step ±5s</span>
              <KbdGroup>
                <Kbd>J</Kbd>
                <Kbd>K</Kbd>
                <Kbd>L</Kbd>
              </KbdGroup>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Undo / Redo</span>
              <KbdGroup>
                <Kbd>⌘Z</Kbd>
                <Kbd>⇧⌘Z</Kbd>
              </KbdGroup>
            </div>
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Find in script</span>
              <Kbd>⌘F</Kbd>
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

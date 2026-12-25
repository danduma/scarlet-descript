import type { RefObject } from "react";
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX, Layers, Scissors } from "lucide-react";
import type { CutSpan, ScarletTimeline } from "../../shared/types";
import { formatTime } from "../lib/format";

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
  const pct = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <aside className="flex flex-col h-full bg-[#111318] border-l border-[#222530] select-none">
      {/* Hidden external-mic audio track player */}
      <audio ref={audioRef} preload="auto" />

      {/* 16:9 Video Stage */}
      <div className="p-4 pb-3">
        <div
          className="relative w-full aspect-video bg-black rounded-xl overflow-hidden border border-[#262a36] shadow-2xl cursor-pointer group"
          onClick={onTogglePlay}
        >
          <video
            ref={videoRef}
            playsInline
            preload="auto"
            className="w-full h-full object-contain bg-black"
          />

          {/* Live v2 graphic overlay */}
          {activeOverlay && (
            <img
              src={activeOverlay.src}
              alt={activeOverlay.name}
              className="absolute inset-0 w-full h-full object-contain pointer-events-none"
            />
          )}

          {/* Subtle Play/Pause feedback badge */}
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
            <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm border border-white/15 flex items-center justify-center text-white">
              {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
            </div>
          </div>

          <div className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-black/75 backdrop-blur-sm text-[11px] font-mono tabular-nums text-zinc-200 border border-white/10">
            {formatTime(currentTime, true)} / {formatTime(duration)}
          </div>
        </div>

        {/* Interactive Timeline Scrub Bar with Cut Markers */}
        <div className="mt-3.5">
          <div
            className="relative h-5 flex items-center cursor-pointer group"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
              onSeek(ratio * duration);
            }}
          >
            <div className="w-full h-1.5 bg-[#232734] rounded-full overflow-hidden relative">
              <div
                className="h-full bg-rose-500 rounded-full"
                style={{ width: `${pct}%` }}
              />
              {/* Cut tick marks */}
              {duration > 0 &&
                cuts.slice(0, 200).map((c) => (
                  <span
                    key={c.id}
                    className="absolute top-0 bottom-0 w-px bg-amber-400/60"
                    style={{ left: `${(c.joinAt / duration) * 100}%` }}
                  />
                ))}
            </div>
            <div
              className="absolute w-3 h-3 rounded-full bg-white shadow border-2 border-rose-500 -translate-x-1/2 pointer-events-none transition-transform group-hover:scale-125"
              style={{ left: `${pct}%` }}
            />
          </div>

          {/* Transport Controls */}
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onStepBy(-5)}
                title="Back 5s (J)"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1e212b] transition-colors"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTogglePlay}
                title="Play / Pause (Space)"
                className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-medium text-xs flex items-center gap-1.5 transition-colors"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playing ? "Pause" : "Play"}</span>
              </button>
              <button
                type="button"
                onClick={() => onStepBy(5)}
                title="Forward 5s (L)"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1e212b] transition-colors"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            {/* Playback Speed */}
            <div className="flex items-center bg-[#181b23] rounded-lg p-0.5 border border-[#262a36]">
              {RATES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onPlaybackRateChange(r)}
                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono transition-colors ${
                    playbackRate === r
                      ? "bg-rose-500/20 text-rose-300 font-semibold"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {r}x
                </button>
              ))}
            </div>

            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleMute}
                className="p-1 rounded text-zinc-400 hover:text-white transition-colors"
                title={muted ? "Unmute" : "Mute"}
              >
                {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => onVolumeChange(Number(e.target.value))}
                className="w-16 accent-rose-500 cursor-pointer"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Synced Scarlet Timeline Status + Shortcuts */}
      <div className="px-4 py-3 border-t border-[#1e212b] flex-1 overflow-y-auto space-y-4">
        <div>
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
            <Layers className="w-3.5 h-3.5 text-rose-400" />
            <span>Live Scarlet Tracks</span>
          </div>
          <div className="space-y-1.5">
            {timeline.tracks.map((tr) => (
              <div
                key={tr.id}
                className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-[#161820] border border-[#222530]"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      tr.kind === "video"
                        ? "bg-indigo-400"
                        : tr.kind === "audio"
                          ? "bg-emerald-400"
                          : "bg-amber-400"
                    }`}
                  />
                  <span className="font-mono text-zinc-200">{tr.id}</span>
                  <span className="text-zinc-500 capitalize">{tr.kind}</span>
                </div>
                <span className="text-zinc-400 font-mono text-[11px]">{tr.clips.length} clips</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-[#15171f] border border-[#222530] p-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mb-2">
            <Scissors className="w-3.5 h-3.5 text-rose-400" />
            <span>Descript Controls</span>
          </div>
          <ul className="space-y-1.5 text-[12px] text-zinc-400">
            <li className="flex justify-between">
              <span>Cut selected words</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#222530] text-zinc-200 font-mono text-[10px]">
                ⌫ / Delete
              </kbd>
            </li>
            <li className="flex justify-between">
              <span>Play / Pause</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#222530] text-zinc-200 font-mono text-[10px]">
                Space
              </kbd>
            </li>
            <li className="flex justify-between">
              <span>Seek back / pause / forward</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#222530] text-zinc-200 font-mono text-[10px]">
                J / K / L
              </kbd>
            </li>
            <li className="flex justify-between">
              <span>Undo / Redo in Scarlet</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#222530] text-zinc-200 font-mono text-[10px]">
                ⌘Z / ⇧⌘Z
              </kbd>
            </li>
            <li className="flex justify-between">
              <span>Search transcript</span>
              <kbd className="px-1.5 py-0.5 rounded bg-[#222530] text-zinc-200 font-mono text-[10px]">
                ⌘F
              </kbd>
            </li>
            <li className="flex justify-between">
              <span>Reorder paragraphs</span>
              <span className="text-zinc-300 text-[11px]">Drag ⋮⋮ handle</span>
            </li>
          </ul>
        </div>
      </div>
    </aside>
  );
}

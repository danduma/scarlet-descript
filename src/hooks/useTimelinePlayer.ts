import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ScarletClip, ScarletMediaItem, ScarletTimeline } from "../../shared/types";
import { api } from "../lib/api";

interface ActiveClipInfo {
  clip: ScarletClip;
  mediaId: string;
  sourceTime: number;
  timelineEnd: number;
}

function findActiveClip(
  clips: ScarletClip[],
  timelineTime: number
): ActiveClipInfo | null {
  for (const clip of clips) {
    if (!clip.enabled || clip.kind !== "media" || !clip.mediaId) continue;
    const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
    const dur = Math.max(0, (clip.sourceOut - clip.sourceIn) / speed);
    const end = clip.timelineIn + dur;
    if (timelineTime >= clip.timelineIn - 0.002 && timelineTime < end - 0.001) {
      const sourceTime = clip.sourceIn + Math.max(0, timelineTime - clip.timelineIn) * speed;
      return { clip, mediaId: clip.mediaId, sourceTime, timelineEnd: end };
    }
  }
  return null;
}

/**
 * Synced multi-track playback engine for Scarlet timelines.
 * Drives a <video> element for v1 (using Scarlet's fast proxy stream),
 * an <audio> element for external mic track a1 (using Scarlet's original WAV stream),
 * and reports active v2 graphic overlays — seamlessly jumping across cuts.
 */
export function useTimelinePlayer(
  timeline: ScarletTimeline | null,
  media: ScarletMediaItem[],
  duration: number
) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);

  const timeRef = useRef(0);
  const playingRef = useRef(false);
  const rateRef = useRef(1);
  const lastRafRef = useRef<number | null>(null);
  const videoMediaIdRef = useRef<string | null>(null);
  const audioMediaIdRef = useRef<string | null>(null);

  const mediaMap = useMemo(() => new Map(media.map((m) => [m.id, m])), [media]);

  const { videoClips, audioClips, overlayClips } = useMemo(() => {
    if (!timeline) return { videoClips: [], audioClips: [], overlayClips: [] };
    const visibleVideoTracks = timeline.tracks.filter((t) => t.kind === "video" && !t.hidden);
    const audibleAudioTracks = timeline.tracks.filter((t) => t.kind === "audio" && !t.muted);

    const v1 = visibleVideoTracks[0]?.clips ?? [];
    const overlays = visibleVideoTracks.slice(1).flatMap((t) => t.clips);
    const a1 = audibleAudioTracks.flatMap((t) => t.clips.filter((c) => (c.volume ?? 1) > 0));

    return { videoClips: v1, audioClips: a1, overlayClips: overlays };
  }, [timeline]);

  const activeOverlay = useMemo(() => {
    const info = findActiveClip(overlayClips, currentTime);
    if (!info) return null;
    const item = mediaMap.get(info.mediaId);
    if (!item || (item.kind !== "image" && item.kind !== "graphic")) return null;
    return {
      mediaId: info.mediaId,
      name: item.name,
      src: api.mediaFileUrl(info.mediaId),
    };
  }, [overlayClips, currentTime, mediaMap]);

  const syncElementsToTime = useCallback(
    (t: number, forceSeek: boolean, shouldPlay: boolean) => {
      const vClip = findActiveClip(videoClips, t);
      const aClip = findActiveClip(audioClips, t);
      const videoEl = videoRef.current;
      const audioEl = audioRef.current;

      const hasSeparateAudio = Boolean(aClip);
      const effectiveVol = muted ? 0 : volume;

      if (videoEl) {
        if (vClip) {
          const desiredUrl = api.mediaProxyUrl(vClip.mediaId);
          if (videoMediaIdRef.current !== vClip.mediaId) {
            videoMediaIdRef.current = vClip.mediaId;
            videoEl.src = desiredUrl;
            videoEl.load();
          }
          const clipVol = typeof vClip.clip.volume === "number" ? vClip.clip.volume : 1;
          videoEl.muted = hasSeparateAudio || clipVol <= 0 || muted;
          videoEl.volume = Math.min(1, Math.max(0, clipVol * effectiveVol));
          videoEl.playbackRate = rateRef.current * (vClip.clip.speed || 1);

          const drift = Math.abs(videoEl.currentTime - vClip.sourceTime);
          if (forceSeek || drift > 0.22) {
            try {
              videoEl.currentTime = vClip.sourceTime;
            } catch {
              // Ignore seek before metadata ready
            }
          }
          if (shouldPlay && videoEl.paused) {
            void videoEl.play().catch(() => {});
          } else if (!shouldPlay && !videoEl.paused) {
            videoEl.pause();
          }
        } else if (!videoEl.paused) {
          videoEl.pause();
        }
      }

      if (audioEl) {
        if (aClip) {
          const desiredUrl = api.mediaFileUrl(aClip.mediaId);
          if (audioMediaIdRef.current !== aClip.mediaId) {
            audioMediaIdRef.current = aClip.mediaId;
            audioEl.src = desiredUrl;
            audioEl.load();
          }
          const clipVol = typeof aClip.clip.volume === "number" ? aClip.clip.volume : 1;
          audioEl.muted = muted;
          audioEl.volume = Math.min(1, Math.max(0, clipVol * effectiveVol));
          audioEl.playbackRate = rateRef.current * (aClip.clip.speed || 1);

          const drift = Math.abs(audioEl.currentTime - aClip.sourceTime);
          if (forceSeek || drift > 0.14) {
            try {
              audioEl.currentTime = aClip.sourceTime;
            } catch {
              // Ignore seek before metadata ready
            }
          }
          if (shouldPlay && audioEl.paused) {
            void audioEl.play().catch(() => {});
          } else if (!shouldPlay && !audioEl.paused) {
            audioEl.pause();
          }
        } else if (!audioEl.paused) {
          audioEl.pause();
        }
      }
    },
    [videoClips, audioClips, volume, muted]
  );

  // Keep refs synced
  useEffect(() => {
    rateRef.current = playbackRate;
    syncElementsToTime(timeRef.current, false, playingRef.current);
  }, [playbackRate, volume, muted, syncElementsToTime]);

  // Clamp current time if timeline shrinks after a cut
  useEffect(() => {
    if (duration > 0 && timeRef.current > duration) {
      timeRef.current = Math.max(0, duration - 0.05);
      setCurrentTime(timeRef.current);
    }
    syncElementsToTime(timeRef.current, true, playingRef.current);
  }, [timeline?.version, duration, syncElementsToTime]);

  // RAF playback loop
  useEffect(() => {
    if (!playing) {
      lastRafRef.current = null;
      syncElementsToTime(timeRef.current, false, false);
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      if (!playingRef.current) return;
      if (lastRafRef.current === null) {
        lastRafRef.current = now;
      }
      const dt = Math.min(0.1, (now - lastRafRef.current) / 1000);
      lastRafRef.current = now;

      let nextTime = timeRef.current + dt * rateRef.current;

      // Use audio element as master clock inside an active clip when playing cleanly
      const aClip = findActiveClip(audioClips, timeRef.current);
      const audioEl = audioRef.current;
      if (
        aClip &&
        audioEl &&
        !audioEl.paused &&
        audioEl.readyState >= 2 &&
        audioMediaIdRef.current === aClip.mediaId
      ) {
        const speed = aClip.clip.speed || 1;
        const audioTimelineT = aClip.clip.timelineIn + (audioEl.currentTime - aClip.clip.sourceIn) / speed;
        if (audioTimelineT >= aClip.clip.timelineIn - 0.05 && audioTimelineT <= aClip.timelineEnd + 0.05) {
          nextTime = audioTimelineT;
        }
      }

      if (duration > 0 && nextTime >= duration) {
        nextTime = duration;
        playingRef.current = false;
        setPlaying(false);
        timeRef.current = nextTime;
        setCurrentTime(nextTime);
        syncElementsToTime(nextTime, false, false);
        return;
      }

      timeRef.current = nextTime;
      setCurrentTime(nextTime);
      syncElementsToTime(nextTime, false, true);
      rafId = requestAnimationFrame(tick);
    };

    syncElementsToTime(timeRef.current, true, true);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, duration, audioClips, syncElementsToTime]);

  const seek = useCallback(
    (seconds: number, autoPlay?: boolean) => {
      const clamped = Math.max(0, duration > 0 ? Math.min(duration, seconds) : seconds);
      timeRef.current = clamped;
      setCurrentTime(clamped);
      if (autoPlay !== undefined) {
        playingRef.current = autoPlay;
        setPlaying(autoPlay);
      }
      syncElementsToTime(clamped, true, autoPlay ?? playingRef.current);
    },
    [duration, syncElementsToTime]
  );

  const togglePlay = useCallback(() => {
    const next = !playingRef.current;
    if (next && duration > 0 && timeRef.current >= duration - 0.05) {
      timeRef.current = 0;
      setCurrentTime(0);
    }
    playingRef.current = next;
    setPlaying(next);
  }, [duration]);

  const pause = useCallback(() => {
    playingRef.current = false;
    setPlaying(false);
  }, []);

  const stepBy = useCallback(
    (deltaSeconds: number) => {
      seek(timeRef.current + deltaSeconds);
    },
    [seek]
  );

  return {
    videoRef,
    audioRef,
    currentTime,
    playing,
    playbackRate,
    setPlaybackRate,
    volume,
    setVolume,
    muted,
    setMuted,
    activeOverlay,
    seek,
    togglePlay,
    pause,
    stepBy,
  };
}

import type { ScarletClip, ScarletTimeline, ScriptParagraph } from "../shared/types.js";
import { computeTimelineDuration } from "./transcriptModel.js";

interface TimeSlice {
  start: number;
  end: number;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/**
 * Reorder a paragraph block across ALL tracks of a Scarlet timeline in sync.
 * Splits clips cleanly at paragraph mid-gap boundaries so video, external mic audio,
 * and overlays stay frame-aligned after moving a paragraph.
 */
export function buildReorderedTimeline(
  timeline: ScarletTimeline,
  paragraphs: ScriptParagraph[],
  fromIndex: number,
  toIndex: number
): ScarletTimeline {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= paragraphs.length ||
    toIndex >= paragraphs.length
  ) {
    return timeline;
  }

  const totalDuration = computeTimelineDuration(timeline);
  if (totalDuration <= 0) return timeline;

  // Build contiguous, non-overlapping slices covering [0, totalDuration], one per paragraph.
  // Boundaries sit halfway through the quiet gap between consecutive paragraphs.
  const slices: TimeSlice[] = [];
  for (let i = 0; i < paragraphs.length; i++) {
    const p = paragraphs[i]!;
    const prev = i > 0 ? paragraphs[i - 1]! : null;
    const next = i < paragraphs.length - 1 ? paragraphs[i + 1]! : null;

    const start = i === 0 ? 0 : round4((prev!.end + p.start) / 2);
    const end = i === paragraphs.length - 1 ? totalDuration : round4((p.end + next!.start) / 2);

    slices.push({
      start: Math.max(0, Math.min(start, end)),
      end: Math.max(start, end),
    });
  }

  // Reorder the slices array
  const orderedSlices = [...slices];
  const [moved] = orderedSlices.splice(fromIndex, 1);
  orderedSlices.splice(toIndex, 0, moved!);

  const usedIds = new Set<string>();
  const uniqueId = (base: string): string => {
    if (!usedIds.has(base)) {
      usedIds.add(base);
      return base;
    }
    let n = 2;
    while (usedIds.has(`${base}_r${n}`)) n++;
    const id = `${base}_r${n}`;
    usedIds.add(id);
    return id;
  };

  const nextTracks = timeline.tracks.map((track) => {
    const newClips: ScarletClip[] = [];
    let cursor = 0;

    for (const slice of orderedSlices) {
      const sliceDur = Math.max(0, slice.end - slice.start);
      if (sliceDur <= 0.0005) continue;

      for (const clip of track.clips) {
        if (!clip.enabled) continue;
        const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
        const clipStart = clip.timelineIn;
        const clipEnd =
          clip.kind === "media"
            ? clip.timelineIn + Math.max(0, (clip.sourceOut - clip.sourceIn) / speed)
            : typeof clip.timelineOut === "number"
              ? clip.timelineOut
              : clip.timelineIn;

        const overlapStart = Math.max(slice.start, clipStart);
        const overlapEnd = Math.min(slice.end, clipEnd);
        if (overlapEnd - overlapStart <= 0.0005) continue;

        const offsetFromClipStart = overlapStart - clipStart;
        const newTimelineIn = round4(cursor + (overlapStart - slice.start));
        const newDur = overlapEnd - overlapStart;

        if (clip.kind === "media") {
          const nextSourceIn = round4(clip.sourceIn + offsetFromClipStart * speed);
          const nextSourceOut = round4(nextSourceIn + newDur * speed);
          newClips.push({
            ...clip,
            id: uniqueId(clip.id),
            timelineIn: newTimelineIn,
            sourceIn: nextSourceIn,
            sourceOut: nextSourceOut,
          });
        } else {
          newClips.push({
            ...clip,
            id: uniqueId(clip.id),
            timelineIn: newTimelineIn,
            timelineOut: round4(newTimelineIn + newDur),
          });
        }
      }

      cursor += sliceDur;
    }

    newClips.sort((a, b) => a.timelineIn - b.timelineIn);
    return {
      ...track,
      clips: newClips,
    };
  });

  // Return a clean timeline snapshot for timeline_propose
  const { version: _v, parent: _p, createdAt: _c, ...rest } = timeline;
  return {
    ...rest,
    tracks: nextTracks,
  } as ScarletTimeline;
}

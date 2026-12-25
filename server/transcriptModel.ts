import type {
  CutSpan,
  ParagraphToken,
  ScarletClip,
  ScarletTimeline,
  ScriptParagraph,
  ScriptWord,
} from "../shared/types.js";

export interface RawTranscriptWord {
  text: string;
  start: number;
  end: number;
  speaker?: string;
  detectedSpeaker?: number | string;
  confidence?: number;
}

export interface RawTranscriptSegment {
  id?: string;
  start: number;
  end: number;
  text: string;
  speaker?: string;
  words?: RawTranscriptWord[];
}

export interface RawTranscript {
  id: string;
  mediaId: string;
  segments: RawTranscriptSegment[];
}

interface FlatSourceWord {
  sourceWordIndex: number;
  text: string;
  start: number;
  end: number;
  speaker?: string;
}

const SINGLE_FILLERS = new Set([
  "um",
  "umm",
  "ummm",
  "uh",
  "uhh",
  "uhhh",
  "er",
  "erm",
  "ah",
  "ahh",
  "hmm",
  "hm",
  "mhm",
  "uh-huh",
  "mm",
]);

function cleanWord(text: string): string {
  return text.toLowerCase().replace(/^[^a-z0-9'-]+|[^a-z0-9'-]+$/gi, "");
}

export function isSingleWordFiller(text: string): boolean {
  const c = cleanWord(text);
  return SINGLE_FILLERS.has(c);
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function segmentToPseudoWords(seg: RawTranscriptSegment): RawTranscriptWord[] {
  const parts = seg.text.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return [];
  const dur = Math.max(0.05, seg.end - seg.start);
  const step = dur / parts.length;
  return parts.map((text, i) => ({
    text,
    start: seg.start + i * step,
    end: seg.start + (i + 1) * step,
    speaker: seg.speaker,
  }));
}

function flattenTranscript(tr: RawTranscript): FlatSourceWord[] {
  const flat: FlatSourceWord[] = [];
  let idx = 0;
  for (const seg of tr.segments ?? []) {
    const words = seg.words && seg.words.length > 0 ? seg.words : segmentToPseudoWords(seg);
    for (const w of words) {
      const text = (w.text ?? "").trim();
      if (!text) continue;
      const speaker =
        w.speaker ||
        seg.speaker ||
        (w.detectedSpeaker !== undefined && w.detectedSpeaker !== null
          ? `Speaker ${w.detectedSpeaker}`
          : undefined);
      flat.push({
        sourceWordIndex: idx,
        text,
        start: w.start,
        end: Math.max(w.start, w.end),
        speaker,
      });
      idx++;
    }
  }
  return flat;
}

function sourceToTimeline(clip: ScarletClip, sourceTime: number): number {
  const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
  return clip.timelineIn + (sourceTime - clip.sourceIn) / speed;
}

export function computeTimelineDuration(timeline: ScarletTimeline): number {
  let maxEnd = 0;
  for (const track of timeline.tracks ?? []) {
    if (track.hidden) continue;
    for (const clip of track.clips ?? []) {
      if (!clip.enabled) continue;
      if (clip.kind === "media") {
        const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
        const dur = Math.max(0, (clip.sourceOut - clip.sourceIn) / speed);
        maxEnd = Math.max(maxEnd, clip.timelineIn + dur);
      } else if (typeof clip.timelineOut === "number") {
        maxEnd = Math.max(maxEnd, clip.timelineOut);
      }
    }
  }
  return round3(maxEnd);
}

/**
 * Build a Descript-like word/cut/pause/paragraph document directly from Scarlet's
 * multi-track timeline and source media transcripts.
 */
export function buildScriptDocument(
  timeline: ScarletTimeline,
  transcripts: Map<string, RawTranscript>,
  pauseThresholdSec = 0.75
): {
  paragraphs: ScriptParagraph[];
  words: ScriptWord[];
  cuts: CutSpan[];
  stats: {
    wordCount: number;
    fillerCount: number;
    longPauseCount: number;
    cutSpanCount: number;
  };
} {
  const flatByMedia = new Map<string, FlatSourceWord[]>();
  for (const [mediaId, tr] of transcripts.entries()) {
    flatByMedia.set(mediaId, flattenTranscript(tr));
  }

  // Collect audible media clips that have transcripts (prefer audio track clips over camera audio)
  interface TaggedClip {
    trackId: string;
    trackKind: "audio" | "video";
    clip: ScarletClip;
    timelineEnd: number;
  }

  const audioClips: TaggedClip[] = [];
  const videoClips: TaggedClip[] = [];

  for (const track of timeline.tracks ?? []) {
    if (track.kind === "caption" || track.muted || track.hidden) continue;
    for (const clip of track.clips ?? []) {
      if (
        clip.kind !== "media" ||
        !clip.enabled ||
        clip.freezeFrame ||
        !clip.mediaId ||
        !flatByMedia.has(clip.mediaId)
      ) {
        continue;
      }
      const vol = typeof clip.volume === "number" ? clip.volume : 1;
      if (vol <= 0) continue;
      const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
      const timelineEnd = clip.timelineIn + Math.max(0, (clip.sourceOut - clip.sourceIn) / speed);
      const tagged: TaggedClip = {
        trackId: track.id,
        trackKind: track.kind === "audio" ? "audio" : "video",
        clip,
        timelineEnd,
      };
      if (track.kind === "audio") audioClips.push(tagged);
      else videoClips.push(tagged);
    }
  }

  // Fallback: if all clips are muted (unlikely), include video clips that have transcripts
  const primaryClips =
    audioClips.length > 0
      ? [...audioClips, ...videoClips.filter((vc) => !audioClips.some((ac) => ac.clip.timelineIn < vc.timelineEnd && ac.timelineEnd > vc.clip.timelineIn))]
      : videoClips;

  primaryClips.sort((a, b) => a.clip.timelineIn - b.clip.timelineIn);

  const rawWords: Omit<ScriptWord, "docIndex" | "id">[] = [];
  const cuts: CutSpan[] = [];

  for (let ci = 0; ci < primaryClips.length; ci++) {
    const entry = primaryClips[ci]!;
    const { clip, trackId } = entry;
    const mediaId = clip.mediaId!;
    const flat = flatByMedia.get(mediaId) ?? [];

    // Detect cut span between previous clip and this clip if same mediaId and source jumped forward
    if (ci > 0) {
      const prev = primaryClips[ci - 1]!;
      if (
        prev.clip.mediaId === mediaId &&
        Math.abs(clip.timelineIn - prev.timelineEnd) < 0.15 &&
        clip.sourceIn - prev.clip.sourceOut > 0.08
      ) {
        const cutSourceStart = prev.clip.sourceOut;
        const cutSourceEnd = clip.sourceIn;
        const removedWords = flat
          .filter((w) => {
            const mid = (w.start + w.end) / 2;
            return mid >= cutSourceStart && mid < cutSourceEnd;
          })
          .map((w) => w.text);
        if (removedWords.length > 0 || cutSourceEnd - cutSourceStart >= 0.4) {
          cuts.push({
            id: `cut_${ci}_${Math.round(clip.timelineIn * 1000)}`,
            joinAt: round3(clip.timelineIn),
            mediaId,
            sourceStart: round3(cutSourceStart),
            sourceEnd: round3(cutSourceEnd),
            duration: round3(cutSourceEnd - cutSourceStart),
            words: removedWords,
            text:
              removedWords.length > 0
                ? removedWords.join(" ")
                : `[${(cutSourceEnd - cutSourceStart).toFixed(1)}s pause cut]`,
          });
        }
      }
    }

    // Collect kept words in this clip
    for (const w of flat) {
      const mid = (w.start + w.end) / 2;
      if (mid < clip.sourceIn || mid >= clip.sourceOut) continue;
      const tStart = sourceToTimeline(clip, Math.max(clip.sourceIn, w.start));
      const tEnd = sourceToTimeline(clip, Math.min(clip.sourceOut, Math.max(w.start + 0.02, w.end)));
      rawWords.push({
        sourceWordIndex: w.sourceWordIndex,
        mediaId,
        clipId: clip.id,
        trackId,
        text: w.text,
        start: round3(Math.min(tStart, tEnd)),
        end: round3(Math.max(tStart, tEnd)),
        sourceStart: round3(w.start),
        sourceEnd: round3(w.end),
        speaker: w.speaker,
        isFiller: isSingleWordFiller(w.text),
      });
    }
  }

  rawWords.sort((a, b) => a.start - b.start);

  // Deduplicate simultaneous words (e.g. dual-mic overlap)
  const deduped: ScriptWord[] = [];
  for (const w of rawWords) {
    const prev = deduped[deduped.length - 1];
    if (prev && Math.abs(prev.start - w.start) < 0.03 && cleanWord(prev.text) === cleanWord(w.text)) {
      continue;
    }
    const docIndex = deduped.length;
    deduped.push({
      ...w,
      docIndex,
      id: `w_${docIndex}_${w.mediaId}_${w.sourceWordIndex}`,
    });
  }

  // Also mark two-word conversational fillers ("you know", "i mean")
  for (let i = 0; i < deduped.length - 1; i++) {
    const a = cleanWord(deduped[i]!.text);
    const b = cleanWord(deduped[i + 1]!.text);
    const gap = deduped[i + 1]!.start - deduped[i]!.end;
    if (gap < 0.35 && ((a === "you" && b === "know") || (a === "i" && b === "mean"))) {
      deduped[i]!.isFiller = true;
      deduped[i + 1]!.isFiller = true;
    }
  }

  // Compute pauseAfter for each word
  let longPauseCount = 0;
  for (let i = 0; i < deduped.length - 1; i++) {
    const curr = deduped[i]!;
    const next = deduped[i + 1]!;
    const gap = round3(next.start - curr.end);
    if (gap >= 0.25) {
      curr.pauseAfter = gap;
      if (gap >= pauseThresholdSec) longPauseCount++;
    }
  }

  // Interleave words, cuts, and pauses into natural paragraph blocks
  const cutsByJoin = [...cuts].sort((a, b) => a.joinAt - b.joinAt);
  let cutCursor = 0;

  const paragraphs: ScriptParagraph[] = [];
  let currentTokens: ParagraphToken[] = [];
  let currentSpeaker: string | undefined;
  let currentStart = 0;
  let currentEnd = 0;
  let currentWordCount = 0;

  const flushParagraph = () => {
    if (currentTokens.length === 0) return;
    paragraphs.push({
      id: `p_${paragraphs.length}`,
      index: paragraphs.length,
      speaker: currentSpeaker,
      start: round3(currentStart),
      end: round3(currentEnd),
      wordCount: currentWordCount,
      tokens: currentTokens,
    });
    currentTokens = [];
    currentWordCount = 0;
  };

  for (let i = 0; i < deduped.length; i++) {
    const word = deduped[i]!;
    const prevWord = i > 0 ? deduped[i - 1] : undefined;

    // Attach any cuts that sit at or before this word's start
    const pendingCuts: CutSpan[] = [];
    while (cutCursor < cutsByJoin.length && cutsByJoin[cutCursor]!.joinAt <= word.start + 0.06) {
      pendingCuts.push(cutsByJoin[cutCursor]!);
      cutCursor++;
    }

    const gapFromPrev = prevWord ? word.start - prevWord.end : 0;
    const prevEndedSentence = prevWord ? /[.?!]["”’)]*$/.test(prevWord.text) : false;
    const speakerChanged = Boolean(prevWord && word.speaker && prevWord.speaker && word.speaker !== prevWord.speaker);

    // Decide paragraph break BEFORE this word
    const shouldBreak =
      currentWordCount > 0 &&
      (speakerChanged ||
        gapFromPrev >= 1.9 ||
        (prevEndedSentence && currentWordCount >= 42) ||
        (prevEndedSentence && gapFromPrev >= 0.95 && currentWordCount >= 18) ||
        currentWordCount >= 85);

    if (shouldBreak) {
      flushParagraph();
    } else if (prevWord && gapFromPrev >= pauseThresholdSec && pendingCuts.length === 0) {
      currentTokens.push({
        kind: "pause",
        id: `pause_${prevWord.docIndex}`,
        afterWord: prevWord,
        start: prevWord.end,
        end: word.start,
        duration: round3(gapFromPrev),
      });
    }

    if (currentTokens.length === 0) {
      currentStart = word.start;
      currentSpeaker = word.speaker;
    }

    for (const c of pendingCuts) {
      currentTokens.push({ kind: "cut", cut: c });
    }

    currentTokens.push({ kind: "word", word });
    currentEnd = word.end;
    currentWordCount++;
  }

  // Append any trailing cuts
  while (cutCursor < cutsByJoin.length) {
    currentTokens.push({ kind: "cut", cut: cutsByJoin[cutCursor]! });
    cutCursor++;
  }
  flushParagraph();

  return {
    paragraphs,
    words: deduped,
    cuts,
    stats: {
      wordCount: deduped.length,
      fillerCount: deduped.filter((w) => w.isFiller).length,
      longPauseCount,
      cutSpanCount: cuts.length,
    },
  };
}

export interface ScarletProjectSummary {
  id: string;
  name: string;
  head?: string;
  mediaCount?: number;
  updatedAt?: string;
  branch?: string;
}

export interface ScarletMediaItem {
  id: string;
  projectId: string;
  name: string;
  kind: "video" | "audio" | "image" | "graphic";
  duration: number;
  width?: number;
  height?: number;
  fps?: number;
  hasAudio?: boolean;
  transcriptId?: string;
  missing?: boolean;
  status?: string;
  createdAt?: string;
}

export interface ScarletClip {
  id: string;
  kind: "media" | "caption" | "color";
  mediaId?: string;
  timelineIn: number;
  timelineOut?: number;
  sourceIn: number;
  sourceOut: number;
  speed: number;
  enabled: boolean;
  volume?: number;
  opacity?: number;
  freezeFrame?: boolean;
  label?: string;
  [key: string]: unknown;
}

export interface ScarletTrack {
  id: string;
  kind: "video" | "audio" | "caption";
  name?: string;
  muted?: boolean;
  hidden?: boolean;
  clips: ScarletClip[];
  [key: string]: unknown;
}

export interface ScarletTimeline {
  version: string;
  parent?: string | null;
  projectId: string;
  name?: string;
  tracks: ScarletTrack[];
  markers?: unknown[];
  background?: string;
  audioEffects?: unknown[];
  createdAt?: string;
  [key: string]: unknown;
}

export interface ScarletVersionEntry {
  version: string;
  parent?: string | null;
  description?: string;
  author?: { type?: string; id?: string; name?: string } | string;
  changeId?: string;
  duration?: number;
  isHead?: boolean;
  revertsVersion?: string;
  createdAt?: string;
}

export interface ScriptWord {
  id: string;
  /** Index in the document's kept words list (0..N-1). */
  docIndex: number;
  /** Word index in the source recording's flattened transcript (for Scarlet dialogue_apply_cuts). */
  sourceWordIndex: number;
  mediaId: string;
  clipId: string;
  trackId: string;
  text: string;
  /** Edited timeline seconds. */
  start: number;
  end: number;
  /** Original media source seconds. */
  sourceStart: number;
  sourceEnd: number;
  speaker?: string;
  isFiller: boolean;
  /** Pause duration in seconds immediately after this word on the timeline. */
  pauseAfter?: number;
}

export interface CutSpan {
  id: string;
  /** Timeline position where the cut join sits (for Scarlet restoreCut `at`). */
  joinAt: number;
  mediaId: string;
  sourceStart: number;
  sourceEnd: number;
  duration: number;
  words: string[];
  text: string;
}

export type ParagraphToken =
  | { kind: "word"; word: ScriptWord }
  | { kind: "cut"; cut: CutSpan }
  | { kind: "pause"; id: string; afterWord: ScriptWord; start: number; end: number; duration: number };

export interface ScriptParagraph {
  id: string;
  index: number;
  speaker?: string;
  start: number;
  end: number;
  wordCount: number;
  tokens: ParagraphToken[];
}

export interface WorkspacePayload {
  connected: boolean;
  scarletUrl: string;
  project: ScarletProjectSummary;
  projects: ScarletProjectSummary[];
  timeline: ScarletTimeline;
  duration: number;
  media: ScarletMediaItem[];
  versions: ScarletVersionEntry[];
  paragraphs: ScriptParagraph[];
  words: ScriptWord[];
  cuts: CutSpan[];
  stats: {
    wordCount: number;
    fillerCount: number;
    longPauseCount: number;
    cutSpanCount: number;
  };
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Play,
  RotateCcw,
  Scissors,
  Search,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import type { CutSpan, ScriptParagraph, ScriptWord } from "../../shared/types";
import { formatDurationCompact, formatTime } from "../lib/format";

interface TranscriptEditorProps {
  paragraphs: ScriptParagraph[];
  words: ScriptWord[];
  cuts: CutSpan[];
  currentTime: number;
  playing: boolean;
  busy: boolean;
  pauseThreshold: number;
  onPauseThresholdChange: (sec: number) => void;
  onSeek: (time: number, play?: boolean) => void;
  onCutWords: (selectedWords: ScriptWord[]) => Promise<void>;
  onCutAllFillers: (fillerWords: ScriptWord[]) => Promise<void>;
  onTrimPause: (afterWord: ScriptWord, start: number, end: number, leave: number) => Promise<void>;
  onTrimAllPauses: (
    pauses: Array<{ afterWord: ScriptWord; start: number; end: number; duration: number }>,
    leave: number
  ) => Promise<void>;
  onRestoreCut: (cut: CutSpan) => Promise<void>;
  onReorderParagraph: (fromIndex: number, toIndex: number) => Promise<void>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}

export function TranscriptEditor({
  paragraphs,
  words,
  cuts,
  currentTime,
  playing,
  busy,
  pauseThreshold,
  onPauseThresholdChange,
  onSeek,
  onCutWords,
  onCutAllFillers,
  onTrimPause,
  onTrimAllPauses,
  onRestoreCut,
  onReorderParagraph,
  searchInputRef,
}: TranscriptEditorProps) {
  const [selection, setSelection] = useState<{ from: number; to: number } | null>(null);
  const [showCuts, setShowCuts] = useState(true);
  const [highlightFillers, setHighlightFillers] = useState(true);
  const [search, setSearch] = useState("");
  const [matchIdx, setMatchIdx] = useState(0);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const draggingSelectionRef = useRef(false);
  const anchorRef = useRef<number | null>(null);
  const movedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const userScrolledAtRef = useRef(0);

  // Clear selection when transcript changes significantly (e.g. after a cut)
  useEffect(() => {
    setSelection(null);
  }, [words.length]);

  // Active word index for playhead highlighting
  const currentWordIndex = useMemo(() => {
    if (!words.length) return -1;
    let lo = 0;
    let hi = words.length - 1;
    let best = -1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const w = words[mid]!;
      if (w.start <= currentTime + 0.03) {
        best = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    if (best >= 0 && currentTime <= words[best]!.end + 0.35) {
      return best;
    }
    return best;
  }, [words, currentTime]);

  // Smooth auto-scroll to active word during playback
  useEffect(() => {
    if (!playing || currentWordIndex < 0) return;
    if (Date.now() - userScrolledAtRef.current < 2500) return;
    const container = scrollRef.current;
    if (!container) return;
    const node = container.querySelector<HTMLElement>(`[data-doc-idx="${currentWordIndex}"]`);
    if (!node) return;
    const cRect = container.getBoundingClientRect();
    const nRect = node.getBoundingClientRect();
    if (nRect.top < cRect.top + 80 || nRect.bottom > cRect.bottom - 80) {
      node.scrollIntoView({ block: "center", behavior: "smooth" });
    }
  }, [currentWordIndex, playing]);

  // Search matches
  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    const tokens = q.split(/\s+/).filter(Boolean);
    const hits: Array<{ start: number; end: number }> = [];
    for (let i = 0; i <= words.length - tokens.length; i++) {
      let ok = true;
      for (let j = 0; j < tokens.length; j++) {
        if (!words[i + j]!.text.toLowerCase().includes(tokens[j]!)) {
          ok = false;
          break;
        }
      }
      if (ok) hits.push({ start: i, end: i + tokens.length - 1 });
    }
    return hits;
  }, [search, words]);

  const activeMatch = matches.length ? matches[Math.min(matchIdx, matches.length - 1)] : null;

  const matchSet = useMemo(() => {
    const set = new Set<number>();
    for (const m of matches) {
      for (let i = m.start; i <= m.end; i++) set.add(i);
    }
    return set;
  }, [matches]);

  const jumpToMatch = useCallback(
    (nextIdx: number) => {
      if (!matches.length) return;
      const wrapped = ((nextIdx % matches.length) + matches.length) % matches.length;
      setMatchIdx(wrapped);
      const hit = matches[wrapped]!;
      const node = scrollRef.current?.querySelector<HTMLElement>(`[data-doc-idx="${hit.start}"]`);
      node?.scrollIntoView({ block: "center", behavior: "smooth" });
      const w = words[hit.start];
      if (w) onSeek(w.start, false);
    },
    [matches, words, onSeek]
  );

  // Fillers and long pauses summary
  const fillerWords = useMemo(() => words.filter((w) => w.isFiller), [words]);
  const longPauses = useMemo(() => {
    const out: Array<{ afterWord: ScriptWord; start: number; end: number; duration: number }> = [];
    for (let i = 0; i < words.length - 1; i++) {
      const curr = words[i]!;
      const next = words[i + 1]!;
      const gap = next.start - curr.end;
      if (gap >= pauseThreshold) {
        out.push({ afterWord: curr, start: curr.end, end: next.start, duration: gap });
      }
    }
    return out;
  }, [words, pauseThreshold]);

  // Selection range helpers
  const selStart = selection ? Math.min(selection.from, selection.to) : -1;
  const selEnd = selection ? Math.max(selection.from, selection.to) : -1;
  const selectedWords = useMemo(() => {
    if (selStart < 0 || selEnd < selStart) return [];
    return words.slice(selStart, selEnd + 1);
  }, [words, selStart, selEnd]);

  const handleCutSelected = useCallback(async () => {
    if (!selectedWords.length || busy) return;
    await onCutWords(selectedWords);
    setSelection(null);
  }, [selectedWords, busy, onCutWords]);

  // Keyboard shortcuts for Descript-style Delete/Backspace & Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");
      if (inInput) return;

      if ((e.key === "Backspace" || e.key === "Delete") && selectedWords.length > 0) {
        e.preventDefault();
        void handleCutSelected();
      } else if (e.key === "Escape" && selection) {
        e.preventDefault();
        setSelection(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedWords, selection, handleCutSelected]);

  useEffect(() => {
    const endDrag = () => {
      draggingSelectionRef.current = false;
    };
    window.addEventListener("mouseup", endDrag);
    return () => window.removeEventListener("mouseup", endDrag);
  }, []);

  const handleWordMouseDown = (docIndex: number, shiftKey: boolean) => {
    if (shiftKey && anchorRef.current !== null) {
      setSelection({ from: anchorRef.current, to: docIndex });
      movedRef.current = true;
      return;
    }
    anchorRef.current = docIndex;
    draggingSelectionRef.current = true;
    movedRef.current = false;
  };

  const handleWordMouseEnter = (docIndex: number) => {
    if (!draggingSelectionRef.current || anchorRef.current === null) return;
    if (docIndex !== anchorRef.current || movedRef.current) {
      movedRef.current = true;
      setSelection({ from: anchorRef.current, to: docIndex });
    }
  };

  const handleWordClick = (word: ScriptWord, shiftKey: boolean) => {
    if (shiftKey || movedRef.current) return;
    setSelection(null);
    onSeek(word.start, false);
  };

  const handleWordDoubleClick = (word: ScriptWord) => {
    anchorRef.current = word.docIndex;
    setSelection({ from: word.docIndex, to: word.docIndex });
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#0d0e11]">
      {/* Smart Cleanup & Search Toolbar */}
      <div className="px-5 py-2.5 border-b border-[#1e212b] bg-[#111318] flex flex-wrap items-center gap-2.5">
        {/* Search */}
        <div className="relative flex items-center bg-[#181b23] border border-[#262a36] rounded-lg px-2.5 py-1.5 min-w-[210px] flex-1 max-w-xs focus-within:border-rose-500/60">
          <Search className="w-3.5 h-3.5 text-zinc-500 mr-2 shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setMatchIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                jumpToMatch(matchIdx + (e.shiftKey ? -1 : 1));
              } else if (e.key === "Escape") {
                setSearch("");
                e.currentTarget.blur();
              }
            }}
            placeholder="Search script… (⌘F)"
            className="bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none w-full"
          />
          {search && (
            <div className="flex items-center gap-1 ml-1 shrink-0">
              <span className="text-[11px] font-mono text-zinc-400">
                {matches.length ? `${Math.min(matchIdx + 1, matches.length)}/${matches.length}` : "0"}
              </span>
              {matches.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => jumpToMatch(matchIdx - 1)}
                    className="p-0.5 text-zinc-400 hover:text-white"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToMatch(matchIdx + 1)}
                    className="p-0.5 text-zinc-400 hover:text-white"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setSearch("")}
                className="p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Toggle inline struck-through cuts */}
        <button
          type="button"
          onClick={() => setShowCuts((v) => !v)}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition-colors ${
            showCuts
              ? "bg-[#1b1e28] border-[#2e3344] text-zinc-200"
              : "bg-transparent border-[#222530] text-zinc-500 hover:text-zinc-300"
          }`}
          title="Toggle struck-through cut words inline"
        >
          {showCuts ? <Eye className="w-3.5 h-3.5 text-rose-400" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>Cuts ({cuts.length})</span>
        </button>

        {/* Filler word highlight + 1-click remove */}
        <div className="flex items-center rounded-lg border border-amber-500/30 bg-amber-500/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setHighlightFillers((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-medium flex items-center gap-1.5 transition-colors ${
              highlightFillers ? "text-amber-300" : "text-zinc-400"
            }`}
            title="Toggle filler word highlighting"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{fillerWords.length} fillers</span>
          </button>
          {fillerWords.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onCutAllFillers(fillerWords)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border-l border-amber-500/30 disabled:opacity-50 transition-colors"
              title="Cut all detected filler words in Scarlet"
            >
              Cut all
            </button>
          )}
        </div>

        {/* Long pauses threshold + 1-click trim */}
        <div className="flex items-center rounded-lg border border-sky-500/30 bg-sky-500/10 overflow-hidden">
          <div className="px-2.5 py-1.5 text-xs font-medium text-sky-300 flex items-center gap-1.5">
            <Timer className="w-3.5 h-3.5" />
            <span>{longPauses.length} pauses ≥</span>
            <select
              value={pauseThreshold}
              onChange={(e) => onPauseThresholdChange(Number(e.target.value))}
              className="bg-[#151822] text-sky-200 rounded px-1 py-0.5 text-[11px] font-mono outline-none border border-sky-500/30 cursor-pointer"
            >
              <option value={0.5}>0.5s</option>
              <option value={0.75}>0.75s</option>
              <option value={1.0}>1.0s</option>
              <option value={1.5}>1.5s</option>
              <option value={2.0}>2.0s</option>
            </select>
          </div>
          {longPauses.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onTrimAllPauses(longPauses, 0.35)}
              className="px-2.5 py-1.5 text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 border-l border-sky-500/30 disabled:opacity-50 transition-colors"
              title="Shorten all long pauses to 0.35s in Scarlet"
            >
              Trim to 0.35s
            </button>
          )}
        </div>
      </div>

      {/* Floating Selection Action Bar */}
      {selectedWords.length > 0 && (
        <div className="px-5 py-2 bg-rose-950/50 border-b border-rose-500/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded-full bg-rose-500/25 text-rose-200 text-xs font-semibold shrink-0">
              {selectedWords.length} {selectedWords.length === 1 ? "word" : "words"}
            </span>
            <span className="text-xs font-mono text-rose-300/80 shrink-0">
              {formatTime(selectedWords[0]!.start)} – {formatTime(selectedWords[selectedWords.length - 1]!.end)} (
              {formatDurationCompact(
                Math.max(0.05, selectedWords[selectedWords.length - 1]!.end - selectedWords[0]!.start)
              )}
              )
            </span>
            <span className="text-xs text-zinc-300 truncate italic">
              “{selectedWords.map((w) => w.text).join(" ")}”
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSeek(selectedWords[0]!.start, true)}
              className="px-2.5 py-1 rounded-lg bg-[#1c1f2b] hover:bg-[#262a3a] text-zinc-200 text-xs flex items-center gap-1 transition-colors"
            >
              <Play className="w-3 h-3" />
              Play
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCutSelected()}
              className="px-3 py-1 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50 transition-colors shadow"
            >
              <Scissors className="w-3.5 h-3.5" />
              Cut in Scarlet (⌫)
            </button>
            <button
              type="button"
              onClick={() => setSelection(null)}
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
              title="Clear selection (Esc)"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Scrollable Descript Script Document */}
      <div
        ref={scrollRef}
        onScroll={() => {
          userScrolledAtRef.current = Date.now();
        }}
        className="flex-1 overflow-y-auto px-6 py-6 space-y-3 select-none"
      >
        {paragraphs.length === 0 ? (
          <div className="text-center py-20 text-zinc-500 text-sm">
            No transcribed dialogue words found on this timeline yet.
          </div>
        ) : (
          paragraphs.map((para) => {
            const isDragTarget = dragOver === para.index && dragFrom !== null && dragFrom !== para.index;
            return (
              <div
                key={para.id}
                draggable={!busy}
                onDragStart={(e) => {
                  // Only start paragraph drag when initiated from the drag handle or paragraph header
                  const handle = (e.target as HTMLElement).closest("[data-drag-handle]");
                  if (!handle && e.target !== e.currentTarget) {
                    e.preventDefault();
                    return;
                  }
                  setDragFrom(para.index);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", String(para.index));
                }}
                onDragOver={(e) => {
                  if (dragFrom === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOver !== para.index) setDragOver(para.index);
                }}
                onDragLeave={() => {
                  if (dragOver === para.index) setDragOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragFrom;
                  setDragFrom(null);
                  setDragOver(null);
                  if (from !== null && from !== para.index && !busy) {
                    void onReorderParagraph(from, para.index);
                  }
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDragOver(null);
                }}
                className={`group/para relative flex gap-3 rounded-xl px-3.5 py-3 border transition-all ${
                  isDragTarget
                    ? "border-rose-500 bg-rose-500/10 ring-1 ring-rose-500/40"
                    : dragFrom === para.index
                      ? "opacity-40 border-[#2b3040] bg-[#141720]"
                      : "border-transparent hover:border-[#222634] hover:bg-[#13151c]"
                }`}
              >
                {/* Left Gutter: Drag Handle + Timestamp + Speaker */}
                <div className="w-20 shrink-0 flex flex-col items-end pt-1 gap-1">
                  <div className="flex items-center gap-1">
                    <span
                      data-drag-handle="true"
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDragFrom(para.index);
                        e.dataTransfer.effectAllowed = "move";
                        e.dataTransfer.setData("text/plain", String(para.index));
                      }}
                      title="Drag to reorder this paragraph in Scarlet's timeline"
                      className="cursor-grab active:cursor-grabbing text-zinc-600 hover:text-zinc-300 opacity-40 group-hover/para:opacity-100 transition-opacity p-0.5 rounded"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <button
                      type="button"
                      onClick={() => onSeek(para.start, true)}
                      className="text-[11px] font-mono tabular-nums text-zinc-500 hover:text-rose-400 transition-colors"
                      title={`Jump to ${formatTime(para.start)}`}
                    >
                      {formatTime(para.start)}
                    </button>
                  </div>
                  {para.speaker && (
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#1d202b] text-zinc-400 truncate max-w-full">
                      {para.speaker}
                    </span>
                  )}
                </div>

                {/* Flowing Descript Text */}
                <div className="flex-1 text-[16px] leading-[1.85] text-zinc-100 font-normal tracking-[-0.005em]">
                  {para.tokens.map((tok, ti) => {
                    if (tok.kind === "word") {
                      const w = tok.word;
                      const isCurrent = w.docIndex === currentWordIndex;
                      const isSelected = selStart >= 0 && w.docIndex >= selStart && w.docIndex <= selEnd;
                      const isCurrentMatch =
                        activeMatch !== null &&
                        w.docIndex >= activeMatch.start &&
                        w.docIndex <= activeMatch.end;
                      const isMatch = !isCurrentMatch && matchSet.has(w.docIndex);
                      const showFillerStyle = highlightFillers && w.isFiller && !isCurrent && !isSelected;

                      return (
                        <span key={w.id}>
                          {ti > 0 && " "}
                          <span
                            data-doc-idx={w.docIndex}
                            data-current={isCurrent ? "true" : undefined}
                            data-selected={isSelected ? "true" : undefined}
                            data-match={isCurrentMatch ? "current" : isMatch ? "true" : undefined}
                            onMouseDown={(e) => {
                              if (e.button !== 0) return;
                              e.preventDefault();
                              handleWordMouseDown(w.docIndex, e.shiftKey);
                            }}
                            onMouseEnter={() => handleWordMouseEnter(w.docIndex)}
                            onClick={(e) => handleWordClick(w, e.shiftKey)}
                            onDoubleClick={() => handleWordDoubleClick(w)}
                            title={`${formatTime(w.start, true)} · Click to seek, drag or double-click to select${
                              w.isFiller ? " · Filler word" : ""
                            }`}
                            className={`word-chip inline rounded px-0.5 py-0.5 cursor-pointer hover:bg-white/10 ${
                              showFillerStyle
                                ? "underline decoration-amber-400/90 decoration-2 underline-offset-4 text-amber-200 bg-amber-500/10"
                                : ""
                            }`}
                          >
                            {w.text}
                          </span>
                        </span>
                      );
                    }

                    if (tok.kind === "pause") {
                      return (
                        <span key={tok.id} className="inline-flex items-center mx-1.5 align-middle">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onTrimPause(tok.afterWord, tok.start, tok.end, 0.35)}
                            title={`Long pause (${tok.duration.toFixed(1)}s) — click to trim to 0.35s in Scarlet`}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-mono bg-sky-500/15 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 transition-colors disabled:opacity-50"
                          >
                            <Timer className="w-3 h-3" />
                            <span>{tok.duration.toFixed(1)}s</span>
                          </button>
                        </span>
                      );
                    }

                    // Inline struck-through cut span with 1-click Restore
                    if (!showCuts) return null;
                    const c = tok.cut;
                    return (
                      <span
                        key={c.id}
                        className="inline-flex items-baseline gap-1 mx-1 px-1.5 py-0.5 rounded bg-zinc-800/70 border border-zinc-700/60 align-baseline group/cut"
                        title={`Cut at ${formatTime(c.joinAt, true)} (${c.duration.toFixed(1)}s removed) — click Restore to put back in Scarlet`}
                      >
                        <span className="line-through text-zinc-500 text-[13.5px] decoration-zinc-500/80">
                          {c.text.length > 90 ? `${c.text.slice(0, 90)}…` : c.text}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onRestoreCut(c)}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-2.5 h-2.5" />
                          Restore
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Play,
  RotateCcw,
  Scissors,
  Search,
  SlidersHorizontal,
  Sparkles,
  Timer,
  X,
} from "lucide-react";
import type { CutSpan, ScriptParagraph, ScriptWord } from "../../shared/types";
import { BasecoatSelect } from "@/lib/basecoat";
import { formatDurationCompact, formatTime } from "@/lib/format";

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

const PAUSE_OPTIONS = [
  { value: "0.5", label: "Pauses ≥ 0.5s" },
  { value: "0.75", label: "Pauses ≥ 0.75s" },
  { value: "1", label: "Pauses ≥ 1.0s" },
  { value: "1.5", label: "Pauses ≥ 1.5s" },
  { value: "2", label: "Pauses ≥ 2.0s" },
];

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
  const [isDraggingText, setIsDraggingText] = useState(false);

  const draggingSelectionRef = useRef(false);
  const anchorRef = useRef<number | null>(null);
  const movedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const userScrolledAtRef = useRef(0);

  useEffect(() => {
    setSelection(null);
  }, [words.length]);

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
    return best;
  }, [words, currentTime]);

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

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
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
      setIsDraggingText(false);
    };
    window.addEventListener("mouseup", endDrag);
    return () => window.removeEventListener("mouseup", endDrag);
  }, []);

  /** Find nearest word docIndex inside a paragraph when pointer lands on whitespace between words or at line edges. */
  const findNearestWordInContainer = (container: HTMLElement, clientX: number, clientY: number): number | null => {
    const nodes = container.querySelectorAll<HTMLElement>("[data-doc-idx]");
    let bestIdx: number | null = null;
    let bestScore = Infinity;
    for (const node of nodes) {
      const r = node.getBoundingClientRect();
      const dy = clientY < r.top ? r.top - clientY : clientY > r.bottom ? clientY - r.bottom : 0;
      const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      // Strongly prefer words on the same line
      const score = dy * 20 + dx;
      if (score < bestScore) {
        bestScore = score;
        bestIdx = Number(node.dataset.docIdx);
      }
    }
    return bestIdx;
  };

  const handleWordMouseDown = (docIndex: number, shiftKey: boolean) => {
    if (shiftKey && anchorRef.current !== null) {
      setSelection({ from: anchorRef.current, to: docIndex });
      movedRef.current = true;
      return;
    }
    anchorRef.current = docIndex;
    draggingSelectionRef.current = true;
    setIsDraggingText(true);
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
    <div className="flex h-full min-h-0 flex-col bg-background">
      {/* Sub-toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border px-4">
        {/* Search Input */}
        <div className="relative flex w-full max-w-xs items-center">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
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
            placeholder="Find in script…"
            className="input h-8 w-full pl-8 pr-20 text-xs"
          />
          {search ? (
            <div className="absolute right-1 flex items-center gap-0.5">
              <span className="px-1 font-mono text-[11px] tabular-nums text-muted-foreground">
                {matches.length ? `${Math.min(matchIdx + 1, matches.length)}/${matches.length}` : "0"}
              </span>
              {matches.length > 1 && (
                <>
                  <button
                    type="button"
                    className="btn"
                    data-variant="ghost"
                    data-size="icon-xs"
                    onClick={() => jumpToMatch(matchIdx - 1)}
                    aria-label="Previous match"
                  >
                    <ChevronUp className="size-3" />
                  </button>
                  <button
                    type="button"
                    className="btn"
                    data-variant="ghost"
                    data-size="icon-xs"
                    onClick={() => jumpToMatch(matchIdx + 1)}
                    aria-label="Next match"
                  >
                    <ChevronDown className="size-3" />
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn"
                data-variant="ghost"
                data-size="icon-xs"
                onClick={() => setSearch("")}
                aria-label="Clear search"
              >
                <X className="size-3" />
              </button>
            </div>
          ) : (
            <kbd className="kbd pointer-events-none absolute right-2 text-[10px]">⌘F</kbd>
          )}
        </div>

        {/* Right Controls: Cuts toggle + Basecoat Select + Basecoat DropdownMenu */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn text-xs"
            data-variant={showCuts ? "secondary" : "outline"}
            data-size="sm"
            onClick={() => setShowCuts((v) => !v)}
          >
            {showCuts ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
            <span>Cuts</span>
            <span className="badge font-mono text-[10px]" data-variant="outline">
              {cuts.length}
            </span>
          </button>

          <BasecoatSelect
            value={String(pauseThreshold)}
            options={PAUSE_OPTIONS}
            onChange={(v) => onPauseThresholdChange(Number(v))}
            ariaLabel="Pause threshold"
            align="end"
            triggerClassName="w-[132px] text-xs"
          />

          <div id="cleanup-dropdown" className="dropdown-menu">
            <button
              type="button"
              id="cleanup-dropdown-trigger"
              className="btn text-xs"
              data-variant="outline"
              data-size="sm"
              aria-haspopup="menu"
              aria-controls="cleanup-dropdown-menu"
              aria-expanded="false"
              disabled={busy}
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Cleanup</span>
            </button>
            <div
              id="cleanup-dropdown-popover"
              data-popover=""
              data-align="end"
              aria-hidden="true"
              className="min-w-60"
            >
              <div role="menu" id="cleanup-dropdown-menu" aria-labelledby="cleanup-dropdown-trigger">
                <div role="group" aria-labelledby="cleanup-group-label">
                  <div role="heading" id="cleanup-group-label">
                    Batch actions in Scarlet
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy || fillerWords.length === 0}
                    onClick={() => void onCutAllFillers(fillerWords)}
                    className="w-full"
                  >
                    <Sparkles className="size-3.5" />
                    <span className="flex-1 text-left">Cut all filler words</span>
                    <span className="font-mono text-xs text-muted-foreground">{fillerWords.length}</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    disabled={busy || longPauses.length === 0}
                    onClick={() => void onTrimAllPauses(longPauses, 0.35)}
                    className="w-full"
                  >
                    <Timer className="size-3.5" />
                    <span className="flex-1 text-left">Trim pauses to 0.35s</span>
                    <span className="font-mono text-xs text-muted-foreground">{longPauses.length}</span>
                  </button>
                </div>
                <hr role="separator" />
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={highlightFillers}
                  onClick={() => setHighlightFillers((v) => !v)}
                  className="w-full"
                >
                  <Check className={`size-3.5 ${highlightFillers ? "opacity-100" : "opacity-0"}`} />
                  <span>Underline filler words</span>
                </button>
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={showCuts}
                  onClick={() => setShowCuts((v) => !v)}
                  className="w-full"
                >
                  <Check className={`size-3.5 ${showCuts ? "opacity-100" : "opacity-0"}`} />
                  <span>Show struck-through cuts</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Contextual Selection Action Bar */}
      {selectedWords.length > 0 && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-muted/50 px-4 py-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="badge shrink-0 font-mono text-[11px]" data-variant="secondary">
              {selectedWords.length} {selectedWords.length === 1 ? "word" : "words"}
            </span>
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {formatTime(selectedWords[0]!.start)} – {formatTime(selectedWords[selectedWords.length - 1]!.end)} (
              {formatDurationCompact(
                Math.max(0.05, selectedWords[selectedWords.length - 1]!.end - selectedWords[0]!.start)
              )}
              )
            </span>
            <span className="h-3.5 w-px bg-border" />
            <span className="truncate text-xs text-muted-foreground">
              “{selectedWords.map((w) => w.text).join(" ")}”
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              className="btn"
              data-variant="outline"
              data-size="xs"
              onClick={() => onSeek(selectedWords[0]!.start, true)}
            >
              <Play className="size-3" />
              <span>Play</span>
            </button>
            <button
              type="button"
              className="btn"
              data-variant="destructive"
              data-size="xs"
              disabled={busy}
              onClick={() => void handleCutSelected()}
            >
              <Scissors className="size-3" />
              <span>Cut</span>
              <kbd className="kbd ml-0.5 bg-white/15 text-white">⌫</kbd>
            </button>
            <button
              type="button"
              className="btn"
              data-variant="ghost"
              data-size="icon-xs"
              onClick={() => setSelection(null)}
              aria-label="Clear selection"
            >
              <X className="size-3" />
            </button>
          </div>
        </div>
      )}

      {/* Prose Reading Canvas */}
      <div
        ref={scrollRef}
        onScroll={() => {
          userScrolledAtRef.current = Date.now();
        }}
        className="flex-1 overflow-y-auto select-none"
      >
        <div className="mx-auto max-w-[74ch] px-6 py-8">
          {paragraphs.length === 0 ? (
            <div className="py-24 text-center">
              <p className="text-sm font-medium text-foreground">No transcribed dialogue on this timeline</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Transcribe a clip in Scarlet and it will appear here automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {paragraphs.map((para) => {
                const isDropTarget = dragOver === para.index && dragFrom !== null && dragFrom !== para.index;
                return (
                  <div
                    key={para.id}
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
                    className={`group/para relative flex gap-4 rounded-md px-2 py-1.5 transition-colors ${
                      isDropTarget
                        ? "border-t-2 border-foreground pt-2"
                        : dragFrom === para.index
                          ? "opacity-40"
                          : "hover:bg-muted/35"
                    }`}
                  >
                    {/* Quiet Left Margin */}
                    <div className="flex w-16 shrink-0 flex-col items-end gap-0.5 pt-1">
                      <div className="flex items-center gap-0.5">
                        <span
                          data-drag-handle="true"
                          data-tooltip="Drag to reorder section"
                          data-side="left"
                          draggable={!busy}
                          onDragStart={(e) => {
                            e.stopPropagation();
                            setDragFrom(para.index);
                            e.dataTransfer.effectAllowed = "move";
                            e.dataTransfer.setData("text/plain", String(para.index));
                          }}
                          onDragEnd={() => {
                            setDragFrom(null);
                            setDragOver(null);
                          }}
                          className="cursor-grab rounded p-0.5 text-muted-foreground/40 opacity-0 transition-opacity hover:text-foreground active:cursor-grabbing group-hover/para:opacity-100"
                        >
                          <GripVertical className="size-3.5" />
                        </span>
                        <button
                          type="button"
                          onClick={() => onSeek(para.start, true)}
                          className="font-mono text-[11px] tabular-nums text-muted-foreground transition-colors hover:text-foreground"
                        >
                          {formatTime(para.start)}
                        </button>
                      </div>
                      {para.speaker && (
                        <span className="max-w-full truncate text-[10px] text-muted-foreground/75">
                          {para.speaker}
                        </span>
                      )}
                    </div>

                    {/* Editable Transcript Body — behaves like continuous prose text */}
                    <p
                      className="flex-1 cursor-text text-[15px] leading-7 tracking-[-0.006em] text-foreground/95"
                      onMouseDown={(e) => {
                        if (e.button !== 0) return;
                        const target = e.target as HTMLElement;
                        if (target.closest("button")) return;
                        e.preventDefault();
                        const wordEl = target.closest<HTMLElement>("[data-doc-idx]");
                        const idx = wordEl
                          ? Number(wordEl.dataset.docIdx)
                          : findNearestWordInContainer(e.currentTarget, e.clientX, e.clientY);
                        if (idx !== null && !Number.isNaN(idx)) {
                          handleWordMouseDown(idx, e.shiftKey);
                        }
                      }}
                      onMouseMove={(e) => {
                        if (!draggingSelectionRef.current) return;
                        const target = e.target as HTMLElement;
                        const wordEl = target.closest<HTMLElement>("[data-doc-idx]");
                        const idx = wordEl
                          ? Number(wordEl.dataset.docIdx)
                          : findNearestWordInContainer(e.currentTarget, e.clientX, e.clientY);
                        if (idx !== null && !Number.isNaN(idx)) {
                          handleWordMouseEnter(idx);
                        }
                      }}
                    >
                      {para.tokens.map((tok, ti) => {
                        if (tok.kind === "word") {
                          const w = tok.word;
                          const prevTok = ti > 0 ? para.tokens[ti - 1] : null;
                          const isCurrent = w.docIndex === currentWordIndex;
                          const isSelected = selStart >= 0 && w.docIndex >= selStart && w.docIndex <= selEnd;
                          const prevSelected =
                            prevTok?.kind === "word" &&
                            selStart >= 0 &&
                            prevTok.word.docIndex >= selStart &&
                            prevTok.word.docIndex <= selEnd;
                          const spaceSelected = isSelected && prevSelected;
                          const isCurrentMatch =
                            activeMatch !== null &&
                            w.docIndex >= activeMatch.start &&
                            w.docIndex <= activeMatch.end;
                          const isMatch = !isCurrentMatch && matchSet.has(w.docIndex);
                          const showFillerStyle = highlightFillers && w.isFiller && !isCurrent && !isSelected;

                          return (
                            <span key={w.id}>
                              {ti > 0 && (
                                <span
                                  className="word-space py-0.5"
                                  data-selected={spaceSelected ? "true" : undefined}
                                >
                                  {" "}
                                </span>
                              )}
                              <span
                                data-doc-idx={w.docIndex}
                                data-current={isCurrent ? "true" : undefined}
                                data-selected={isSelected ? "true" : undefined}
                                data-selected-start={isSelected && w.docIndex === selStart ? "true" : undefined}
                                data-selected-end={isSelected && w.docIndex === selEnd ? "true" : undefined}
                                data-match={isCurrentMatch ? "current" : isMatch ? "true" : undefined}
                                onClick={(e) => handleWordClick(w, e.shiftKey)}
                                onDoubleClick={() => handleWordDoubleClick(w)}
                                className={`word-chip inline cursor-text py-0.5 ${
                                  !isDraggingText && !isSelected && !isCurrent
                                    ? "hover:underline hover:decoration-muted-foreground/35 hover:underline-offset-4"
                                    : ""
                                } ${
                                  showFillerStyle
                                    ? "underline decoration-muted-foreground/80 decoration-dotted decoration-2 underline-offset-4"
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
                            <button
                              key={tok.id}
                              type="button"
                              disabled={busy}
                              data-tooltip="Trim pause to 0.35s"
                              onClick={() => void onTrimPause(tok.afterWord, tok.start, tok.end, 0.35)}
                              className="mx-1 inline-flex items-center rounded border border-border bg-muted px-1.5 py-0 font-mono text-[11px] leading-5 tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                            >
                              {tok.duration.toFixed(1)}s
                            </button>
                          );
                        }

                        if (!showCuts) return null;
                        const c = tok.cut;
                        return (
                          <span
                            key={c.id}
                            className="mx-1 inline-flex items-baseline gap-1 rounded bg-muted/60 px-1.5 py-px align-baseline"
                          >
                            <span className="text-[13.5px] text-muted-foreground/75 line-through decoration-muted-foreground/60">
                              {c.text.length > 84 ? `${c.text.slice(0, 84)}…` : c.text}
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void onRestoreCut(c)}
                              className="inline-flex items-center gap-0.5 rounded px-1 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
                              title={`Restore cut at ${formatTime(c.joinAt, true)}`}
                            >
                              <RotateCcw className="size-2.5" />
                              <span>Restore</span>
                            </button>
                          </span>
                        );
                      })}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Redo2,
  RefreshCw,
  Undo2,
} from "lucide-react";
import type { CutSpan, ScriptWord, WorkspacePayload } from "../shared/types";
import { ThumbnailsGallery } from "./components/ThumbnailsGallery";
import { TranscriptEditor } from "./components/TranscriptEditor";
import { VideoPreview } from "./components/VideoPreview";
import { useTimelinePlayer } from "./hooks/useTimelinePlayer";
import { api } from "./lib/api";
import { formatTime } from "./lib/format";

interface Toast {
  id: number;
  kind: "ok" | "error";
  text: string;
}

export function App() {
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | undefined>(undefined);
  const [pauseThreshold, setPauseThreshold] = useState(0.75);
  const [activeTab, setActiveTab] = useState<"script" | "thumbnails">("script");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const headVersionRef = useRef<string | null>(null);

  const showToast = useCallback((kind: "ok" | "error", text: string) => {
    const id = Date.now();
    setToast({ id, kind, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 3500);
  }, []);

  const refresh = useCallback(
    async (projectId = selectedProjectId, threshold = pauseThreshold, silent = false) => {
      if (!silent) setLoading((prev) => prev || !workspace);
      try {
        const data = await api.workspace(projectId, threshold);
        setWorkspace(data);
        setSelectedProjectId(data.project.id);
        headVersionRef.current = data.timeline.version;
        setError(null);
      } catch (err) {
        setError((err as Error).message || "Could not connect to Scarlet Desktop.");
      } finally {
        setLoading(false);
      }
    },
    [selectedProjectId, pauseThreshold, workspace]
  );

  useEffect(() => {
    void refresh(selectedProjectId, pauseThreshold, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProjectId, pauseThreshold]);

  // Live poll Scarlet Desktop head every 2 seconds so edits in Scarlet show up here automatically
  useEffect(() => {
    if (!workspace?.project.id) return;
    const projectId = workspace.project.id;
    const timer = window.setInterval(async () => {
      if (busy) return;
      try {
        const { version } = await api.head(projectId);
        if (version && version !== headVersionRef.current) {
          headVersionRef.current = version;
          await refresh(projectId, pauseThreshold, true);
        }
      } catch {
        // Ignore transient polling failures
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [workspace?.project.id, busy, pauseThreshold, refresh]);

  const player = useTimelinePlayer(
    workspace?.timeline ?? null,
    workspace?.media ?? [],
    workspace?.duration ?? 0
  );

  const runMutation = useCallback(
    async (label: string, fn: () => Promise<string | void>, clearRedo = true) => {
      if (!workspace) return;
      setBusy(true);
      setBusyLabel(label);
      player.pause();
      try {
        const msg = await fn();
        if (clearRedo) setRedoStack([]);
        await refresh(workspace.project.id, pauseThreshold, true);
        showToast("ok", msg || `${label} synced to Scarlet`);
      } catch (err) {
        showToast("error", (err as Error).message || `${label} failed`);
      } finally {
        setBusy(false);
        setBusyLabel(null);
      }
    },
    [workspace, player, refresh, pauseThreshold, showToast]
  );

  // Undo (restore parent version in Scarlet) & Redo
  const parentVersion = useMemo(() => {
    if (!workspace) return null;
    if (workspace.timeline.parent) return workspace.timeline.parent;
    const idx = workspace.versions.findIndex((v) => v.version === workspace.timeline.version);
    if (idx >= 0 && idx + 1 < workspace.versions.length) {
      return workspace.versions[idx + 1]!.version;
    }
    return null;
  }, [workspace]);

  const handleUndo = useCallback(async () => {
    if (!workspace || !parentVersion || busy) return;
    const prevHead = workspace.timeline.version;
    await runMutation(
      "Undoing in Scarlet…",
      async () => {
        await api.restoreVersion({ projectId: workspace.project.id, version: parentVersion });
        setRedoStack((s) => [...s, prevHead]);
        return "Undid last edit in Scarlet";
      },
      false
    );
  }, [workspace, parentVersion, busy, runMutation]);

  const handleRedo = useCallback(async () => {
    if (!workspace || !redoStack.length || busy) return;
    const nextVersion = redoStack[redoStack.length - 1]!;
    await runMutation(
      "Redoing in Scarlet…",
      async () => {
        await api.restoreVersion({ projectId: workspace.project.id, version: nextVersion });
        setRedoStack((s) => s.slice(0, -1));
        return "Redid edit in Scarlet";
      },
      false
    );
  }, [workspace, redoStack, busy, runMutation]);

  // Global Studio Keyboard Shortcuts (Space, J/K/L, Cmd+Z, Cmd+Shift+Z, Cmd+F)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT");

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setActiveTab("script");
        window.setTimeout(() => searchInputRef.current?.focus(), 0);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !inInput) {
        e.preventDefault();
        if (e.shiftKey) void handleRedo();
        else void handleUndo();
        return;
      }

      if (inInput) return;

      if (e.key === " ") {
        e.preventDefault();
        player.togglePlay();
      } else if (e.key.toLowerCase() === "j") {
        e.preventDefault();
        player.stepBy(-5);
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        player.pause();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        player.stepBy(5);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [player, handleUndo, handleRedo]);

  // Actions wired to Scarlet MCP
  const handleCutWords = useCallback(
    async (selectedWords: ScriptWord[]) => {
      if (!workspace || !selectedWords.length) return;
      const first = selectedWords[0]!;
      const last = selectedWords[selectedWords.length - 1]!;
      const sameMedia = selectedWords.every((w) => w.mediaId === first.mediaId);
      const preview = selectedWords
        .slice(0, 6)
        .map((w) => w.text)
        .join(" ");
      const summary = `Cut "${preview}${selectedWords.length > 6 ? "…" : ""}"`;

      await runMutation("Cutting in Scarlet…", async () => {
        const res = await api.cutWords({
          projectId: workspace.project.id,
          version: workspace.timeline.version,
          mediaId: sameMedia ? first.mediaId : undefined,
          fromWord: sameMedia ? first.sourceWordIndex : undefined,
          toWord: sameMedia ? last.sourceWordIndex : undefined,
          start: Math.max(0, first.start - 0.02),
          end: last.end + 0.02,
          kind: selectedWords.every((w) => w.isFiller) ? "filler" : "retake",
          summary,
        });
        return `${summary} (${res.tool})`;
      });
    },
    [workspace, runMutation]
  );

  const handleCutAllFillers = useCallback(
    async (fillerWords: ScriptWord[]) => {
      if (!workspace || !fillerWords.length) return;
      // Group adjacent filler words (e.g. "you know") into single cuts
      const grouped: Array<{
        mediaId: string;
        fromWord: number;
        toWord: number;
        start: number;
        end: number;
        summary: string;
      }> = [];
      for (const w of fillerWords) {
        const prev = grouped[grouped.length - 1];
        if (prev && prev.mediaId === w.mediaId && w.sourceWordIndex === prev.toWord + 1) {
          prev.toWord = w.sourceWordIndex;
          prev.end = w.end;
          prev.summary = `${prev.summary} ${w.text}`;
        } else {
          grouped.push({
            mediaId: w.mediaId,
            fromWord: w.sourceWordIndex,
            toWord: w.sourceWordIndex,
            start: w.start,
            end: w.end,
            summary: `Cut filler "${w.text}"`,
          });
        }
      }

      await runMutation(`Cutting ${grouped.length} fillers…`, async () => {
        const r = await api.batchCut({
          projectId: workspace.project.id,
          version: workspace.timeline.version,
          mode: "fillers",
          description: `Removed ${grouped.length} filler words`,
          items: grouped,
        });
        return `Removed ${r.appliedCount} filler words in Scarlet${
          r.remainingCount > 0 ? ` (${r.remainingCount} more remaining)` : ""
        }`;
      });
    },
    [workspace, runMutation]
  );

  const handleTrimPause = useCallback(
    async (afterWord: ScriptWord, start: number, end: number, leave: number) => {
      if (!workspace) return;
      await runMutation("Trimming pause…", async () => {
        await api.batchCut({
          projectId: workspace.project.id,
          version: workspace.timeline.version,
          mode: "pauses",
          description: `Shortened pause after "${afterWord.text}"`,
          items: [
            {
              mediaId: afterWord.mediaId,
              afterWord: afterWord.sourceWordIndex,
              leave,
              start,
              end,
              summary: `Shortened pause after "${afterWord.text}"`,
            },
          ],
        });
        return `Trimmed pause after "${afterWord.text}" to ${leave}s`;
      });
    },
    [workspace, runMutation]
  );

  const handleTrimAllPauses = useCallback(
    async (
      pauses: Array<{ afterWord: ScriptWord; start: number; end: number; duration: number }>,
      leave: number
    ) => {
      if (!workspace || !pauses.length) return;
      await runMutation(`Trimming ${pauses.length} pauses…`, async () => {
        const r = await api.batchCut({
          projectId: workspace.project.id,
          version: workspace.timeline.version,
          mode: "pauses",
          description: `Trimmed long pauses to ${leave}s`,
          items: pauses.map((p) => ({
            mediaId: p.afterWord.mediaId,
            afterWord: p.afterWord.sourceWordIndex,
            leave,
            start: p.start,
            end: p.end,
            summary: `Shortened ${p.duration.toFixed(1)}s pause after "${p.afterWord.text}"`,
          })),
        });
        return `Trimmed ${r.appliedCount} pauses in Scarlet${
          r.remainingCount > 0 ? ` (${r.remainingCount} more remaining)` : ""
        }`;
      });
    },
    [workspace, runMutation]
  );

  const handleRestoreCut = useCallback(
    async (cut: CutSpan) => {
      if (!workspace) return;
      await runMutation("Restoring cut…", async () => {
        await api.restoreCut({
          projectId: workspace.project.id,
          version: workspace.timeline.version,
          at: cut.joinAt,
          summary: `Restored cut at ${formatTime(cut.joinAt)}`,
        });
        return `Restored cut at ${formatTime(cut.joinAt)}`;
      });
    },
    [workspace, runMutation]
  );

  const handleReorderParagraph = useCallback(
    async (fromIndex: number, toIndex: number) => {
      if (!workspace) return;
      await runMutation("Reordering paragraph…", async () => {
        await api.reorderParagraph({
          projectId: workspace.project.id,
          fromIndex,
          toIndex,
          pauseThreshold,
        });
        return `Moved paragraph ${fromIndex + 1} → ${toIndex + 1} in Scarlet`;
      });
    },
    [workspace, pauseThreshold, runMutation]
  );

  const imageCount = useMemo(
    () => (workspace?.media ?? []).filter((m) => m.kind === "image" || m.kind === "graphic").length,
    [workspace?.media]
  );

  if (loading && !workspace) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#0d0e11] text-zinc-300 gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-rose-500" />
        <p className="text-sm font-medium">Connecting to Scarlet Desktop via MCP…</p>
      </div>
    );
  }

  if (error && !workspace) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#0d0e11] px-6">
        <div className="max-w-md w-full rounded-2xl bg-[#141720] border border-[#282d3d] p-6 space-y-4 text-center">
          <AlertCircle className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="text-base font-semibold text-white">Cannot reach Scarlet Desktop</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">{error}</p>
          <button
            type="button"
            onClick={() => void refresh(selectedProjectId, pauseThreshold, false)}
            className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  if (!workspace) return null;

  return (
    <div className="h-full flex flex-col bg-[#0d0e11] text-zinc-100">
      {/* Top Studio Header */}
      <header className="h-13 shrink-0 px-4 border-b border-[#1f222d] bg-[#101217] flex items-center justify-between gap-4">
        {/* Left: Brand + Live Scarlet Project Selector */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-pink-600 flex items-center justify-center font-bold text-white text-xs shadow">
              S
            </div>
            <span className="font-semibold text-sm tracking-tight text-white">Scarlet Script</span>
          </div>

          <span className="h-4 w-px bg-[#262a36]" />

          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)] shrink-0"
              title={`Connected to Scarlet at ${workspace.scarletUrl}`}
            />
            <select
              value={workspace.project.id}
              onChange={(e) => {
                setRedoStack([]);
                setSelectedProjectId(e.target.value);
              }}
              className="bg-[#181b24] border border-[#262b38] rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-100 outline-none hover:border-zinc-500 max-w-[220px] truncate cursor-pointer"
            >
              {workspace.projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <span className="hidden lg:inline-block text-[11px] font-mono text-zinc-500">
              v:{workspace.timeline.version.slice(0, 7)}
            </span>
          </div>
        </div>

        {/* Center: Mode Switcher (Script Editor | Thumbnails & Images) */}
        <nav className="flex items-center bg-[#171a22] p-1 rounded-xl border border-[#242836]">
          <button
            type="button"
            onClick={() => setActiveTab("script")}
            className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              activeTab === "script"
                ? "bg-rose-500 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            Script Editor
            <span className="opacity-75 font-mono text-[10px]">{workspace.stats.wordCount}w</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("thumbnails")}
            className={`px-3 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
              activeTab === "thumbnails"
                ? "bg-rose-500 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-100"
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            Thumbnails
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                activeTab === "thumbnails" ? "bg-white/20 text-white" : "bg-[#242836] text-zinc-300"
              }`}
            >
              {imageCount}
            </span>
          </button>
        </nav>

        {/* Right: Undo / Redo / History / Sync */}
        <div className="flex items-center gap-1.5 relative">
          {busy && (
            <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs mr-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {busyLabel || "Syncing…"}
            </span>
          )}

          <button
            type="button"
            disabled={!parentVersion || busy}
            onClick={() => void handleUndo()}
            title="Undo in Scarlet (⌘Z)"
            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-[#1d202b] disabled:opacity-35 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!redoStack.length || busy}
            onClick={() => void handleRedo()}
            title="Redo in Scarlet (⇧⌘Z)"
            className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-[#1d202b] disabled:opacity-35 transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            title="Scarlet Version History"
            className={`px-2 py-1.5 rounded-lg text-xs flex items-center gap-1 border transition-colors ${
              showHistory
                ? "bg-[#222634] border-rose-500/50 text-white"
                : "border-transparent text-zinc-400 hover:text-white hover:bg-[#1d202b]"
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">History</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void refresh(workspace.project.id, pauseThreshold, true)}
            title="Sync now with Scarlet"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-[#1d202b] transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>

          {/* Version History Popover */}
          {showHistory && (
            <div className="absolute right-0 top-11 z-40 w-80 max-h-96 overflow-y-auto rounded-xl bg-[#151822] border border-[#2a2f40] shadow-2xl p-2 space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Scarlet Timeline Versions
              </div>
              {workspace.versions.slice(0, 25).map((v) => (
                <button
                  key={v.version}
                  type="button"
                  disabled={busy || v.isHead}
                  onClick={() => {
                    setShowHistory(false);
                    void runMutation("Restoring version…", async () => {
                      await api.restoreVersion({
                        projectId: workspace.project.id,
                        version: v.version,
                      });
                      return `Restored version ${v.version.slice(0, 7)}`;
                    });
                  }}
                  className={`w-full text-left px-2.5 py-2 rounded-lg text-xs transition-colors flex flex-col gap-0.5 ${
                    v.isHead
                      ? "bg-rose-500/15 border border-rose-500/40 text-rose-100"
                      : "hover:bg-[#1f2332] text-zinc-300"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium truncate">
                      {v.description || "Timeline snapshot"}
                    </span>
                    <span className="font-mono text-[10px] text-zinc-500 shrink-0">
                      {v.version.slice(0, 7)}
                    </span>
                  </div>
                  <div className="text-[10px] text-zinc-500 flex items-center justify-between">
                    <span>{v.isHead ? "Current head" : "Click to restore"}</span>
                    {typeof v.duration === "number" && <span>{formatTime(v.duration)}</span>}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 min-h-0 flex">
        {activeTab === "script" ? (
          <>
            <div className="flex-1 min-w-0 h-full">
              <TranscriptEditor
                paragraphs={workspace.paragraphs}
                words={workspace.words}
                cuts={workspace.cuts}
                currentTime={player.currentTime}
                playing={player.playing}
                busy={busy}
                pauseThreshold={pauseThreshold}
                onPauseThresholdChange={setPauseThreshold}
                onSeek={player.seek}
                onCutWords={handleCutWords}
                onCutAllFillers={handleCutAllFillers}
                onTrimPause={handleTrimPause}
                onTrimAllPauses={handleTrimAllPauses}
                onRestoreCut={handleRestoreCut}
                onReorderParagraph={handleReorderParagraph}
                searchInputRef={searchInputRef}
              />
            </div>
            <div className="w-[380px] xl:w-[440px] shrink-0 h-full">
              <VideoPreview
                videoRef={player.videoRef}
                audioRef={player.audioRef}
                currentTime={player.currentTime}
                duration={workspace.duration}
                playing={player.playing}
                playbackRate={player.playbackRate}
                volume={player.volume}
                muted={player.muted}
                activeOverlay={player.activeOverlay}
                cuts={workspace.cuts}
                timeline={workspace.timeline}
                onSeek={(t) => player.seek(t)}
                onTogglePlay={player.togglePlay}
                onStepBy={player.stepBy}
                onPlaybackRateChange={player.setPlaybackRate}
                onVolumeChange={player.setVolume}
                onToggleMute={() => player.setMuted((m) => !m)}
              />
            </div>
          </>
        ) : (
          <div className="flex-1 min-w-0 h-full">
            <ThumbnailsGallery media={workspace.media} projectName={workspace.project.name} />
          </div>
        )}
      </main>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl border shadow-2xl text-xs font-medium flex items-center gap-2 ${
            toast.kind === "ok"
              ? "bg-[#141a18] border-emerald-500/40 text-emerald-200"
              : "bg-[#1f1316] border-rose-500/50 text-rose-200"
          }`}
        >
          {toast.kind === "ok" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400" />
          )}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

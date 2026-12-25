import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  FileText,
  History,
  Image as ImageIcon,
  Loader2,
  Moon,
  Redo2,
  RefreshCw,
  Sun,
  Undo2,
} from "lucide-react";
import { toast, Toaster } from "sonner";
import type { CutSpan, ScriptWord, WorkspacePayload } from "../shared/types";
import { ThumbnailsGallery } from "@/components/ThumbnailsGallery";
import { TranscriptEditor } from "@/components/TranscriptEditor";
import { VideoPreview } from "@/components/VideoPreview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTimelinePlayer } from "@/hooks/useTimelinePlayer";
import { api } from "@/lib/api";
import { formatTime } from "@/lib/format";

function WorkspaceSkeleton() {
  return (
    <div className="flex h-full flex-col bg-background">
      <header className="flex h-12 items-center justify-between border-b px-4">
        <div className="flex items-center gap-3">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-7 w-44" />
        </div>
        <Skeleton className="h-8 w-48" />
        <div className="flex items-center gap-2">
          <Skeleton className="size-8" />
          <Skeleton className="size-8" />
          <Skeleton className="h-8 w-20" />
        </div>
      </header>
      <div className="flex flex-1 min-h-0">
        <div className="flex-1 p-8">
          <div className="mx-auto max-w-[68ch] space-y-6">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-4">
                <Skeleton className="h-4 w-12 shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-11/12" />
                  <Skeleton className="h-4 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="w-[400px] border-l p-4 space-y-4">
          <Skeleton className="aspect-video w-full rounded-lg" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-8 w-full" />
        </div>
      </div>
    </div>
  );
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
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [dark, setDark] = useState(true);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const headVersionRef = useRef<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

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

  // Live poll Scarlet Desktop head every 2s so edits in Scarlet show up automatically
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
        toast.success(msg || "Synced to Scarlet");
      } catch (err) {
        toast.error((err as Error).message || `${label} failed`);
      } finally {
        setBusy(false);
        setBusyLabel(null);
      }
    },
    [workspace, player, refresh, pauseThreshold]
  );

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
      "Undoing…",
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
      "Redoing…",
      async () => {
        await api.restoreVersion({ projectId: workspace.project.id, version: nextVersion });
        setRedoStack((s) => s.slice(0, -1));
        return "Redid edit in Scarlet";
      },
      false
    );
  }, [workspace, redoStack, busy, runMutation]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);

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

      await runMutation("Cutting…", async () => {
        await api.cutWords({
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
        return summary;
      });
    },
    [workspace, runMutation]
  );

  const handleCutAllFillers = useCallback(
    async (fillerWords: ScriptWord[]) => {
      if (!workspace || !fillerWords.length) return;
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
        return `Removed ${r.appliedCount} filler words${
          r.remainingCount > 0 ? ` (${r.remainingCount} remaining)` : ""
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
        return `Trimmed ${r.appliedCount} pauses${
          r.remainingCount > 0 ? ` (${r.remainingCount} remaining)` : ""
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
      await runMutation("Reordering section…", async () => {
        await api.reorderParagraph({
          projectId: workspace.project.id,
          fromIndex,
          toIndex,
          pauseThreshold,
        });
        return `Moved paragraph ${fromIndex + 1} to position ${toIndex + 1}`;
      });
    },
    [workspace, pauseThreshold, runMutation]
  );

  const imageCount = useMemo(
    () => (workspace?.media ?? []).filter((m) => m.kind === "image" || m.kind === "graphic").length,
    [workspace?.media]
  );

  if (loading && !workspace) {
    return <WorkspaceSkeleton />;
  }

  if (error && !workspace) {
    return (
      <div className="flex h-full items-center justify-center bg-background p-6">
        <div className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-6 text-center">
          <AlertCircle className="mx-auto size-6 text-destructive" />
          <div className="space-y-1">
            <h1 className="text-sm font-semibold text-foreground">Cannot connect to Scarlet Desktop</h1>
            <p className="text-xs leading-relaxed text-muted-foreground">{error}</p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => void refresh(selectedProjectId, pauseThreshold, false)}
          >
            <RefreshCw className="size-3.5" />
            Retry
          </Button>
        </div>
      </div>
    );
  }

  if (!workspace) return null;

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full flex-col bg-background text-foreground">
        {/* Sticky Site Header (shadcn sidebar-16 pattern) */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-4 border-b bg-background px-4">
          {/* Left: Wordmark + Project Select + Version */}
          <div className="flex min-w-0 items-center gap-3">
            <span className="shrink-0 text-sm font-semibold tracking-tight">Scarlet Script</span>
            <Separator orientation="vertical" className="h-4" />

            <Select
              value={workspace.project.id}
              onValueChange={(id) => {
                setRedoStack([]);
                setSelectedProjectId(id);
              }}
            >
              <SelectTrigger size="sm" className="h-8 w-[210px] text-xs font-medium">
                <SelectValue placeholder="Select project" />
              </SelectTrigger>
              <SelectContent>
                {workspace.projects.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Badge variant="outline" className="hidden font-mono text-[11px] font-normal text-muted-foreground lg:inline-flex">
              {workspace.timeline.version.slice(0, 7)}
            </Badge>
          </div>

          {/* Center: Mode Tabs */}
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "script" | "thumbnails")}>
            <TabsList className="h-8">
              <TabsTrigger value="script" className="h-6.5 gap-1.5 px-3 text-xs">
                <FileText className="size-3.5" />
                Script
                <span className="font-mono text-[11px] text-muted-foreground">
                  {workspace.stats.wordCount.toLocaleString()}
                </span>
              </TabsTrigger>
              <TabsTrigger value="thumbnails" className="h-6.5 gap-1.5 px-3 text-xs">
                <ImageIcon className="size-3.5" />
                Thumbnails
                <span className="font-mono text-[11px] text-muted-foreground">{imageCount}</span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {/* Right: Sync Status + Undo/Redo + History Dropdown + Theme */}
          <div className="flex items-center gap-1">
            {busy && (
              <span className="mr-1.5 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" />
                {busyLabel || "Syncing…"}
              </span>
            )}

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!parentVersion || busy}
                  onClick={() => void handleUndo()}
                  aria-label="Undo"
                >
                  <Undo2 className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Undo in Scarlet (⌘Z)</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={!redoStack.length || busy}
                  onClick={() => void handleRedo()}
                  aria-label="Redo"
                >
                  <Redo2 className="size-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Redo in Scarlet (⇧⌘Z)</TooltipContent>
            </Tooltip>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="h-8 text-xs">
                  <History className="size-3.5" />
                  <span className="hidden sm:inline">History</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="max-h-96 w-80 overflow-y-auto">
                <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
                  Scarlet Timeline Versions
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {workspace.versions.slice(0, 30).map((v) => (
                  <DropdownMenuItem
                    key={v.version}
                    disabled={busy || v.isHead}
                    onSelect={() => {
                      void runMutation("Restoring version…", async () => {
                        await api.restoreVersion({
                          projectId: workspace.project.id,
                          version: v.version,
                        });
                        return `Restored version ${v.version.slice(0, 7)}`;
                      });
                    }}
                    className="flex items-start justify-between gap-2 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-medium">
                        {v.description || "Timeline snapshot"}
                      </p>
                      <p className="font-mono text-[10px] text-muted-foreground">
                        {v.version.slice(0, 7)}
                        {typeof v.duration === "number" ? ` · ${formatTime(v.duration)}` : ""}
                      </p>
                    </div>
                    {v.isHead && <Check className="mt-0.5 size-3.5 shrink-0 text-foreground" />}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={busy}
                  onClick={() => void refresh(workspace.project.id, pauseThreshold, true)}
                  aria-label="Sync with Scarlet"
                >
                  <RefreshCw className="size-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Sync with Scarlet</TooltipContent>
            </Tooltip>

            <Separator orientation="vertical" className="mx-1 h-4" />

            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setDark((d) => !d)}
                  aria-label="Toggle theme"
                >
                  {dark ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{dark ? "Switch to light mode" : "Switch to dark mode"}</TooltipContent>
            </Tooltip>
          </div>
        </header>

        {/* Main Workspace (shadcn sidebar-14 right-inspector layout) */}
        <main className="flex min-h-0 flex-1">
          {activeTab === "script" ? (
            <>
              <div className="h-full min-w-0 flex-1">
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
              <div className="h-full w-[380px] shrink-0 xl:w-[420px]">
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
            <div className="h-full min-w-0 flex-1">
              <ThumbnailsGallery media={workspace.media} projectName={workspace.project.name} />
            </div>
          )}
        </main>

        <Toaster theme={dark ? "dark" : "light"} position="bottom-right" />
      </div>
    </TooltipProvider>
  );
}

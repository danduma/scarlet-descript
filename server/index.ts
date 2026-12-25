import http, { type IncomingMessage, type ServerResponse } from "node:http";
import { Readable } from "node:stream";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import type {
  ScarletMediaItem,
  ScarletProjectSummary,
  ScarletTimeline,
  ScarletVersionEntry,
  WorkspacePayload,
} from "../shared/types.js";
import { buildReorderedTimeline } from "./reorderTimeline.js";
import { scarletMcp } from "./scarletMcp.js";
import { readScarletSession, scarletFetch, scarletJson } from "./scarletSession.js";
import { buildScriptDocument, computeTimelineDuration, type RawTranscript } from "./transcriptModel.js";

const PORT = Number(process.env.PORT || 4310);
const DIST_DIR = resolve(process.cwd(), "dist");

const transcriptCache = new Map<string, RawTranscript>();

async function readBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return (raw ? JSON.parse(raw) : {}) as T;
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function fetchTranscripts(media: ScarletMediaItem[]): Promise<Map<string, RawTranscript>> {
  const map = new Map<string, RawTranscript>();
  const withTranscript = media.filter((m) => m.transcriptId && (m.kind === "audio" || m.kind === "video"));
  await Promise.all(
    withTranscript.map(async (m) => {
      const cacheKey = `${m.id}:${m.transcriptId}`;
      const cached = transcriptCache.get(cacheKey);
      if (cached) {
        map.set(m.id, cached);
        return;
      }
      try {
        const raw = await scarletJson<RawTranscript | { transcript: RawTranscript }>(
          `/api/media/${encodeURIComponent(m.id)}/transcript`
        );
        const tr = "transcript" in raw && raw.transcript ? raw.transcript : (raw as RawTranscript);
        if (tr && Array.isArray(tr.segments)) {
          transcriptCache.set(cacheKey, tr);
          map.set(m.id, tr);
        }
      } catch (err) {
        console.warn(`[transcript] Could not load transcript for ${m.id}:`, (err as Error).message);
      }
    })
  );
  return map;
}

async function loadWorkspace(requestedProjectId?: string, pauseThreshold = 0.75): Promise<WorkspacePayload> {
  const session = readScarletSession();
  const projectsResp = await scarletJson<{ projects: ScarletProjectSummary[] }>("/api/projects");
  const projects = projectsResp.projects ?? [];
  if (!projects.length) {
    throw new Error("No Scarlet projects found. Create or open a project in Scarlet first.");
  }

  const project =
    (requestedProjectId && projects.find((p) => p.id === requestedProjectId)) || projects[0]!;

  const [tlResp, mediaResp, versionsResp] = await Promise.all([
    scarletJson<{ timeline: ScarletTimeline }>(`/api/projects/${encodeURIComponent(project.id)}/timeline`),
    scarletJson<{ media: ScarletMediaItem[] } | ScarletMediaItem[]>(
      `/api/projects/${encodeURIComponent(project.id)}/media`
    ),
    scarletJson<{ versions?: ScarletVersionEntry[] } | ScarletVersionEntry[]>(
      `/api/projects/${encodeURIComponent(project.id)}/versions`
    ).catch(() => ({ versions: [] })),
  ]);

  const timeline = tlResp.timeline;
  const media = Array.isArray(mediaResp) ? mediaResp : mediaResp.media ?? [];
  const rawVersions = Array.isArray(versionsResp) ? versionsResp : versionsResp.versions ?? [];
  const versions: ScarletVersionEntry[] = rawVersions.map((v) => ({
    ...v,
    isHead: v.version === timeline.version,
  }));

  const transcripts = await fetchTranscripts(media);
  const doc = buildScriptDocument(timeline, transcripts, pauseThreshold);
  const duration = computeTimelineDuration(timeline);

  return {
    connected: true,
    scarletUrl: session.url,
    project,
    projects,
    timeline,
    duration,
    media,
    versions,
    paragraphs: doc.paragraphs,
    words: doc.words,
    cuts: doc.cuts,
    stats: doc.stats,
  };
}

async function proxyMediaStream(
  req: IncomingMessage,
  res: ServerResponse,
  mediaId: string,
  kind: "proxy" | "file"
): Promise<void> {
  const headers: Record<string, string> = {};
  if (req.headers.range) headers["Range"] = req.headers.range;

  let path = `/api/media/${encodeURIComponent(mediaId)}/${kind}`;
  let { res: upstream } = await scarletFetch(path, { headers });

  // Fall back to /file if /proxy doesn't exist for this media item
  if (kind === "proxy" && upstream.status === 404) {
    path = `/api/media/${encodeURIComponent(mediaId)}/file`;
    ({ res: upstream } = await scarletFetch(path, { headers }));
  }

  const outHeaders: Record<string, string> = {};
  for (const h of ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified"]) {
    const val = upstream.headers.get(h);
    if (val) outHeaders[h] = val;
  }
  outHeaders["Cache-Control"] = kind === "file" ? "private, max-age=300" : "no-store";

  res.writeHead(upstream.status, outHeaders);
  if (!upstream.body) {
    res.end();
    return;
  }

  const nodeStream = Readable.fromWeb(upstream.body as unknown as import("node:stream/web").ReadableStream);
  nodeStream.on("error", () => {
    if (!res.writableEnded) res.end();
  });
  req.on("close", () => {
    nodeStream.destroy();
  });
  nodeStream.pipe(res);
}

function serveStatic(req: IncomingMessage, res: ServerResponse, pathname: string): void {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
  let filePath = join(DIST_DIR, rel);
  if (!existsSync(filePath) || statSync(filePath).isDirectory()) {
    filePath = join(DIST_DIR, "index.html");
  }
  if (!existsSync(filePath)) {
    res.writeHead(404);
    res.end("Build frontend first with pnpm build");
    return;
  }
  const mime: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".json": "application/json",
  };
  res.writeHead(200, { "Content-Type": mime[extname(filePath)] || "application/octet-stream" });
  res.end(readFileSync(filePath));
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
    const pathname = url.pathname;

    // 1. Health / status
    if (req.method === "GET" && pathname === "/api/health") {
      try {
        const s = readScarletSession();
        return sendJson(res, 200, { ok: true, scarletUrl: s.url });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: (err as Error).message });
      }
    }

    // 2. Full workspace payload (project + timeline + mapped transcript + versions + media)
    if (req.method === "GET" && pathname === "/api/workspace") {
      const projectId = url.searchParams.get("projectId") || undefined;
      const pauseThreshold = Number(url.searchParams.get("pauseThreshold") || "0.75");
      const payload = await loadWorkspace(projectId, Number.isFinite(pauseThreshold) ? pauseThreshold : 0.75);
      return sendJson(res, 200, payload);
    }

    // 3. Lightweight head check for live polling sync with Scarlet Desktop
    if (req.method === "GET" && pathname === "/api/head") {
      const projectId = url.searchParams.get("projectId");
      if (!projectId) return sendJson(res, 400, { error: "projectId required" });
      const tlResp = await scarletJson<{ timeline: { version: string } }>(
        `/api/projects/${encodeURIComponent(projectId)}/timeline`
      );
      return sendJson(res, 200, { version: tlResp.timeline.version });
    }

    // 4. Streaming media proxy (video proxy, audio WAV, full-res thumbnail images)
    const mediaMatch = pathname.match(/^\/api\/media\/([^/]+)\/(proxy|file)$/);
    if (req.method === "GET" && mediaMatch) {
      const mediaId = decodeURIComponent(mediaMatch[1]!);
      const kind = mediaMatch[2] as "proxy" | "file";
      await proxyMediaStream(req, res, mediaId, kind);
      return;
    }

    // 5. Cut selected words (via Scarlet MCP: dialogue_apply_cuts -> fallback timeline_propose rippleDelete)
    if (req.method === "POST" && pathname === "/api/actions/cut-words") {
      const body = await readBody<{
        projectId: string;
        version: string;
        mediaId?: string;
        fromWord?: number;
        toWord?: number;
        start: number;
        end: number;
        kind?: "filler" | "retake" | "pause" | "coaching";
        summary: string;
      }>(req);

      let mcpResult: unknown = null;
      let usedTool = "dialogue_apply_cuts";

      const canUseDialogueCuts =
        Boolean(body.mediaId) &&
        typeof body.fromWord === "number" &&
        typeof body.toWord === "number" &&
        body.toWord >= body.fromWord;

      if (canUseDialogueCuts) {
        try {
          const r = await scarletMcp.callTool(
            "dialogue_apply_cuts",
            {
              version: body.version,
              description: body.summary,
              unsureJoins: "cut",
              crossfadeFrames: 2,
              pace: { after: 0.04, before: 0.04 },
              cuts: [
                {
                  mediaId: body.mediaId,
                  fromWord: body.fromWord,
                  toWord: body.toWord,
                  kind: body.kind ?? "retake",
                  decision: "cut",
                  summary: body.summary,
                },
              ],
            },
            body.projectId
          );
          const parsed = r.parsed as Record<string, unknown> | undefined;
          const notSaved = Array.isArray(parsed?.notSaved) && parsed.notSaved.length > 0;
          const needsRevision = Boolean(parsed?.needsRevision);
          if (!notSaved && !needsRevision) {
            mcpResult = r.parsed;
          }
        } catch (err) {
          console.warn("[cut-words] dialogue_apply_cuts fallback to rippleDelete:", (err as Error).message);
        }
      }

      if (!mcpResult) {
        usedTool = "timeline_propose";
        const r = await scarletMcp.callTool(
          "timeline_propose",
          {
            fromVersion: body.version,
            description: body.summary,
            autoApprove: true,
            ops: [{ op: "rippleDelete", start: body.start, end: body.end }],
          },
          body.projectId
        );
        mcpResult = r.parsed;
      }

      return sendJson(res, 200, { ok: true, tool: usedTool, result: mcpResult });
    }

    // 6. Batch cut fillers or trim pauses in one atomic Scarlet MCP call
    if (req.method === "POST" && pathname === "/api/actions/batch-cut") {
      const body = await readBody<{
        projectId: string;
        version: string;
        mode: "fillers" | "pauses";
        description: string;
        items: Array<{
          mediaId: string;
          fromWord?: number;
          toWord?: number;
          afterWord?: number;
          leave?: number;
          start: number;
          end: number;
          summary: string;
        }>;
      }>(req);

      if (!body.items?.length) {
        return sendJson(res, 400, { error: "No items to cut." });
      }

      // Deduplicate and sort by start time; avoid overlapping items
      const sorted = [...body.items].sort((a, b) => a.start - b.start);
      const nonOverlapping: typeof sorted = [];
      for (const item of sorted) {
        const prev = nonOverlapping[nonOverlapping.length - 1];
        if (prev && item.start < prev.end + 0.04) continue;
        nonOverlapping.push(item);
      }

      // Limit batch size per MCP call for responsiveness (Scarlet handles up to ~40 cleanly)
      const batch = nonOverlapping.slice(0, 40);
      const cutsPayload = batch.map((it, idx) =>
        body.mode === "pauses" && typeof it.afterWord === "number"
          ? {
              mediaId: it.mediaId,
              afterWord: it.afterWord,
              leave: it.leave ?? 0.35,
              kind: "pause" as const,
              decision: "cut" as const,
              summary: `${it.summary} (${idx + 1})`,
            }
          : {
              mediaId: it.mediaId,
              fromWord: it.fromWord,
              toWord: it.toWord,
              kind: "filler" as const,
              decision: "cut" as const,
              summary: `${it.summary} (${idx + 1})`,
            }
      );

      let result: unknown;
      let tool = "dialogue_apply_cuts";
      try {
        const r = await scarletMcp.callTool(
          "dialogue_apply_cuts",
          {
            version: body.version,
            description: body.description,
            unsureJoins: "cut",
            crossfadeFrames: 2,
            only: body.mode === "pauses" ? "pause" : "filler",
            cuts: cutsPayload,
          },
          body.projectId
        );
        result = r.parsed;
        const parsed = r.parsed as Record<string, unknown> | undefined;
        if (parsed?.needsRevision) {
          throw new Error("dialogue_apply_cuts requested revision");
        }
      } catch {
        // Fallback to reverse-order rippleDeletes so earlier times stay valid
        tool = "timeline_propose";
        const ops = [...batch]
          .reverse()
          .map((it) => {
            if (body.mode === "pauses") {
              const leave = it.leave ?? 0.35;
              const trimEnd = Math.max(it.start + 0.05, it.end - leave);
              return { op: "rippleDelete", start: it.start + 0.02, end: trimEnd };
            }
            return { op: "rippleDelete", start: it.start, end: it.end };
          })
          .filter((op) => op.end - op.start > 0.04);

        if (!ops.length) {
          return sendJson(res, 200, { ok: true, tool, skipped: true });
        }

        const r = await scarletMcp.callTool(
          "timeline_propose",
          {
            fromVersion: body.version,
            description: body.description,
            autoApprove: true,
            ops,
          },
          body.projectId
        );
        result = r.parsed;
      }

      return sendJson(res, 200, {
        ok: true,
        tool,
        appliedCount: batch.length,
        remainingCount: Math.max(0, nonOverlapping.length - batch.length),
        result,
      });
    }

    // 7. Restore a struck-through cut via Scarlet MCP `restoreCut`
    if (req.method === "POST" && pathname === "/api/actions/restore-cut") {
      const body = await readBody<{
        projectId: string;
        version: string;
        at: number;
        summary?: string;
      }>(req);

      const r = await scarletMcp.callTool(
        "timeline_propose",
        {
          fromVersion: body.version,
          description: body.summary || `Restored cut at ${body.at.toFixed(2)}s`,
          autoApprove: true,
          ops: [{ op: "restoreCut", at: body.at }],
        },
        body.projectId
      );
      return sendJson(res, 200, { ok: true, result: r.parsed });
    }

    // 8. Reorder paragraphs across all tracks via Scarlet MCP `timeline_propose`
    if (req.method === "POST" && pathname === "/api/actions/reorder-paragraph") {
      const body = await readBody<{
        projectId: string;
        fromIndex: number;
        toIndex: number;
        pauseThreshold?: number;
      }>(req);

      const ws = await loadWorkspace(body.projectId, body.pauseThreshold ?? 0.75);
      const nextTimeline = buildReorderedTimeline(
        ws.timeline,
        ws.paragraphs,
        body.fromIndex,
        body.toIndex
      );

      const r = await scarletMcp.callTool(
        "timeline_propose",
        {
          fromVersion: ws.timeline.version,
          description: `Moved paragraph ${body.fromIndex + 1} to position ${body.toIndex + 1}`,
          autoApprove: true,
          timeline: nextTimeline,
        },
        body.projectId
      );

      return sendJson(res, 200, { ok: true, result: r.parsed });
    }

    // 9. Undo / Redo / Restore version via Scarlet MCP `version_restore`
    if (req.method === "POST" && pathname === "/api/actions/restore-version") {
      const body = await readBody<{
        projectId: string;
        version: string;
      }>(req);

      const r = await scarletMcp.callTool(
        "version_restore",
        {
          action: "restore",
          version: body.version,
        },
        body.projectId
      );
      return sendJson(res, 200, { ok: true, result: r.parsed });
    }

    // Serve built frontend in production
    if (req.method === "GET" && !pathname.startsWith("/api/")) {
      serveStatic(req, res, pathname);
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    console.error("[api error]", err);
    sendJson(res, 500, { error: (err as Error).message || "Internal server error" });
  }
});

process.on("SIGINT", async () => {
  await scarletMcp.close();
  process.exit(0);
});
process.on("SIGTERM", async () => {
  await scarletMcp.close();
  process.exit(0);
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`[scarlet-descript] API + MCP bridge running at http://127.0.0.1:${PORT}`);
});

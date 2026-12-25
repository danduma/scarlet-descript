import type { WorkspacePayload } from "../../shared/types";

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  workspace(projectId?: string, pauseThreshold = 0.75): Promise<WorkspacePayload> {
    const params = new URLSearchParams();
    if (projectId) params.set("projectId", projectId);
    params.set("pauseThreshold", String(pauseThreshold));
    return jsonFetch<WorkspacePayload>(`/api/workspace?${params.toString()}`);
  },

  head(projectId: string): Promise<{ version: string }> {
    return jsonFetch<{ version: string }>(`/api/head?projectId=${encodeURIComponent(projectId)}`);
  },

  mediaProxyUrl(mediaId: string): string {
    return `/api/media/${encodeURIComponent(mediaId)}/proxy`;
  },

  mediaFileUrl(mediaId: string): string {
    return `/api/media/${encodeURIComponent(mediaId)}/file`;
  },

  cutWords(payload: {
    projectId: string;
    version: string;
    mediaId?: string;
    fromWord?: number;
    toWord?: number;
    start: number;
    end: number;
    kind?: "filler" | "retake" | "pause" | "coaching";
    summary: string;
  }) {
    return jsonFetch<{ ok: boolean; tool: string }>("/api/actions/cut-words", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  batchCut(payload: {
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
  }) {
    return jsonFetch<{ ok: boolean; appliedCount: number; remainingCount: number }>(
      "/api/actions/batch-cut",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  restoreCut(payload: { projectId: string; version: string; at: number; summary?: string }) {
    return jsonFetch<{ ok: boolean }>("/api/actions/restore-cut", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  reorderParagraph(payload: {
    projectId: string;
    fromIndex: number;
    toIndex: number;
    pauseThreshold: number;
  }) {
    return jsonFetch<{ ok: boolean }>("/api/actions/reorder-paragraph", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  restoreVersion(payload: { projectId: string; version: string }) {
    return jsonFetch<{ ok: boolean }>("/api/actions/restore-version", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
};

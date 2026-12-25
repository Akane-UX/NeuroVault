import type { CameraBookmark, GraphData, PathResult, RecentVaultEntry, SearchMatch } from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () =>
    jsonFetch<{ ok: boolean; app: string; shell: string; shellName?: string; vault: string; wsBase: string }>('/api/health'),

  getGraph: () => jsonFetch<GraphData>('/api/graph'),

  openVault: (path: string) =>
    jsonFetch<GraphData>('/api/vault/open', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),

  getNote: (path: string) =>
    jsonFetch<{ path: string; content: string }>(`/api/note?path=${encodeURIComponent(path)}`),

  saveNote: (path: string, content: string) =>
    jsonFetch<{ ok: boolean; path: string }>('/api/note', {
      method: 'PUT',
      body: JSON.stringify({ path, content }),
    }),

  deleteNote: (path: string) =>
    jsonFetch<{ ok: boolean }>(`/api/note?path=${encodeURIComponent(path)}`, {
      method: 'DELETE',
    }),

  updateNodeMeta: (payload: {
    nodeId: string;
    description: string;
    type: string;
    status: string;
    tags: string[];
  }) =>
    jsonFetch<GraphData>('/api/node/meta', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  upsertRelation: (payload: {
    source: string;
    target: string;
    relationType: string;
    description: string;
    weight: number;
  }) =>
    jsonFetch<GraphData>('/api/relation', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteRelation: (source: string, target: string) =>
    jsonFetch<GraphData>(
      `/api/relation?source=${encodeURIComponent(source)}&target=${encodeURIComponent(target)}`,
      { method: 'DELETE' }
    ),

  toggleTask: (nodePath: string, lineNumber: number, done: boolean) =>
    jsonFetch<GraphData>('/api/task/toggle', {
      method: 'POST',
      body: JSON.stringify({ nodePath, lineNumber, done }),
    }),

  updateActiveContext: (project: string, status: string) =>
    jsonFetch<GraphData>('/api/active-context', {
      method: 'POST',
      body: JSON.stringify({ project, status }),
    }),

  createSessionLog: (project: string, topic: string, summary: string) =>
    jsonFetch<{ ok: boolean; path: string; graph: GraphData }>('/api/session-log', {
      method: 'POST',
      body: JSON.stringify({ project, topic, summary }),
    }),

  shortestPath: (from: string, to: string) =>
    jsonFetch<PathResult>(
      `/api/analytics/path?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`
    ),

  buildContextPack: (node: string, depth: number, format: 'markdown' | 'json') =>
    jsonFetch<{ content: string; format: string }>(
      `/api/context-pack?node=${encodeURIComponent(node)}&depth=${depth}&format=${format}`
    ),

  saveBookmarks: (bookmarks: CameraBookmark[]) =>
    jsonFetch<{ ok: boolean; bookmarks: CameraBookmark[] }>('/api/bookmarks', {
      method: 'PUT',
      body: JSON.stringify(bookmarks),
    }),

  saveLastStyle: (style: string) =>
    jsonFetch<{ ok: boolean; style: string }>('/api/prefs/style', {
      method: 'POST',
      body: JSON.stringify({ style }),
    }),

  searchContent: (q: string, limit = 60) =>
    jsonFetch<{ query: string; matches: SearchMatch[] }>(
      `/api/search?q=${encodeURIComponent(q)}&limit=${limit}`
    ),

  togglePin: (nodeId: string) =>
    jsonFetch<{ ok: boolean; pinned: string[] }>('/api/prefs/pin', {
      method: 'POST',
      body: JSON.stringify({ nodeId }),
    }),

  getRecentVaults: () => jsonFetch<{ vaults: RecentVaultEntry[] }>('/api/vaults/recent'),
};

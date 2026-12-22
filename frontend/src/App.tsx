import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Columns2,
  Copy,
  FolderKanban,
  Orbit,
  PanelLeft,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { api } from './api';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { FileSidebar } from './components/FileSidebar';
import { FishTerminal } from './components/FishTerminal';
import { InspectorDrawer } from './components/InspectorDrawer';
import { MarkdownEditor } from './components/MarkdownEditor';
import { ProjectHub } from './components/ProjectHub';
import { Universe3D } from './components/Universe3D';
import {
  NODE_TYPE_COLORS,
  type CameraBookmark,
  type GraphData,
  type GraphStyle,
  type MemoryEdge,
  type MemoryNode,
  type ViewMode,
} from './types';

export function App() {
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [wsBase, setWsBase] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('universe');
  const [graphStyle, setGraphStyle] = useState<GraphStyle>('galaxy');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalCwd, setTerminalCwd] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeTypeFilter, setActiveTypeFilter] = useState('all');
  const [activeProjectFilter, setActiveProjectFilter] = useState('ALL');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<MemoryEdge | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ nodeId: string; nonce: number } | null>(null);
  const [highlightedPath, setHighlightedPath] = useState<string[]>([]);
  const [pulseNodeIds, setPulseNodeIds] = useState<string[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);

  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [editorInitialContent, setEditorInitialContent] = useState('');
  const [editorVersion, setEditorVersion] = useState(0);

  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [contextPackModal, setContextPackModal] = useState<{ nodeId: string; content: string } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const refreshGraph = async () => {
    try {
      const data = await api.getGraph();
      setGraph(data);
      setTerminalCwd((prev) => prev || data.vaultPath);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load vault');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    api
      .getHealth()
      .then((h) => {
        if (h.wsBase) setWsBase(h.wsBase);
      })
      .catch(() => {});
    refreshGraph();
  }, []);

  // Live fsnotify WebSocket watcher (works in both Wails v2 and --web mode)
  useEffect(() => {
    const fallbackProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = wsBase || `${fallbackProto}//${window.location.host}`;
    if (!base.startsWith('ws://') && !base.startsWith('wss://')) return;

    const ws = new WebSocket(`${base}/ws/events`);
    ws.onopen = () => setLiveConnected(true);
    ws.onclose = () => setLiveConnected(false);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.nodeIds?.length) {
          setPulseNodeIds(msg.nodeIds);
        }
        refreshGraph();
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [wsBase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((v) => !v);
        setQuickQuery('');
      } else if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setContextPackModal(null);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if ((e.ctrlKey || e.metaKey) && !(e.target instanceof HTMLCanvasElement)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    const onGesture = (e: Event) => {
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey, { capture: true });
    window.addEventListener('wheel', onWheel, { passive: false, capture: true });
    window.addEventListener('gesturestart', onGesture, { passive: false });
    window.addEventListener('gesturechange', onGesture, { passive: false });
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true });
      window.removeEventListener('wheel', onWheel, { capture: true });
      window.removeEventListener('gesturestart', onGesture);
      window.removeEventListener('gesturechange', onGesture);
    };
  }, []);

  const filteredNodes = useMemo(() => {
    if (!graph) return [];
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (activeTypeFilter !== 'all' && n.type !== activeTypeFilter) return false;
      if (activeProjectFilter !== 'ALL' && n.project !== activeProjectFilter) return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [graph, searchQuery, activeTypeFilter, activeProjectFilter]);

  const filteredNodeSet = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);

  const filteredEdges = useMemo(() => {
    if (!graph) return [];
    return graph.edges.filter((e) => filteredNodeSet.has(e.source) && filteredNodeSet.has(e.target));
  }, [graph, filteredNodeSet]);

  const selectedNode: MemoryNode | null = useMemo(() => {
    if (!graph || !selectedNodeId) return null;
    return graph.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [graph, selectedNodeId]);

  const openNoteInEditor = useCallback(async (node: MemoryNode) => {
    try {
      const res = await api.getNote(node.path);
      setEditorPath(res.path);
      setEditorInitialContent(res.content);
      setEditorVersion((v) => v + 1);
      setSelectedNodeId(node.id);
      setSelectedEdge(null);
      setViewMode((cur) => (cur !== 'split' ? 'split' : cur));
    } catch {
      showToast('Could not open note');
    }
  }, []);

  const handleSelectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
    setSelectedEdge(null);
    if (nodeId && viewMode === 'split' && graph) {
      const found = graph.nodes.find((n) => n.id === nodeId);
      if (found) openNoteInEditor(found);
    }
  }, [viewMode, graph, openNoteInEditor]);

  const handleSelectEdge = useCallback((e: MemoryEdge | null) => {
    setSelectedEdge(e);
    if (e) setSelectedNodeId(null);
  }, []);

  const handleSaveBookmarks = useCallback(async (bms: CameraBookmark[]) => {
    await api.saveBookmarks(bms);
    setGraph((g) => (g ? { ...g, bookmarks: bms } : g));
    showToast('Saved camera bookmark');
  }, []);

  const handleSaveEditorNote = useCallback(async (path: string, nextContent: string) => {
    await api.saveNote(path, nextContent);
    showToast(`Saved ${path}`);
  }, []);

  const handleFocusNode3D = (nodeId: string) => {
    setSelectedNodeId(nodeId);
    setSelectedEdge(null);
    if (viewMode === 'projects' || viewMode === 'analytics') {
      setViewMode('universe');
    }
    setFocusRequest({ nodeId, nonce: Date.now() });
  };

  const handleOpenContextPack = async (nodeId: string) => {
    try {
      const res = await api.buildContextPack(nodeId, 1, 'markdown');
      setContextPackModal({ nodeId, content: res.content });
    } catch {
      showToast('Failed to build AI Context Pack');
    }
  };

  const handleNavigateWikilink = useCallback((target: string) => {
    if (!graph) return;
    const clean = target.replace(/\.md$/, '').trim();
    const match =
      graph.nodes.find((n) => n.id === clean) ||
      graph.nodes.find((n) => n.id.endsWith('/' + clean)) ||
      graph.nodes.find((n) => n.title.toLowerCase() === clean.toLowerCase());
    if (match) {
      openNoteInEditor(match);
      setFocusRequest({ nodeId: match.id, nonce: Date.now() });
    } else {
      showToast(`Linked note not found: ${target}`);
    }
  }, [graph, openNoteInEditor]);

  const quickResults = useMemo(() => {
    if (!graph) return [];
    const q = quickQuery.trim().toLowerCase();
    return graph.nodes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
      .slice(0, 12);
  }, [graph, quickQuery]);

  if (loading) {
    return (
      <div className="h-dvh w-full flex flex-col bg-[#06080e] p-6 gap-4">
        <div className="h-10 w-56 rounded-lg bg-zinc-900 animate-pulse" />
        <div className="flex-1 rounded-lg bg-zinc-900/60 border border-zinc-800/80 animate-pulse" />
      </div>
    );
  }

  if (error || !graph) {
    return (
      <div className="h-dvh w-full flex flex-col items-center justify-center bg-[#06080e] text-zinc-200 gap-3 p-6">
        <p className="text-sm text-rose-300">{error || 'Unable to load vault.'}</p>
        <button
          onClick={refreshGraph}
          className="px-4 py-1.5 rounded-lg bg-cyan-400 text-zinc-950 font-semibold text-xs cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="h-dvh w-full flex flex-col bg-[#06080e] text-zinc-100 overflow-hidden">
      {/* Top Bar */}
      <header className="h-12 shrink-0 px-3 border-b border-zinc-800/90 bg-[#090c12] flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle file sidebar"
            className="p-1.5 rounded-lg hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 transition duration-150 active:scale-[0.96] cursor-pointer"
            title="Toggle Sidebar"
          >
            <PanelLeft className="size-4" />
          </button>
          <div className="flex items-center gap-2">
            <div className="size-6 rounded-md bg-[#090d16] border border-cyan-500/40 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <circle cx="12" cy="12" r="7.5" fill="none" stroke="#22d3ee" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.75" />
                <path d="M12 6.5 L13.4 10.6 L17.5 12 L13.4 13.4 L12 17.5 L10.6 13.4 L6.5 12 L10.6 10.6 Z" fill="#22d3ee" />
                <circle cx="12" cy="12" r="1.4" fill="#f8fafc" />
              </svg>
            </div>
            <span className="text-sm font-semibold text-zinc-100">NeuroVault</span>
            <span
              className={`size-2 rounded-full ${liveConnected ? 'bg-cyan-400' : 'bg-zinc-600'}`}
              title={liveConnected ? 'Live file watcher connected' : 'Watcher offline'}
            />
          </div>
        </div>

        {/* Center View Switcher */}
        <nav className="flex items-center gap-1 bg-zinc-900/90 p-1 rounded-lg border border-zinc-800">
          <NavBtn active={viewMode === 'universe'} onClick={() => setViewMode('universe')} icon={<Orbit className="size-3.5" />} label="3D Universe" />
          <NavBtn active={viewMode === 'split'} onClick={() => setViewMode('split')} icon={<Columns2 className="size-3.5" />} label="Split Editor" />
          <NavBtn active={viewMode === 'projects'} onClick={() => setViewMode('projects')} icon={<FolderKanban className="size-3.5" />} label="Projects" />
          <NavBtn active={viewMode === 'analytics'} onClick={() => setViewMode('analytics')} icon={<Activity className="size-3.5" />} label="Analytics" />
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              setQuickOpen(true);
              setQuickQuery('');
            }}
            className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 text-xs flex items-center gap-1.5 transition duration-150 active:scale-[0.98] cursor-pointer"
          >
            <Search className="size-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="text-[10px] px-1 rounded bg-zinc-800 text-zinc-400 font-mono">Ctrl+K</kbd>
          </button>

          <button
            onClick={() => setTerminalOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition duration-150 active:scale-[0.98] cursor-pointer ${
              terminalOpen
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-800 text-zinc-300'
            }`}
            title="Toggle Fish Terminal (Ctrl+`)"
          >
            <Terminal className="size-3.5" />
            <span className="hidden sm:inline">Fish</span>
          </button>
        </div>
      </header>

      {/* Middle Workspace */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {sidebarOpen && (
          <FileSidebar
            vaultPath={graph.vaultPath}
            vaultName={graph.vaultName}
            fileTree={graph.fileTree}
            projects={graph.projects}
            selectedNodeId={selectedNodeId}
            activeTypeFilter={activeTypeFilter}
            activeProjectFilter={activeProjectFilter}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onTypeFilterChange={setActiveTypeFilter}
            onProjectFilterChange={setActiveProjectFilter}
            onSelectNode={(id) => {
              handleSelectNode(id);
              setFocusRequest({ nodeId: id, nonce: Date.now() });
            }}
            onOpenVault={async (path) => {
              try {
                const next = await api.openVault(path);
                setGraph(next);
                setTerminalCwd(next.vaultPath);
                setSelectedNodeId(null);
                setSelectedEdge(null);
                showToast(`Opened vault: ${next.vaultName}`);
              } catch (e) {
                showToast(e instanceof Error ? e.message : 'Failed to open vault');
              }
            }}
            onCreateNote={async (relPath) => {
              const title = relPath.replace(/\.md$/, '').split('/').pop() || 'Note';
              const template = `# ${title}\n\nDescription of this memory node.\n\n---\n**Backlinks**: [[00_Memory_Index]] | [[Active_Context]]\n`;
              await api.saveNote(relPath, template);
              setEditorPath(relPath);
              setEditorInitialContent(template);
              setEditorVersion((v) => v + 1);
              setViewMode('split');
              showToast(`Created ${relPath}`);
            }}
          />
        )}

        <main className="flex-1 flex min-w-0 min-h-0 relative overflow-hidden">
          {(viewMode === 'universe' || viewMode === 'split') && (
            <div className={viewMode === 'split' ? 'w-1/2 h-full' : 'w-full h-full'}>
              <Universe3D
                nodes={filteredNodes}
                edges={filteredEdges}
                style={graphStyle}
                onStyleChange={setGraphStyle}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdge?.id || null}
                onSelectNode={handleSelectNode}
                onSelectEdge={handleSelectEdge}
                focusRequest={focusRequest}
                highlightedPath={highlightedPath}
                pulseNodeIds={pulseNodeIds}
                bookmarks={graph.bookmarks || []}
                onSaveBookmarks={handleSaveBookmarks}
              />
            </div>
          )}

          {viewMode === 'split' && (
            <div className="w-1/2 h-full">
              <MarkdownEditor
                notePath={editorPath}
                initialContent={editorInitialContent}
                contentVersion={editorVersion}
                allNodes={graph.nodes}
                onSave={handleSaveEditorNote}
                onNavigateWikilink={handleNavigateWikilink}
              />
            </div>
          )}

          {viewMode === 'projects' && (
            <div className="w-full h-full">
              <ProjectHub
                projects={graph.projects}
                tasks={graph.tasks}
                activeContext={graph.activeContext}
                onFocusProject3D={handleFocusNode3D}
                onOpenTerminalInDir={(dir) => {
                  setTerminalCwd(dir);
                  setTerminalOpen(true);
                }}
                onToggleTask={async (nodePath, lineNumber, done) => {
                  const next = await api.toggleTask(nodePath, lineNumber, done);
                  setGraph(next);
                  showToast(done ? 'Task marked done' : 'Task reopened');
                }}
                onUpdateActiveContext={async (project, status) => {
                  const next = await api.updateActiveContext(project, status);
                  setGraph(next);
                  showToast(`Active context switched to ${project}`);
                }}
                onCreateSessionLog={async (project, topic, summary) => {
                  const res = await api.createSessionLog(project, topic, summary);
                  setGraph(res.graph);
                  showToast(`Created log: ${res.path}`);
                }}
              />
            </div>
          )}

          {viewMode === 'analytics' && (
            <div className="w-full h-full">
              <AnalyticsPanel
                analytics={graph.analytics}
                nodes={graph.nodes}
                onHighlightPath={(ids) => {
                  setHighlightedPath(ids);
                  if (ids.length > 0) {
                    setViewMode('universe');
                    setFocusRequest({ nodeId: ids[0], nonce: Date.now() });
                  }
                }}
                onFocusNode={handleFocusNode3D}
              />
            </div>
          )}
        </main>

        <InspectorDrawer
          node={selectedNode}
          edge={selectedEdge}
          allNodes={graph.nodes}
          allEdges={graph.edges}
          onClose={() => {
            setSelectedNodeId(null);
            setSelectedEdge(null);
          }}
          onSelectNode={handleSelectNode}
          onSelectEdge={(e) => {
            setSelectedEdge(e);
            setSelectedNodeId(null);
          }}
          onFocusNode={handleFocusNode3D}
          onOpenEditor={openNoteInEditor}
          onSaveNodeMeta={async (payload) => {
            const next = await api.updateNodeMeta(payload);
            setGraph(next);
            showToast('Updated node description');
          }}
          onSaveRelation={async (payload) => {
            const next = await api.upsertRelation(payload);
            setGraph(next);
            const updated = next.edges.find((e) => e.source === payload.source && e.target === payload.target);
            if (updated && selectedEdge) setSelectedEdge(updated);
            showToast('Saved relation description');
          }}
          onDeleteRelation={async (source, target) => {
            const next = await api.deleteRelation(source, target);
            setGraph(next);
            setSelectedEdge(null);
            showToast('Removed custom relation');
          }}
          onOpenContextPack={handleOpenContextPack}
        />
      </div>

      {/* Dockable Fish Terminal */}
      <FishTerminal
        open={terminalOpen}
        cwd={terminalCwd}
        vaultPath={graph.vaultPath}
        wsBase={wsBase}
        onClose={() => setTerminalOpen(false)}
        onChangeCwd={setTerminalCwd}
      />

      {/* Quick Switcher (Ctrl+K) */}
      {quickOpen && (
        <div
          onClick={() => setQuickOpen(false)}
          className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-20 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="nv-panel rounded-lg w-full max-w-lg overflow-hidden border-zinc-700 shadow-2xl"
          >
            <div className="px-4 py-3 border-b border-zinc-800 flex items-center gap-2">
              <Search className="size-4 text-cyan-400" />
              <input
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Jump to any memory node, project, or log..."
                className="flex-1 bg-transparent text-sm text-zinc-100 focus:outline-none"
                autoFocus
              />
              <button
                onClick={() => setQuickOpen(false)}
                aria-label="Close quick switcher"
                className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {quickResults.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    handleFocusNode3D(n.id);
                    setQuickOpen(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-md hover:bg-zinc-800/80 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-zinc-100 truncate">{n.title}</div>
                    <div className="text-[11px] text-zinc-400 truncate">{n.description}</div>
                  </div>
                  <span
                    className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded shrink-0"
                    style={{
                      backgroundColor: `${NODE_TYPE_COLORS[n.type] || '#94a3b8'}22`,
                      color: NODE_TYPE_COLORS[n.type] || '#cbd5e1',
                    }}
                  >
                    {n.type}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* AI Context Pack Modal */}
      {contextPackModal && (
        <div
          onClick={() => setContextPackModal(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="nv-panel rounded-lg w-full max-w-2xl p-5 space-y-3 border-zinc-700 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-cyan-300 text-sm font-semibold">
                <Sparkles className="size-4" />
                <span className="truncate">AI Context Pack: {contextPackModal.nodeId}</span>
              </div>
              <button
                onClick={() => setContextPackModal(null)}
                aria-label="Close context pack modal"
                className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <pre className="max-h-96 overflow-auto text-xs font-mono bg-zinc-950 p-3.5 rounded-lg border border-zinc-800 text-zinc-200 whitespace-pre-wrap">
              {contextPackModal.content}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(contextPackModal.content);
                  showToast('Context pack copied to clipboard');
                }}
                className="px-4 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition duration-150 active:scale-[0.98] cursor-pointer"
              >
                <Copy className="size-3.5" />
                <span>Copy Context</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 right-5 z-50 nv-panel px-3.5 py-2 rounded-lg border-cyan-500/40 text-xs text-cyan-100 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

const NavBtn: React.FC<{ active: boolean; onClick: () => void; icon: React.ReactNode; label: string }> = ({
  active,
  onClick,
  icon,
  label,
}) => (
  <button
    onClick={onClick}
    className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition duration-150 active:scale-[0.98] cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
        : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

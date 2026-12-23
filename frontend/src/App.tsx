import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ChevronRight,
  Columns2,
  Copy,
  Film,
  FolderKanban,
  Search,
  Sparkles,
  Terminal,
  Video,
  X,
} from 'lucide-react';
import { api } from './api';
import { AICoreOverlay } from './components/AICoreOverlay';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { BootSequence } from './components/BootSequence';
import { FileSidebar } from './components/FileSidebar';
import { FishTerminal } from './components/FishTerminal';
import { InspectorDrawer } from './components/InspectorDrawer';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MatrixView } from './components/MatrixView';
import { NeuralRail } from './components/NeuralRail';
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

const HOTKEY_STYLES: Record<string, GraphStyle> = {
  '1': 'blackhole',
  '2': 'galaxy',
  '3': 'nebula',
  '4': 'aicore',
  '5': 'anatomy',
  '6': 'matrix',
};

export function App() {
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [wsBase, setWsBase] = useState<string>('');
  const [shellName, setShellName] = useState<string>('Terminal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showBoot, setShowBoot] = useState(true);
  const [viewMode, setViewMode] = useState<ViewMode>('universe');
  const [graphStyle, setGraphStyle] = useState<GraphStyle>('blackhole');
  const [railOpen, setRailOpen] = useState(true);
  const [filesDrawerOpen, setFilesDrawerOpen] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [tourActive, setTourActive] = useState(false);
  const [notesOnly, setNotesOnly] = useState(false);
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

  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [editorInitialContent, setEditorInitialContent] = useState('');
  const [editorVersion, setEditorVersion] = useState(0);
  const [lastInspector, setLastInspector] = useState<{ node: MemoryNode | null; edge: MemoryEdge | null }>({
    node: null,
    edge: null,
  });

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
        if (h.shellName) {
          setShellName(h.shellName.charAt(0).toUpperCase() + h.shellName.slice(1));
        }
      })
      .catch(() => {});
    refreshGraph();
  }, []);

  // Live fsnotify WebSocket watcher
  useEffect(() => {
    const fallbackProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = wsBase || `${fallbackProto}//${window.location.host}`;
    if (!base.startsWith('ws://') && !base.startsWith('wss://')) return;

    const ws = new WebSocket(`${base}/ws/events`);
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

  const handleClearFocusAndExitEditor = useCallback(() => {
    setSelectedNodeId(null);
    setSelectedEdge(null);
    setHighlightedPath([]);
    setViewMode((cur) => (cur === 'split' ? 'universe' : cur));
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
        e.preventDefault();
        return;
      }

      const tag = (e.target as HTMLElement | null)?.tagName;
      const inInput = tag === 'INPUT' || tag === 'TEXTAREA';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((v) => !v);
        setQuickQuery('');
        return;
      }
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') {
        if (cinemaMode) {
          setCinemaMode(false);
        } else if (quickOpen || contextPackModal || filesDrawerOpen) {
          setQuickOpen(false);
          setContextPackModal(null);
          setFilesDrawerOpen(false);
        } else {
          handleClearFocusAndExitEditor();
        }
        return;
      }

      if (inInput || e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        setQuickOpen(true);
        setQuickQuery('');
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setCinemaMode((v) => !v);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setFilesDrawerOpen((v) => !v);
      } else if (HOTKEY_STYLES[e.key]) {
        e.preventDefault();
        setGraphStyle(HOTKEY_STYLES[e.key]);
        setViewMode('universe');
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
  }, [quickOpen, contextPackModal, cinemaMode, filesDrawerOpen, handleClearFocusAndExitEditor]);

  const filteredNodes = useMemo(() => {
    if (!graph) return [];
    const q = searchQuery.trim().toLowerCase();
    return graph.nodes.filter((n) => {
      if (notesOnly && n.type === 'log') return false;
      if (activeTypeFilter !== 'all' && n.type !== activeTypeFilter) return false;
      if (activeProjectFilter !== 'ALL') {
        const folder = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
        if (folder !== activeProjectFilter && n.project !== activeProjectFilter) return false;
      }
      if (q && graphStyle !== 'aicore') {
        return (
          n.title.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [graph, searchQuery, activeTypeFilter, activeProjectFilter, notesOnly, graphStyle]);

  const aiCoreSearchMatches = useMemo(() => {
    if (!graph || graphStyle !== 'aicore') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return graph.nodes
      .filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.id.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q)
      )
      .map((n) => n.id);
  }, [graph, graphStyle, searchQuery]);

  const effectiveHighlightedPath = useMemo(
    () => (aiCoreSearchMatches.length > 0 ? aiCoreSearchMatches : highlightedPath),
    [aiCoreSearchMatches, highlightedPath]
  );

  const filteredNodeSet = useMemo(() => new Set(filteredNodes.map((n) => n.id)), [filteredNodes]);

  const filteredEdges = useMemo(() => {
    if (!graph) return [];
    return graph.edges.filter((e) => filteredNodeSet.has(e.source) && filteredNodeSet.has(e.target));
  }, [graph, filteredNodeSet]);

  const selectedNode: MemoryNode | null = useMemo(() => {
    if (!graph || !selectedNodeId) return null;
    return graph.nodes.find((n) => n.id === selectedNodeId) || null;
  }, [graph, selectedNodeId]);

  const inspectorOpen = Boolean(selectedNode || selectedEdge) && !cinemaMode;

  useEffect(() => {
    if (selectedNode || selectedEdge) {
      setLastInspector({ node: selectedNode, edge: selectedEdge });
    }
  }, [selectedNode, selectedEdge]);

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

  const handleSelectNode = useCallback(
    (nodeId: string | null) => {
      setSelectedNodeId(nodeId);
      setSelectedEdge(null);
      if (nodeId && viewMode === 'split' && graph) {
        const found = graph.nodes.find((n) => n.id === nodeId);
        if (found) openNoteInEditor(found);
      }
    },
    [viewMode, graph, openNoteInEditor]
  );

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
    if (graphStyle === 'matrix') {
      setGraphStyle('nebula');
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

  const handleNavigateWikilink = useCallback(
    (target: string) => {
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
    },
    [graph, openNoteInEditor]
  );

  const quickResults = useMemo(() => {
    if (!graph) return [];
    const q = quickQuery.trim().toLowerCase();
    return graph.nodes
      .filter((n) => !q || n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q))
      .slice(0, 12);
  }, [graph, quickQuery]);

  if (loading) {
    return (
      <div className="h-dvh w-full flex flex-col bg-[#020204] p-6 gap-4">
        <div className="h-8 w-44 rounded-lg bg-zinc-900 animate-pulse" />
        <div className="flex-1 rounded-2xl bg-zinc-950 border border-white/[0.06] animate-pulse" />
      </div>
    );
  }

  if (error || !graph) {
    return (
      <div className="h-dvh w-full flex flex-col items-center justify-center bg-[#020204] text-zinc-200 gap-3 p-6">
        <p className="text-sm text-rose-300">{error || 'Unable to load vault.'}</p>
        <button
          onClick={refreshGraph}
          className="px-4 py-1.5 rounded-full bg-zinc-100 text-zinc-950 font-semibold text-xs cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const effectiveLeftOffset = !cinemaMode && railOpen ? 252 : 0;

  return (
    <div className="h-dvh w-full flex flex-col bg-[#020204] text-zinc-100 overflow-hidden">
      {/* Main Full-Bleed Neural Workspace */}
      <div className="flex-1 relative min-h-0 overflow-hidden">
        <main className="w-full h-full relative overflow-hidden">
          {(viewMode === 'universe' || viewMode === 'split') && graphStyle !== 'matrix' && (
            <div className="w-full h-full">
              <Universe3D
                nodes={filteredNodes}
                edges={filteredEdges}
                style={graphStyle}
                onStyleChange={setGraphStyle}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdge?.id || null}
                onSelectNode={handleSelectNode}
                onSelectEdge={handleSelectEdge}
                onBackgroundClick={handleClearFocusAndExitEditor}
                focusRequest={focusRequest}
                highlightedPath={effectiveHighlightedPath}
                pulseNodeIds={pulseNodeIds}
                bookmarks={graph.bookmarks || []}
                onSaveBookmarks={handleSaveBookmarks}
                leftHudOffset={effectiveLeftOffset}
                rightHudOffset={viewMode === 'split' ? '50%' : inspectorOpen ? '21rem' : '0px'}
                cinemaMode={cinemaMode}
                tourActiveExternal={tourActive}
                onTourChange={setTourActive}
              />
            </div>
          )}

          {/* Matrix Structured Mode */}
          {viewMode === 'universe' && graphStyle === 'matrix' && (
            <MatrixView
              nodes={filteredNodes}
              edges={filteredEdges}
              leftOffset={effectiveLeftOffset}
              selectedNodeId={selectedNodeId}
              onSelectNode={(id) => handleSelectNode(id)}
            />
          )}

          {/* AI Core Interactive HUD Overlay */}
          {viewMode === 'universe' && graphStyle === 'aicore' && !cinemaMode && (
            <AICoreOverlay
              graph={graph}
              leftOffset={effectiveLeftOffset}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onFocusNode={handleFocusNode3D}
              onOpenProjects={() => setViewMode('projects')}
              onOpenAnalytics={() => setViewMode('analytics')}
              onOpenTerminal={() => setTerminalOpen(true)}
            />
          )}

          {/* Zero-Resize GPU-Composited Split Markdown Editor Overlay */}
          {(viewMode === 'universe' || viewMode === 'split') && !cinemaMode && (
            <div
              aria-hidden={viewMode !== 'split'}
              className={`absolute top-0 right-0 bottom-0 w-1/2 min-w-[340px] z-20 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                viewMode === 'split'
                  ? 'translate-x-0 opacity-100 pointer-events-auto'
                  : 'translate-x-full opacity-0 pointer-events-none'
              }`}
            >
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
            <div
              style={{ paddingLeft: `${effectiveLeftOffset}px` }}
              className="w-full h-full pt-12 transition-[padding] duration-200"
            >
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
            <div
              style={{ paddingLeft: `${effectiveLeftOffset}px` }}
              className="w-full h-full pt-12 transition-[padding] duration-200"
            >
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

        {/* Top-Right Minimal Floating Pill Bar (matches reference) */}
        {!cinemaMode && (
          <div className="pointer-events-none absolute top-3.5 right-3.5 z-30 flex items-center gap-1.5">
            <div className="pointer-events-auto flex items-center gap-1">
              <button
                onClick={() => {
                  setQuickOpen(true);
                  setQuickQuery('');
                }}
                className="px-2.5 py-1.5 rounded-full bg-[#0a0b0f]/95 hover:bg-white/[0.1] border border-white/[0.1] text-zinc-300 hover:text-white text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                title="Search (Ctrl+K or /)"
              >
                <Search className="size-3.5" />
                <span className="hidden sm:inline">Query</span>
              </button>

              {viewMode !== 'universe' ? (
                <button
                  onClick={() => setViewMode('universe')}
                  className="px-2.5 py-1.5 rounded-full bg-zinc-100 text-zinc-950 font-medium text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                >
                  <span>Universe</span>
                </button>
              ) : (
                <button
                  onClick={() => setTourActive((v) => !v)}
                  className={`px-2.5 py-1.5 rounded-full border text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                    tourActive
                      ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                      : 'bg-[#0a0b0f]/95 hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white'
                  }`}
                  title="Cinematic Auto-Tour"
                >
                  <Video className="size-3.5" />
                  <span className="hidden sm:inline">Tour</span>
                </button>
              )}

              <button
                onClick={() => setViewMode((v) => (v === 'split' ? 'universe' : 'split'))}
                className={`px-2.5 py-1.5 rounded-full border text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'split'
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                    : 'bg-[#0a0b0f]/95 hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white'
                }`}
                title="Split Markdown Editor"
              >
                <Columns2 className="size-3.5" />
                <span className="hidden md:inline">Editor</span>
              </button>

              <button
                onClick={() => setViewMode((v) => (v === 'projects' ? 'universe' : 'projects'))}
                className={`px-2.5 py-1.5 rounded-full border text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'projects'
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                    : 'bg-[#0a0b0f]/95 hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white'
                }`}
                title="Project Hub & Kanban"
              >
                <FolderKanban className="size-3.5" />
                <span className="hidden md:inline">Projects</span>
              </button>

              <button
                onClick={() => setViewMode((v) => (v === 'analytics' ? 'universe' : 'analytics'))}
                className={`px-2.5 py-1.5 rounded-full border text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                  viewMode === 'analytics'
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                    : 'bg-[#0a0b0f]/95 hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white'
                }`}
                title="Graph Analytics"
              >
                <Activity className="size-3.5" />
              </button>

              <button
                onClick={() => setTerminalOpen((v) => !v)}
                className={`px-2.5 py-1.5 rounded-full border text-[11px] flex items-center gap-1.5 transition cursor-pointer ${
                  terminalOpen
                    ? 'bg-zinc-100 text-zinc-950 border-zinc-100 font-medium'
                    : 'bg-[#0a0b0f]/95 hover:bg-white/[0.1] border-white/[0.1] text-zinc-300 hover:text-white'
                }`}
                title={`Integrated ${shellName} Terminal (Ctrl+\`)`}
              >
                <Terminal className="size-3.5" />
                <span className="hidden lg:inline">{shellName}</span>
              </button>

              <button
                onClick={() => setCinemaMode(true)}
                className="px-2.5 py-1.5 rounded-full bg-[#0a0b0f]/95 hover:bg-white/[0.1] border border-white/[0.1] text-zinc-300 hover:text-white text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                title="Cinema Mode (C)"
              >
                <Film className="size-3.5" />
                <span className="hidden sm:inline">Cinema</span>
              </button>
            </div>
          </div>
        )}

        {/* Collapsed Rail Expand Pill (matches reference frame 16) */}
        {!cinemaMode && !railOpen && (
          <button
            onClick={() => setRailOpen(true)}
            aria-label="Open navigation rail"
            title="Show Neural Rail"
            className="absolute left-3 top-1/2 -translate-y-1/2 z-30 size-8 rounded-full bg-[#0a0b0f]/95 hover:bg-white/[0.12] border border-white/[0.12] text-zinc-300 hover:text-white flex items-center justify-center shadow-xl cursor-pointer"
          >
            <ChevronRight className="size-4" />
          </button>
        )}

        {/* Floating Left Neural Rail (Zero-Resize GPU-Composited Overlay) */}
        <div
          aria-hidden={cinemaMode || !railOpen}
          className={`absolute top-3 left-3 bottom-3 w-60 z-30 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !cinemaMode && railOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-[112%] opacity-0 pointer-events-none'
          }`}
        >
          <NeuralRail
            graph={graph}
            style={graphStyle}
            onStyleChange={(s) => {
              setGraphStyle(s);
              if (viewMode !== 'universe' && viewMode !== 'split') setViewMode('universe');
            }}
            notesOnly={notesOnly}
            onNotesOnlyChange={setNotesOnly}
            activeProjectFilter={activeProjectFilter}
            onProjectFilterChange={setActiveProjectFilter}
            onOpenSearch={() => {
              setQuickOpen(true);
              setQuickQuery('');
            }}
            onReplayBoot={() => setShowBoot(true)}
            onOpenFileExplorer={() => setFilesDrawerOpen((v) => !v)}
            onFocusNode={handleFocusNode3D}
            onCollapse={() => setRailOpen(false)}
          />
        </div>

        {/* Slide-Over Vault File Explorer Drawer (triggered via Vault Files or 'F') */}
        <div
          aria-hidden={!filesDrawerOpen}
          className={`absolute top-0 left-0 bottom-0 w-72 z-40 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            filesDrawerOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-full opacity-0 pointer-events-none'
          }`}
        >
          <div className="relative h-full w-full">
            <button
              onClick={() => setFilesDrawerOpen(false)}
              aria-label="Close vault files"
              className="absolute top-3 right-3 z-50 p-1 rounded-md bg-white/[0.06] text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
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
                setFilesDrawerOpen(false);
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
                setFilesDrawerOpen(false);
                showToast(`Created ${relPath}`);
              }}
            />
          </div>
        </div>

        {/* Zero-Resize GPU-Composited Right Node / Relation Inspector Overlay */}
        <div
          aria-hidden={!inspectorOpen}
          className={`absolute top-0 right-0 bottom-0 w-84 z-30 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            inspectorOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : 'translate-x-full opacity-0 pointer-events-none'
          }`}
        >
          <InspectorDrawer
            node={selectedNode || lastInspector.node}
            edge={selectedNode ? null : selectedEdge || lastInspector.edge}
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
              const updated = next.edges.find(
                (e) => e.source === payload.source && e.target === payload.target
              );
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
      </div>

      {/* Dockable Integrated System Shell Terminal */}
      <FishTerminal
        open={terminalOpen}
        cwd={terminalCwd}
        vaultPath={graph.vaultPath}
        wsBase={wsBase}
        shellName={shellName}
        onClose={() => setTerminalOpen(false)}
        onChangeCwd={setTerminalCwd}
      />

      {/* Skippable Cinematic Neural Boot Sequence */}
      {showBoot && <BootSequence graph={graph} onComplete={() => setShowBoot(false)} />}

      {/* Animated Quick Switcher Searchbar (Ctrl+K or /) */}
      <div
        onClick={() => setQuickOpen(false)}
        aria-hidden={!quickOpen}
        className={`fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-20 p-4 transition-opacity duration-180 ease-out ${
          quickOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`nv-panel rounded-2xl w-full max-w-lg overflow-hidden border-white/15 shadow-2xl transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            quickOpen ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-[0.96] -translate-y-2'
          }`}
        >
          <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-2">
            <Search className="size-4 text-zinc-400" />
            {quickOpen && (
              <input
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
                placeholder="Jump to any memory node, project, or log..."
                className="flex-1 bg-transparent text-sm text-zinc-100 focus:outline-none"
                autoFocus
              />
            )}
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
                className="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] flex items-center justify-between gap-3 cursor-pointer"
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

      {/* AI Context Pack Modal */}
      {contextPackModal && (
        <div
          onClick={() => setContextPackModal(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="nv-panel rounded-xl w-full max-w-2xl p-5 space-y-3 border-zinc-700 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-zinc-100 text-sm font-semibold">
                <Sparkles className="size-4 text-zinc-400" />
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
            <pre className="max-h-96 overflow-auto text-xs font-mono bg-zinc-950 p-3.5 rounded-lg border border-white/10 text-zinc-200 whitespace-pre-wrap">
              {contextPackModal.content}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(contextPackModal.content);
                  showToast('Context pack copied to clipboard');
                }}
                className="px-4 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer"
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
        <div className="fixed bottom-16 right-5 z-50 nv-panel px-3.5 py-2 rounded-lg border-white/15 text-xs text-zinc-100 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}

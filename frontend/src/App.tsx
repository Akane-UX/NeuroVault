import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Columns2,
  Copy,
  EyeOff,
  FolderKanban,
  LayoutDashboard,
  Network,
  Orbit,
  PanelLeft,
  Search,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import { api } from './api';
import { AnalyticsPanel, type ActivityFeedItem } from './components/AnalyticsPanel';
import { CanvasEditor } from './components/CanvasEditor';
import { CommandPalette, type PaletteCommand } from './components/CommandPalette';
import { FileSidebar } from './components/FileSidebar';
import { FishTerminal } from './components/FishTerminal';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { Graph2DView } from './components/Graph2DView';
import { InspectorDrawer } from './components/InspectorDrawer';
import { MarkdownEditor } from './components/MarkdownEditor';
import { MediaViewerModal } from './components/MediaViewerModal';
import { ProjectHub } from './components/ProjectHub';
import { Universe3D } from './components/Universe3D';
import { isMediaPath } from './utils/media';
import {
  NODE_TYPE_COLORS,
  type CameraBookmark,
  type GraphData,
  type GraphStyle,
  type MemoryEdge,
  type MemoryNode,
  type RecentVaultEntry,
  type ViewMode,
} from './types';

const LAST_STYLE_KEY = 'neurovault:lastGraphStyle';
const VALID_GRAPH_STYLES: ReadonlySet<GraphStyle> = new Set<GraphStyle>([
  'normal',
  'galaxy',
  'sphere',
  'space',
  'brain',
  'helix',
  'tree',
  'orrery',
  'pulsar',
  'cosmicweb',
  'supernova',
  'binary',
  'torus',
  'lattice',
]);

function readSavedStyle(): GraphStyle {
  try {
    const raw = window.localStorage.getItem(LAST_STYLE_KEY) as GraphStyle | null;
    if (raw && VALID_GRAPH_STYLES.has(raw)) return raw;
  } catch {
    // ignore storage errors
  }
  return 'galaxy';
}

export function App() {
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [wsBase, setWsBase] = useState<string>('');
  const [shellName, setShellName] = useState<string>('Terminal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<ViewMode>('universe');
  const [graphStyle, setGraphStyle] = useState<GraphStyle>(readSavedStyle);
  const restoredStyleRef = React.useRef(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [clearMode, setClearMode] = useState(false);
  const [localDepth, setLocalDepth] = useState<0 | 1 | 2>(0);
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
  const [liveActivity, setLiveActivity] = useState<ActivityFeedItem[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);

  const [editorPath, setEditorPath] = useState<string | null>(null);
  const [editorInitialContent, setEditorInitialContent] = useState('');
  const [editorVersion, setEditorVersion] = useState(0);
  const [activeCanvasPath, setActiveCanvasPath] = useState<string | null>(null);
  const [lastInspector, setLastInspector] = useState<{ node: MemoryNode | null; edge: MemoryEdge | null }>({
    node: null,
    edge: null,
  });

  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [recentVaults, setRecentVaults] = useState<RecentVaultEntry[]>([]);
  const [contextPackModal, setContextPackModal] = useState<{ nodeId: string; content: string } | null>(null);
  const [mediaViewerPath, setMediaViewerPath] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const handleStyleChange = useCallback((next: GraphStyle) => {
    setGraphStyle(next);
    try {
      window.localStorage.setItem(LAST_STYLE_KEY, next);
    } catch {
      // ignore storage errors
    }
    api.saveLastStyle(next).catch(() => {});
  }, []);

  const refreshGraph = async () => {
    try {
      const data = await api.getGraph();
      setGraph(data);
      if (!restoredStyleRef.current) {
        restoredStyleRef.current = true;
        if (data.lastStyle && VALID_GRAPH_STYLES.has(data.lastStyle)) {
          setGraphStyle(data.lastStyle);
          try {
            window.localStorage.setItem(LAST_STYLE_KEY, data.lastStyle);
          } catch {
            // ignore
          }
        }
      }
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
    api
      .getRecentVaults()
      .then((res) => setRecentVaults(res.vaults || []))
      .catch(() => {});
  }, []);

  const handleTogglePin = useCallback(async (nodeId: string) => {
    try {
      const res = await api.togglePin(nodeId);
      setGraph((g) => (g ? { ...g, pinned: res.pinned } : g));
    } catch {
      showToast('Failed to update pin');
    }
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
          const ts = new Date().toISOString();
          setLiveActivity((prev) => {
            const added: ActivityFeedItem[] = (msg.nodeIds as string[]).map((id) => ({
              nodeId: id,
              title: id.split('/').pop() || id,
              path: id.endsWith('.canvas') ? id : `${id}.md`,
              timestamp: ts,
              source: 'live',
            }));
            return [...added, ...prev].slice(0, 40);
          });
        }
        refreshGraph();
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [wsBase]);

  const handleCloseEditorToDetail = useCallback(() => {
    setViewMode('universe');
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, []);

  const handleClearFocusAndExitEditor = useCallback(() => {
    if (viewMode === 'split') {
      // Returning from edit mode goes back to the node's detail tab without losing selection
      setViewMode('universe');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      return;
    }
    setSelectedNodeId(null);
    setSelectedEdge(null);
    setHighlightedPath([]);
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [viewMode]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '-' || e.key === '=' || e.key === '0')) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        setQuickOpen(false);
        setGlobalSearchOpen(false);
        setPaletteOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setQuickOpen(false);
        setPaletteOpen(false);
        setGlobalSearchOpen((v) => !v);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen(false);
        setPaletteOpen(false);
        setQuickOpen((v) => !v);
        setQuickQuery('');
      } else if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setTerminalOpen((v) => !v);
      } else if (e.key === 'Escape') {
        if (clearMode) {
          setClearMode(false);
        } else if (quickOpen || globalSearchOpen || paletteOpen || contextPackModal) {
          setQuickOpen(false);
          setGlobalSearchOpen(false);
          setPaletteOpen(false);
          setContextPackModal(null);
        } else {
          handleClearFocusAndExitEditor();
        }
      } else if (
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.toLowerCase() === 'c'
      ) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
          setClearMode((v) => {
            if (!v) setViewMode('universe');
            return !v;
          });
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      const target = e.target as HTMLElement | null;
      const inZoomableCanvas =
        target instanceof HTMLCanvasElement || Boolean(target?.closest?.('[data-canvas-viewport]'));
      if ((e.ctrlKey || e.metaKey) && !inZoomableCanvas) {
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
  }, [clearMode, quickOpen, globalSearchOpen, paletteOpen, contextPackModal, handleClearFocusAndExitEditor]);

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

  const inspectorOpen = !clearMode && (viewMode === 'universe' || viewMode === 'graph2d') && Boolean(selectedNode || selectedEdge);

  useEffect(() => {
    if (selectedNode || selectedEdge) {
      setLastInspector({ node: selectedNode, edge: selectedEdge });
    }
  }, [selectedNode, selectedEdge]);

  const openNoteInEditor = useCallback(async (node: MemoryNode) => {
    if (node.isCanvas || node.path.endsWith('.canvas')) {
      setActiveCanvasPath(node.path);
      setSelectedNodeId(node.id);
      setSelectedEdge(null);
      setViewMode('canvas');
      return;
    }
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

  const openNoteByPath = useCallback(
    (relPath: string) => {
      if (!graph) return;
      const clean = relPath.replace(/^\/+/, '');
      if (isMediaPath(clean)) {
        setMediaViewerPath(clean);
        return;
      }
      if (clean.endsWith('.canvas')) {
        setActiveCanvasPath(clean);
        setViewMode('canvas');
        return;
      }
      const match =
        graph.nodes.find((n) => n.path === clean) ||
        graph.nodes.find((n) => n.path.endsWith('/' + clean)) ||
        graph.nodes.find((n) => n.id === clean.replace(/\.md$/, ''));
      if (match) {
        openNoteInEditor(match);
      } else {
        showToast(`File not found in vault: ${relPath}`);
      }
    },
    [graph, openNoteInEditor]
  );

  const canvasNodes = useMemo(
    () => (graph ? graph.nodes.filter((n) => n.isCanvas || n.path.endsWith('.canvas')) : []),
    [graph]
  );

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

  const paletteCommands = useMemo<PaletteCommand[]>(() => {
    const cmds: PaletteCommand[] = [
      { id: 'view-universe', category: 'View', label: 'Switch to 3D Universe', run: () => setViewMode('universe') },
      { id: 'view-split', category: 'View', label: 'Switch to Split Editor', run: () => setViewMode('split') },
      { id: 'view-canvas', category: 'View', label: 'Open Canvas Workspace', run: () => { setActiveCanvasPath(null); setViewMode('canvas'); } },
      { id: 'view-projects', category: 'View', label: 'Switch to Projects Hub', run: () => setViewMode('projects') },
      { id: 'view-analytics', category: 'View', label: 'Switch to Analytics', run: () => setViewMode('analytics') },
      { id: 'act-search', category: 'Action', label: 'Global Full-Text Content Search', shortcut: 'Ctrl+Shift+F', run: () => setGlobalSearchOpen(true) },
      { id: 'act-quick', category: 'Action', label: 'Quick Switcher (Jump to Node)', shortcut: 'Ctrl+K', run: () => { setQuickOpen(true); setQuickQuery(''); } },
      { id: 'act-clear', category: 'Action', label: 'Toggle Clear Cinematic Mode', shortcut: 'C', run: () => { setViewMode('universe'); setClearMode((v) => !v); } },
      { id: 'act-sidebar', category: 'Action', label: 'Toggle File Sidebar', run: () => setSidebarOpen((v) => !v) },
      { id: 'act-term', category: 'Action', label: `Toggle ${shellName} Terminal`, shortcut: 'Ctrl+`', run: () => setTerminalOpen((v) => !v) },
      { id: 'act-refresh', category: 'Action', label: 'Reload Vault Graph', run: () => { refreshGraph(); showToast('Vault graph refreshed'); } },
      { id: 'local-0', category: 'Local', label: 'Local Graph: Show All Nodes', run: () => { setLocalDepth(0); setViewMode('universe'); } },
      { id: 'local-1', category: 'Local', label: 'Local Graph: 1-Hop Neighborhood', run: () => { setLocalDepth(1); setViewMode('universe'); } },
      { id: 'local-2', category: 'Local', label: 'Local Graph: 2-Hop Neighborhood', run: () => { setLocalDepth(2); setViewMode('universe'); } },
    ];
    const styles: { id: GraphStyle; label: string }[] = [
      { id: 'galaxy', label: 'Galaxy (Spiral)' },
      { id: 'orrery', label: 'Orrery (Planetary System)' },
      { id: 'pulsar', label: 'Pulsar (Bipolar Jets)' },
      { id: 'cosmicweb', label: 'Cosmic Web (Filaments)' },
      { id: 'supernova', label: 'Supernova (Shockwave)' },
      { id: 'binary', label: 'Binary Star' },
      { id: 'space', label: 'Space (Constellations)' },
      { id: 'normal', label: 'Normal (Rust WASM Force 3D)' },
      { id: 'sphere', label: 'Sphere (Fibonacci Globe)' },
      { id: 'brain', label: 'Brain (Neural Cortex)' },
      { id: 'helix', label: 'Helix (DNA Timeline)' },
      { id: 'tree', label: 'Tree (Hierarchy)' },
      { id: 'torus', label: 'Torus (Magnetic)' },
      { id: 'lattice', label: 'Lattice (Quantum Crystal)' },
    ];
    for (const s of styles) {
      cmds.push({
        id: `shape-${s.id}`,
        category: '3D Shape',
        label: `Layout: ${s.label}`,
        keywords: `topology shape 3d ${s.id}`,
        run: () => {
          handleStyleChange(s.id);
          setViewMode('universe');
        },
      });
    }
    for (const cn of canvasNodes) {
      cmds.push({
        id: `canvas-${cn.path}`,
        category: 'Canvas',
        label: `Open ${cn.path}`,
        keywords: `canvas prd ${cn.title}`,
        run: () => {
          setActiveCanvasPath(cn.path);
          setViewMode('canvas');
        },
      });
    }
    if (graph) {
      for (const p of graph.projects) {
        if (p.directory) {
          cmds.push({
            id: `term-${p.id}`,
            category: 'Terminal',
            label: `Open ${shellName} in ${p.name}`,
            keywords: `terminal shell ${p.directory}`,
            run: () => {
              setTerminalCwd(p.directory);
              setTerminalOpen(true);
            },
          });
        }
      }
    }
    return cmds;
  }, [graph, canvasNodes, shellName, handleStyleChange]);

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
    <div className="h-dvh w-full flex flex-col bg-[#0a0b0f] text-zinc-100 overflow-hidden">
      {/* Top Bar */}
      {!clearMode && (
      <header className="h-12 shrink-0 px-3 border-b border-white/[0.08] bg-[#111318] flex items-center justify-between gap-3 z-30">
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle file sidebar"
            className="p-1.5 rounded-lg hover:bg-white/[0.07] text-zinc-400 hover:text-zinc-100 transition duration-100 ease-out active:scale-[0.97] cursor-pointer"
            title="Toggle Sidebar"
          >
            <PanelLeft className="size-4" />
          </button>
          <div className="flex items-center gap-2">
            <div className="size-6 rounded-md bg-[#181b22] border border-white/10 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
                <circle cx="12" cy="12" r="7.5" fill="none" stroke="#a1a1aa" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.65" />
                <path d="M12 6.8 L13.3 10.7 L17.2 12 L13.3 13.3 L12 17.2 L10.7 13.3 L6.8 12 L10.7 10.7 Z" fill="#f4f4f5" />
                <circle cx="12" cy="12" r="1.2" fill="#181b22" />
              </svg>
            </div>
            <span className="text-sm font-semibold text-zinc-100">NeuroVault</span>
          </div>
        </div>

        {/* Center View Switcher */}
        <nav className="flex items-center gap-0.5 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08]">
          <NavBtn active={viewMode === 'universe'} onClick={() => setViewMode('universe')} icon={<Orbit className="size-3.5" />} label="3D Universe" />
          <NavBtn active={viewMode === 'graph2d'} onClick={() => setViewMode('graph2d')} icon={<Network className="size-3.5" />} label="2D Graph" />
          <NavBtn active={viewMode === 'split'} onClick={() => setViewMode('split')} icon={<Columns2 className="size-3.5" />} label="Split Editor" />
          <NavBtn active={viewMode === 'canvas'} onClick={() => setViewMode('canvas')} icon={<LayoutDashboard className="size-3.5" />} label="Canvas" />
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
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer"
          >
            <Search className="size-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Search</span>
            <kbd className="text-[10px] px-1 rounded bg-white/[0.06] text-zinc-400 font-mono">Ctrl+K</kbd>
          </button>

          <button
            onClick={() => {
              setViewMode('universe');
              setClearMode(true);
            }}
            className="px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-zinc-300 hover:text-zinc-100 text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer"
            title="Clear UI for Cinematic View (C)"
          >
            <EyeOff className="size-3.5 text-zinc-400" />
            <span className="hidden sm:inline">Clear</span>
          </button>

          <button
            onClick={() => setTerminalOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-lg border text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer ${
              terminalOpen
                ? 'bg-white/[0.12] border-white/20 text-zinc-100'
                : 'bg-white/[0.05] hover:bg-white/[0.09] border-white/[0.08] text-zinc-300'
            }`}
            title={`Toggle Integrated ${shellName} Terminal (Ctrl+\`)`}
          >
            <Terminal className="size-3.5" />
            <span className="hidden sm:inline">{shellName}</span>
          </button>
        </div>
      </header>
      )}

      {/* Middle Workspace: Full-bleed stage + zero-resize GPU-composited overlay panels */}
      <div className="flex-1 relative min-h-0 overflow-hidden">
        <main className="w-full h-full relative overflow-hidden">
          {(viewMode === 'universe' || viewMode === 'split') && (
            <div className="w-full h-full">
              <Universe3D
                nodes={filteredNodes}
                edges={filteredEdges}
                style={graphStyle}
                onStyleChange={handleStyleChange}
                selectedNodeId={selectedNodeId}
                selectedEdgeId={selectedEdge?.id || null}
                onSelectNode={handleSelectNode}
                onSelectEdge={handleSelectEdge}
                onBackgroundClick={handleClearFocusAndExitEditor}
                focusRequest={focusRequest}
                highlightedPath={highlightedPath}
                pulseNodeIds={pulseNodeIds}
                bookmarks={graph.bookmarks || []}
                onSaveBookmarks={handleSaveBookmarks}
                leftHudOffset={clearMode ? 0 : sidebarOpen ? 256 : 0}
                rightHudOffset={clearMode ? '0px' : viewMode === 'split' ? '50%' : inspectorOpen ? '21rem' : '0px'}
                clearMode={clearMode}
                onExitClearMode={() => setClearMode(false)}
                localDepth={localDepth}
                onLocalDepthChange={setLocalDepth}
              />
            </div>
          )}

          {/* Zero-Resize GPU-Composited Split Markdown Editor Overlay */}
          {(viewMode === 'universe' || viewMode === 'split') && (
            <div
              aria-hidden={viewMode !== 'split'}
              className={`absolute top-0 right-0 bottom-0 w-1/2 min-w-[340px] z-30 shadow-2xl transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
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
                onClose={handleCloseEditorToDetail}
              />
            </div>
          )}

          {viewMode === 'graph2d' && (
            <div className="w-full h-full">
              <Graph2DView
                nodes={filteredNodes}
                edges={filteredEdges}
                selectedNodeId={selectedNodeId}
                onSelectNode={(id) => {
                  setSelectedNodeId(id);
                  if (id) setSelectedEdge(null);
                }}
                onOpenEditor={openNoteInEditor}
                leftHudOffset={sidebarOpen ? 256 : 0}
                rightHudOffset={inspectorOpen ? '21rem' : '0px'}
              />
            </div>
          )}

          {viewMode === 'canvas' && (
            <div className={`w-full h-full transition-[padding] duration-200 ${sidebarOpen ? 'pl-64' : 'pl-0'}`}>
              <CanvasEditor
                canvasNodes={canvasNodes}
                allNodes={graph.nodes}
                activeCanvasPath={activeCanvasPath}
                onSelectCanvasPath={setActiveCanvasPath}
                onSaveCanvas={handleSaveEditorNote}
                onOpenNoteByPath={openNoteByPath}
                onNavigateWikilink={handleNavigateWikilink}
              />
            </div>
          )}

          {viewMode === 'projects' && (
            <div className={`w-full h-full transition-[padding] duration-200 ${sidebarOpen ? 'pl-64' : 'pl-0'}`}>
              <ProjectHub
                projects={graph.projects}
                allNodes={graph.nodes}
                tasks={graph.tasks}
                activeContext={graph.activeContext}
                onFocusProject3D={handleFocusNode3D}
                onOpenTerminalInDir={(dir) => {
                  setTerminalCwd(dir);
                  setTerminalOpen(true);
                }}
                onOpenCanvas={(canvasPath) => {
                  setActiveCanvasPath(canvasPath);
                  setViewMode('canvas');
                }}
                onSaveNote={handleSaveEditorNote}
                onNavigateWikilink={handleNavigateWikilink}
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
                  return res.path;
                }}
              />
            </div>
          )}

          {viewMode === 'analytics' && (
            <div className={`w-full h-full transition-[padding] duration-200 ${sidebarOpen ? 'pl-64' : 'pl-0'}`}>
              <AnalyticsPanel
                analytics={graph.analytics}
                nodes={graph.nodes}
                projects={graph.projects}
                liveActivity={liveActivity}
                onHighlightPath={(ids) => {
                  setHighlightedPath(ids);
                  if (ids.length > 0) {
                    setViewMode('universe');
                    setFocusRequest({ nodeId: ids[0], nonce: Date.now() });
                  }
                }}
                onFocusNode={handleFocusNode3D}
                onOpenEditor={openNoteInEditor}
              />
            </div>
          )}
        </main>

        {/* Zero-Resize GPU-Composited Left File Sidebar Overlay */}
        <div
          aria-hidden={clearMode || !sidebarOpen}
          className={`absolute top-0 left-0 bottom-0 w-64 z-30 transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            !clearMode && sidebarOpen
              ? 'translate-x-0 opacity-100 pointer-events-auto'
              : '-translate-x-full opacity-0 pointer-events-none'
          }`}
        >
          <FileSidebar
            vaultPath={graph.vaultPath}
            vaultName={graph.vaultName}
            recentVaults={recentVaults}
            pinnedIds={graph.pinned || []}
            allNodes={graph.nodes}
            fileTree={graph.fileTree}
            projects={graph.projects}
            selectedNodeId={selectedNodeId}
            activeTypeFilter={activeTypeFilter}
            activeProjectFilter={activeProjectFilter}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onTypeFilterChange={setActiveTypeFilter}
            onProjectFilterChange={setActiveProjectFilter}
            onTogglePin={handleTogglePin}
            onOpenMedia={setMediaViewerPath}
            onSelectNode={(id) => {
              const found = graph.nodes.find((n) => n.id === id);
              if (found && (found.isCanvas || found.path.endsWith('.canvas')) && viewMode === 'canvas') {
                setActiveCanvasPath(found.path);
                setSelectedNodeId(id);
                return;
              }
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
                api
                  .getRecentVaults()
                  .then((res) => setRecentVaults(res.vaults || []))
                  .catch(() => {});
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
            isPinned={Boolean(selectedNode && (graph.pinned || []).includes(selectedNode.id))}
            onTogglePin={handleTogglePin}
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
      </div>

      {/* Dockable Integrated System Shell Terminal */}
      <FishTerminal
        open={!clearMode && terminalOpen}
        cwd={terminalCwd}
        vaultPath={graph.vaultPath}
        wsBase={wsBase}
        shellName={shellName}
        onClose={() => setTerminalOpen(false)}
        onChangeCwd={setTerminalCwd}
      />

      {/* Animated Quick Switcher Searchbar (Ctrl+K) */}
      <div
        onClick={() => setQuickOpen(false)}
        aria-hidden={!quickOpen}
        className={`fixed inset-0 z-50 bg-black/65 flex items-start justify-center pt-20 p-4 transition-opacity duration-180 ease-out ${
          quickOpen ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`nv-panel rounded-xl w-full max-w-lg overflow-hidden border-white/15 shadow-2xl transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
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
              onClick={() => {
                setQuickOpen(false);
                setGlobalSearchOpen(true);
              }}
              className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 shrink-0 cursor-pointer"
              title="Search inside all file contents (Ctrl+Shift+F)"
            >
              In Files
            </button>
            <button
              onClick={() => {
                setQuickOpen(false);
                setPaletteOpen(true);
              }}
              className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 shrink-0 cursor-pointer"
              title="Open Command Palette (Ctrl+Shift+P)"
            >
              Commands
            </button>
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

      {/* Global Full-Text Search Modal (Ctrl+Shift+F) */}
      <GlobalSearchModal
        open={globalSearchOpen}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectMatch={(match) => {
          openNoteByPath(match.path);
          setFocusRequest({ nodeId: match.nodeId, nonce: Date.now() });
        }}
      />

      {/* Command Palette (Ctrl+Shift+P) */}
      <CommandPalette
        open={paletteOpen}
        commands={paletteCommands}
        onClose={() => setPaletteOpen(false)}
      />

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

      {/* Image & Video Lightbox Modal */}
      <MediaViewerModal
        mediaPath={mediaViewerPath}
        onClose={() => setMediaViewerPath(null)}
      />

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-16 right-5 z-50 nv-panel px-3.5 py-2 rounded-lg border-white/15 text-xs text-zinc-100 shadow-xl">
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
    className={`px-3 py-1 rounded-md text-xs font-medium flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-white/[0.12] text-zinc-100 border border-white/15'
        : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
    }`}
  >
    {icon}
    <span>{label}</span>
  </button>
);

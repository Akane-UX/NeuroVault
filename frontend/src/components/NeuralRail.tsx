import React, { useMemo, useState } from 'react';
import {
  Brain,
  ChevronDown,
  ChevronRight,
  FolderOpen,
  Globe,
  Grid3x3,
  Orbit,
  PanelLeftClose,
  Pin,
  RotateCcw,
  Search,
  Sparkles,
  Flame,
} from 'lucide-react';
import type { GraphData, GraphStyle } from '../types';

interface NeuralRailProps {
  graph: GraphData;
  style: GraphStyle;
  onStyleChange: (s: GraphStyle) => void;
  notesOnly: boolean;
  onNotesOnlyChange: (v: boolean) => void;
  activeProjectFilter: string;
  onProjectFilterChange: (p: string) => void;
  onOpenSearch: () => void;
  onReplayBoot: () => void;
  onOpenFileExplorer: () => void;
  onFocusNode: (id: string) => void;
  onCollapse: () => void;
}

const HERO_MODES: { id: GraphStyle; label: string; hotkey: string; icon: React.ReactNode }[] = [
  { id: 'blackhole', label: 'Black Hole', hotkey: '1', icon: <Orbit className="size-3.5" /> },
  { id: 'galaxy', label: 'Galaxy', hotkey: '2', icon: <Sparkles className="size-3.5" /> },
  { id: 'nebula', label: 'Nebula Brain', hotkey: '3', icon: <Flame className="size-3.5" /> },
  { id: 'aicore', label: 'AI Core', hotkey: '4', icon: <Globe className="size-3.5" /> },
  { id: 'anatomy', label: 'Anatomy', hotkey: '5', icon: <Brain className="size-3.5" /> },
  { id: 'matrix', label: 'Matrix', hotkey: '6', icon: <Grid3x3 className="size-3.5" /> },
];

const EXTRA_MODES: { id: GraphStyle; label: string }[] = [
  { id: 'normal', label: 'Force 3D' },
  { id: 'orrery', label: 'Orrery' },
  { id: 'pulsar', label: 'Pulsar' },
  { id: 'cosmicweb', label: 'Cosmic Web' },
  { id: 'supernova', label: 'Supernova' },
  { id: 'binary', label: 'Binary Star' },
  { id: 'sphere', label: 'Sphere' },
  { id: 'space', label: 'Space' },
  { id: 'helix', label: 'DNA Helix' },
  { id: 'tree', label: 'Tree' },
  { id: 'torus', label: 'Torus' },
  { id: 'lattice', label: 'Lattice' },
];

const FOLDER_COLORS = [
  '#facc15',
  '#fb923c',
  '#38bdf8',
  '#34d399',
  '#818cf8',
  '#f472b6',
  '#a78bfa',
  '#2dd4bf',
  '#fb7185',
  '#60a5fa',
];

export const NeuralRail: React.FC<NeuralRailProps> = ({
  graph,
  style,
  onStyleChange,
  notesOnly,
  onNotesOnlyChange,
  activeProjectFilter,
  onProjectFilterChange,
  onOpenSearch,
  onReplayBoot,
  onOpenFileExplorer,
  onFocusNode,
  onCollapse,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);

  const pinnedNodes = useMemo(() => {
    const picks = graph.nodes.filter(
      (n) =>
        n.type === 'moc' ||
        n.id.toLowerCase().includes('memory_index') ||
        n.id.toLowerCase().includes('active_context')
    );
    return picks.slice(0, 4);
  }, [graph.nodes]);

  const folders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graph.nodes) {
      const key = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count], idx) => ({
        name,
        count,
        color: FOLDER_COLORS[idx % FOLDER_COLORS.length],
      }));
  }, [graph.nodes]);

  return (
    <aside className="h-full w-full rounded-2xl bg-[#07080b]/95 border border-white/[0.09] shadow-2xl flex flex-col overflow-hidden select-none">
      {/* Header */}
      <div className="px-3.5 pt-3.5 pb-2.5 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-semibold tracking-[0.12em] uppercase text-zinc-100 truncate">
            NEUROVAULT
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5 truncate">
            Neural Universe · {graph.vaultName}
          </div>
        </div>
        <button
          onClick={onCollapse}
          aria-label="Collapse rail"
          title="Hide Rail"
          className="p-1 rounded-md text-zinc-500 hover:text-zinc-200 hover:bg-white/[0.06] cursor-pointer"
        >
          <PanelLeftClose className="size-3.5" />
        </button>
      </div>

      {/* Primary 6 Modes */}
      <div className="px-2.5 space-y-0.5">
        {HERO_MODES.map((m) => {
          const active = style === m.id;
          return (
            <button
              key={m.id}
              onClick={() => onStyleChange(m.id)}
              className={`w-full px-3 py-1.5 rounded-full text-xs font-medium flex items-center justify-between transition duration-150 cursor-pointer ${
                active
                  ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05]'
              }`}
            >
              <span className="flex items-center gap-2">
                {m.icon}
                <span>{m.label}</span>
              </span>
              <span
                className={`text-[10px] font-mono ${
                  active ? 'text-zinc-600' : 'text-zinc-600'
                }`}
              >
                {m.hotkey}
              </span>
            </button>
          );
        })}

        {/* Expandable More Shapes */}
        <button
          onClick={() => setMoreOpen((v) => !v)}
          className="w-full px-3 py-1 rounded-lg text-[11px] text-zinc-500 hover:text-zinc-200 flex items-center justify-between cursor-pointer"
        >
          <span>More Topologies ({EXTRA_MODES.length})</span>
          {moreOpen ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        </button>
        {moreOpen && (
          <div className="grid grid-cols-2 gap-1 px-1 pb-1.5">
            {EXTRA_MODES.map((m) => (
              <button
                key={m.id}
                onClick={() => onStyleChange(m.id)}
                className={`px-2 py-1 rounded-md text-[10.5px] text-left truncate transition cursor-pointer ${
                  style === m.id
                    ? 'bg-zinc-100 text-zinc-950 font-medium'
                    : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Universe (All) / Notes Only Segmented Switch */}
      <div className="px-3 py-2.5">
        <div className="grid grid-cols-2 p-0.5 rounded-full bg-white/[0.05] border border-white/[0.07] text-[10.5px]">
          <button
            onClick={() => onNotesOnlyChange(false)}
            className={`py-1 rounded-full font-medium transition cursor-pointer ${
              !notesOnly ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Universe (All)
          </button>
          <button
            onClick={() => onNotesOnlyChange(true)}
            className={`py-1 rounded-full font-medium transition cursor-pointer ${
              notesOnly ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Core Only
          </button>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="px-2.5 pb-2 border-b border-white/[0.06] space-y-0.5 text-[11px]">
        <button
          onClick={onOpenSearch}
          className="w-full px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] flex items-center justify-between cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <Search className="size-3.5" />
            <span>Search</span>
          </span>
          <span className="text-[10px] font-mono text-zinc-600">/</span>
        </button>
        <button
          onClick={onOpenFileExplorer}
          className="w-full px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] flex items-center justify-between cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <FolderOpen className="size-3.5" />
            <span>Vault Files</span>
          </span>
          <span className="text-[10px] font-mono text-zinc-600">F</span>
        </button>
        <button
          onClick={onReplayBoot}
          className="w-full px-2.5 py-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.05] flex items-center gap-2 cursor-pointer"
        >
          <RotateCcw className="size-3.5" />
          <span>Replay Boot</span>
        </button>
      </div>

      {/* Scrollable Pinned + Folders List */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3 nv-scroll">
        {pinnedNodes.length > 0 && (
          <div>
            <div className="px-2 mb-1 text-[10px] font-medium uppercase tracking-wider text-zinc-500">
              Pinned
            </div>
            <div className="space-y-0.5">
              {pinnedNodes.map((n) => (
                <button
                  key={n.id}
                  onClick={() => onFocusNode(n.id)}
                  className="w-full px-2 py-1 rounded-md text-[11px] text-zinc-300 hover:text-white hover:bg-white/[0.05] flex items-center gap-2 truncate cursor-pointer"
                >
                  <Pin className="size-3 text-zinc-500 shrink-0" />
                  <span className="truncate">{n.title}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="px-2 mb-1 flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-zinc-500">
            <span>Folders</span>
            {activeProjectFilter !== 'ALL' && (
              <button
                onClick={() => onProjectFilterChange('ALL')}
                className="text-[9.5px] text-zinc-300 hover:text-white normal-case cursor-pointer"
              >
                Show all
              </button>
            )}
          </div>
          <div className="space-y-0.5">
            {folders.map((f) => {
              const active = activeProjectFilter === f.name;
              return (
                <button
                  key={f.name}
                  onClick={() => onProjectFilterChange(active ? 'ALL' : f.name)}
                  className={`w-full px-2 py-1 rounded-md text-[11px] flex items-center justify-between gap-2 transition cursor-pointer ${
                    active
                      ? 'bg-white/[0.1] text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="size-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: f.color }}
                    />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span className="text-[10px] font-mono text-zinc-600 tabular-nums shrink-0">
                    {f.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Footer Telemetry */}
      <div className="px-3.5 py-2 border-t border-white/[0.06] text-[10px] font-mono text-zinc-500 flex items-center justify-between tabular-nums">
        <span>{graph.nodes.length.toLocaleString()} nodes</span>
        <span>{graph.edges.length.toLocaleString()} links</span>
        <span>60 fps</span>
      </div>
    </aside>
  );
};

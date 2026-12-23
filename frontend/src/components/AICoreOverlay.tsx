import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUp,
  Check,
  Database,
  FileText,
  GitBranch,
  Layers,
  Network,
  Search,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { GraphData, MemoryNode } from '../types';

interface AICoreOverlayProps {
  graph: GraphData;
  leftOffset: number;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenProjects: () => void;
  onOpenAnalytics: () => void;
  onOpenTerminal: () => void;
}

type CoreTab = 'overview' | 'memory' | 'connections' | 'activity';

export const AICoreOverlay: React.FC<AICoreOverlayProps> = ({
  graph,
  leftOffset,
  searchQuery,
  onSearchChange,
  onFocusNode,
  onOpenProjects,
  onOpenAnalytics,
  onOpenTerminal,
}) => {
  const [coreTab, setCoreTab] = useState<CoreTab>('overview');

  const topHubs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return graph.nodes
        .filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.id.toLowerCase().includes(q) ||
            n.description.toLowerCase().includes(q)
        )
        .slice(0, 5);
    }
    return [...graph.nodes]
      .sort((a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree))
      .slice(0, 4);
  }, [graph.nodes, searchQuery]);

  const memoryBanks = useMemo(() => {
    const pinned = graph.nodes.filter(
      (n) =>
        n.type === 'moc' ||
        n.id.toLowerCase().includes('memory_index') ||
        n.id.toLowerCase().includes('active_context') ||
        n.type === 'project'
    );
    return pinned.slice(0, 5);
  }, [graph.nodes]);

  const folderBars = useMemo(() => {
    const counts = new Map<string, number>();
    for (const n of graph.nodes) {
      const key = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const max = Math.max(1, ...sorted.map(([, c]) => c));
    return sorted.map(([name, count], idx) => ({
      name: name.length > 8 ? name.slice(0, 7) + '.' : name,
      fullName: name,
      count,
      pct: Math.max(12, Math.round((count / max) * 100)),
      isPeak: idx === 0,
    }));
  }, [graph.nodes]);

  const checks = useMemo(() => {
    const orphanCount = graph.analytics.orphanNodes?.length || 0;
    return [
      {
        title: 'Indexed vault universe',
        sub: `${graph.nodes.length.toLocaleString()} indexed files`,
        ms: '0.2s',
      },
      {
        title: 'Knowledge Graph synced',
        sub: `${graph.edges.length.toLocaleString()} neural synapses`,
        ms: '0.1s',
      },
      {
        title: 'AI Memory loaded',
        sub: `${memoryBanks.length} memory banks ready`,
        ms: '0.1s',
      },
      {
        title: 'Projects tracked',
        sub: `${graph.projects.length} active repositories`,
        ms: '0.1s',
      },
      {
        title: orphanCount === 0 ? 'Zero orphan notes' : `${orphanCount} orphan notes`,
        sub: orphanCount === 0 ? '100% cluster connected' : 'Inspect in Analytics',
        ms: '0.0s',
      },
    ];
  }, [graph, memoryBanks.length]);

  const quickArcIcons = [
    { label: 'Search', icon: <Search className="size-3.5" />, action: () => {} },
    { label: 'Projects', icon: <Layers className="size-3.5" />, action: onOpenProjects },
    { label: 'Graph', icon: <Network className="size-3.5" />, action: () => setCoreTab('connections') },
    { label: 'Memory', icon: <Database className="size-3.5" />, action: () => setCoreTab('memory') },
    { label: 'Analytics', icon: <Activity className="size-3.5" />, action: onOpenAnalytics },
    { label: 'Git', icon: <GitBranch className="size-3.5" />, action: onOpenProjects },
    { label: 'Terminal', icon: <Terminal className="size-3.5" />, action: onOpenTerminal },
  ];

  const renderNoteCard = (n: MemoryNode) => (
    <button
      key={n.id}
      onClick={() => onFocusNode(n.id)}
      className="w-full text-left p-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.06] transition cursor-pointer"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-zinc-100 truncate">{n.title}</span>
        <span className="text-[10px] font-mono text-zinc-500 shrink-0">
          {n.inDegree + n.outDegree} links
        </span>
      </div>
      <div className="text-[10px] text-zinc-400 truncate mt-0.5">
        {n.description || n.path}
      </div>
    </button>
  );

  return (
    <div
      style={{ left: `${leftOffset}px` }}
      className="pointer-events-none absolute inset-y-0 right-0 z-10 overflow-hidden transition-[left] duration-200"
    >
      {/* Subtle curved SVG neural connector lines from cards to center sphere */}
      <svg
        className="hidden xl:block absolute inset-0 w-full h-full pointer-events-none opacity-45"
        viewBox="0 0 1200 720"
        preserveAspectRatio="none"
      >
        <path
          d="M 272 180 C 370 180, 410 310, 505 335"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        <path
          d="M 272 455 C 370 455, 420 400, 505 375"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        <path
          d="M 928 180 C 830 180, 790 310, 695 335"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
        <path
          d="M 928 455 C 830 455, 780 400, 695 375"
          fill="none"
          stroke="rgba(255,255,255,0.22)"
          strokeWidth="1"
        />
      </svg>

      {/* Top-Center Core Mode Switcher */}
      <div className="pointer-events-auto absolute top-3.5 left-1/2 -translate-x-1/2 flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#090a0d] border border-white/[0.1] shadow-xl">
        {(
          [
            { id: 'overview', label: 'Overview', icon: <Sparkles className="size-3" /> },
            { id: 'memory', label: 'Memory', icon: <Database className="size-3" /> },
            { id: 'connections', label: 'Connections', icon: <Network className="size-3" /> },
            { id: 'activity', label: 'Activity', icon: <Activity className="size-3" /> },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            onClick={() => setCoreTab(t.id)}
            className={`px-3 py-1 rounded-full text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
              coreTab === t.id
                ? 'bg-zinc-100 text-zinc-950'
                : 'text-zinc-400 hover:text-zinc-100'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* Orbiting Quick-Action Arc above the 3D Sphere */}
      <div className="hidden lg:flex pointer-events-auto absolute top-[20%] left-1/2 -translate-x-1/2 items-end gap-3">
        {quickArcIcons.map((item, idx) => {
          const mid = (quickArcIcons.length - 1) / 2;
          const dist = Math.abs(idx - mid);
          const yShift = Math.round(dist * dist * 5.5);
          return (
            <button
              key={item.label}
              onClick={item.action}
              style={{ transform: `translateY(${yShift}px)` }}
              title={item.label}
              className="size-8 rounded-full bg-zinc-100/90 hover:bg-white text-zinc-950 flex items-center justify-center shadow-lg transition hover:scale-110 cursor-pointer"
            >
              {item.icon}
            </button>
          );
        })}
      </div>

      {/* Left Column Cards (Now + Vault Activity) */}
      <div className="hidden md:flex flex-col gap-3 w-64 absolute left-4 top-16 pointer-events-auto">
        <div className="rounded-2xl bg-[#0a0b0f]/95 border border-white/[0.09] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <Sparkles className="size-3.5 text-zinc-400" />
              Now
            </span>
            <span className="text-[10px] font-mono text-zinc-500">5 checks</span>
          </div>
          <div className="space-y-1.5">
            {checks.map((c) => (
              <div
                key={c.title}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-white/[0.03] border border-white/[0.05]"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-medium text-zinc-200 truncate">{c.title}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{c.sub}</div>
                </div>
                <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 shrink-0">
                  <span>{c.ms}</span>
                  <Check className="size-3" />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl bg-[#0a0b0f]/95 border border-white/[0.09] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <Activity className="size-3.5 text-zinc-400" />
              Vault Activity
            </span>
            <span className="text-[10px] font-mono text-zinc-500">{graph.nodes.length} items</span>
          </div>
          <div className="h-24 flex items-end justify-between gap-2 px-1">
            {folderBars.map((b) => (
              <div key={b.fullName} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                <span className="text-[9px] font-mono text-zinc-400 tabular-nums">{b.count}</span>
                <div className="w-full h-14 flex items-end justify-center">
                  <div
                    className={`w-full max-w-[26px] rounded-t-md transition-all ${
                      b.isPeak
                        ? 'bg-gradient-to-t from-amber-500 to-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.45)]'
                        : 'bg-white/[0.12]'
                    }`}
                    style={{ height: `${b.pct}%` }}
                    title={`${b.fullName}: ${b.count}`}
                  />
                </div>
                <span className="text-[9px] text-zinc-500 truncate w-full text-center">{b.name}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column Cards (Notes + AI Memory) */}
      <div className="hidden md:flex flex-col gap-3 w-64 absolute right-4 top-16 pointer-events-auto">
        <div className="rounded-2xl bg-[#0a0b0f]/95 border border-white/[0.09] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <FileText className="size-3.5 text-zinc-400" />
              Notes
            </span>
            <span className="text-[10px] font-mono text-zinc-500">
              {searchQuery.trim() ? `${topHubs.length} matches` : `${topHubs.length} top hubs`}
            </span>
          </div>
          <div className="space-y-1.5">
            {topHubs.length > 0 ? (
              topHubs.map(renderNoteCard)
            ) : (
              <div className="text-[11px] text-zinc-500 py-3 text-center">No matching notes</div>
            )}
          </div>
        </div>

        <div className="rounded-2xl bg-[#0a0b0f]/95 border border-white/[0.09] p-3.5 shadow-2xl">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <Database className="size-3.5 text-zinc-400" />
              AI Memory
            </span>
            <span className="text-[10px] font-mono text-zinc-500">{memoryBanks.length} banks</span>
          </div>
          <div className="space-y-1">
            {memoryBanks.map((m) => (
              <button
                key={m.id}
                onClick={() => onFocusNode(m.id)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.05] text-[11px] text-zinc-200 flex items-center gap-2 transition cursor-pointer"
              >
                <span className="size-1.5 rounded-full bg-indigo-400 shrink-0" />
                <span className="truncate">{m.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Live Highlight Search Bar */}
      <div className="pointer-events-auto absolute bottom-5 left-1/2 -translate-x-1/2 w-[92%] max-w-md flex flex-col items-center gap-2">
        <div className="text-[11px] text-zinc-400">
          {searchQuery.trim()
            ? `Highlighting "${searchQuery.trim()}" across NeuroVault`
            : 'Your NeuroVault core — search below to light up notes in 3D.'}
        </div>
        <div className="w-full flex items-center gap-2 px-3 py-2 rounded-full bg-[#0b0c10] border border-white/[0.14] shadow-2xl">
          <span className="text-[11px] font-medium text-zinc-300 px-2 py-0.5 rounded-full bg-white/[0.07] shrink-0">
            NeuroVault
          </span>
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Ask or search NeuroVault..."
            className="flex-1 bg-transparent text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          {searchQuery ? (
            <button
              onClick={() => onSearchChange('')}
              className="text-[10px] text-zinc-400 hover:text-zinc-100 px-1.5 cursor-pointer"
            >
              Clear
            </button>
          ) : (
            <span className="size-6 rounded-full bg-white/[0.08] text-zinc-300 flex items-center justify-center">
              <ArrowUp className="size-3.5" />
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Copy,
  Cpu,
  Crosshair,
  FileEdit,
  Network,
  Route,
  Sparkles,
  Unlink,
} from 'lucide-react';
import { api } from '../api';
import { ProjectAnalyticsChart } from './ProjectAnalyticsChart';
import type { GraphAnalytics, MemoryNode, PathResult, ProjectSummary } from '../types';

export interface ActivityFeedItem {
  nodeId: string;
  title: string;
  path: string;
  timestamp: string;
  source: 'live' | 'vault';
}

interface AnalyticsPanelProps {
  analytics: GraphAnalytics;
  nodes: MemoryNode[];
  projects: ProjectSummary[];
  liveActivity?: ActivityFeedItem[];
  onHighlightPath: (nodeIds: string[]) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenEditor?: (node: MemoryNode) => void;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  analytics,
  nodes,
  projects,
  liveActivity = [],
  onHighlightPath,
  onFocusNode,
  onOpenEditor,
}) => {
  const [fromNode, setFromNode] = useState(nodes[0]?.id || '');
  const [toNode, setToNode] = useState(nodes[1]?.id || '');
  const [pathRes, setPathRes] = useState<PathResult | null>(null);

  const [packNode, setPackNode] = useState(nodes[0]?.id || '');
  const [packDepth, setPackDepth] = useState(1);
  const [packFormat, setPackFormat] = useState<'markdown' | 'json'>('markdown');
  const [packOutput, setPackOutput] = useState('');
  const [copied, setCopied] = useState(false);

  const handleFindPath = async () => {
    if (!fromNode || !toNode) return;
    const res = await api.shortestPath(fromNode, toNode);
    setPathRes(res);
    if (res.found) {
      onHighlightPath(res.nodeIds);
    }
  };

  const handleBuildPack = async () => {
    if (!packNode) return;
    const res = await api.buildContextPack(packNode, packDepth, packFormat);
    setPackOutput(res.content);
  };

  const handleCopyPack = () => {
    navigator.clipboard?.writeText(packOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const orphanCount = analytics.orphanNodes?.length || 0;
  const brokenCount = analytics.brokenLinks?.length || 0;

  const recentFeed = useMemo<ActivityFeedItem[]>(() => {
    const seen = new Set<string>();
    const out: ActivityFeedItem[] = [];
    for (const item of liveActivity) {
      if (seen.has(item.nodeId)) continue;
      seen.add(item.nodeId);
      out.push(item);
    }
    const sorted = [...nodes].sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    for (const n of sorted) {
      if (out.length >= 20) break;
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      out.push({
        nodeId: n.id,
        title: n.title,
        path: n.path,
        timestamp: n.updatedAt || n.createdAt || '',
        source: 'vault',
      });
    }
    return out;
  }, [liveActivity, nodes]);

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#0a0b0f] text-zinc-100 space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Memory Nodes" value={analytics.totalNodes} />
        <StatCard label="Relations" value={analytics.totalEdges} />
        <StatCard label="Orphan Nodes" value={orphanCount} muted={orphanCount === 0} />
        <StatCard label="Broken Links" value={brokenCount} warn={brokenCount > 0} muted={brokenCount === 0} />
      </div>

      {/* 2D Project Node Distribution Diagram */}
      <ProjectAnalyticsChart
        projects={projects}
        nodes={nodes}
        onFocusNode={onFocusNode}
        onOpenEditor={onOpenEditor}
      />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Shortest Path Finder */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Route className="size-3.5 text-zinc-400" />
            <span>Shortest Path</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={fromNode}
              onChange={(e) => setFromNode(e.target.value)}
              className="rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              {nodes.slice(0, 200).map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
            <select
              value={toNode}
              onChange={(e) => setToNode(e.target.value)}
              className="rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              {nodes.slice(0, 200).map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleFindPath}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs transition cursor-pointer"
            >
              Trace in 3D
            </button>
            {pathRes?.found && (
              <button
                onClick={() => {
                  setPathRes(null);
                  onHighlightPath([]);
                }}
                className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs transition cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {pathRes && (
            <div className="text-xs bg-[#0a0b0f] rounded-lg p-3 border border-white/[0.07] space-y-2">
              {!pathRes.found ? (
                <span className="text-zinc-400">No path connects these two nodes.</span>
              ) : (
                <>
                  <div className="text-zinc-300 font-medium text-[11px] font-mono">
                    {pathRes.hops} {pathRes.hops === 1 ? 'hop' : 'hops'}
                  </div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px]">
                    {pathRes.nodeIds.map((id, i) => (
                      <React.Fragment key={id}>
                        <button
                          onClick={() => onFocusNode(id)}
                          className="px-2 py-0.5 rounded bg-white/[0.07] hover:bg-white/[0.14] text-zinc-200 font-mono transition cursor-pointer"
                        >
                          {id}
                        </button>
                        {i < pathRes.nodeIds.length - 1 && <span className="text-zinc-600">-&gt;</span>}
                      </React.Fragment>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* 1-Click AI Context Pack Builder */}
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Sparkles className="size-3.5 text-zinc-400" />
            <span>AI Context Pack</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={packNode}
              onChange={(e) => setPackNode(e.target.value)}
              className="flex-1 min-w-40 rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              {nodes.slice(0, 200).map((n) => (
                <option key={n.id} value={n.id}>
                  {n.title}
                </option>
              ))}
            </select>
            <select
              value={packDepth}
              onChange={(e) => setPackDepth(Number(e.target.value))}
              className="rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              <option value={1}>1-Hop</option>
              <option value={2}>2-Hop</option>
            </select>
            <select
              value={packFormat}
              onChange={(e) => setPackFormat(e.target.value as 'markdown' | 'json')}
              className="rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              <option value="markdown">Markdown</option>
              <option value="json">JSON</option>
            </select>
            <button
              onClick={handleBuildPack}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs transition cursor-pointer"
            >
              Build
            </button>
          </div>
          {packOutput && (
            <div className="space-y-2">
              <pre className="max-h-44 overflow-auto text-[11px] font-mono bg-[#0a0b0f] p-3 rounded-lg border border-white/[0.07] text-zinc-300 whitespace-pre-wrap">
                {packOutput}
              </pre>
              <button
                onClick={handleCopyPack}
                className="px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.08] text-zinc-200 text-xs flex items-center gap-1.5 transition cursor-pointer"
              >
                <Copy className="size-3.5 text-zinc-400" />
                <span>{copied ? 'Copied' : 'Copy Context'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Top Hubs, Orphans, Broken Links & MCP Bridge */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Network className="size-3.5 text-zinc-400" />
              <span>Top Hubs</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-500">
              {(analytics.topHubs || []).length}
            </span>
          </div>
          <div className="space-y-0.5 max-h-56 overflow-y-auto">
            {(analytics.topHubs || []).map((h) => (
              <button
                key={h.nodeId}
                onClick={() => onFocusNode(h.nodeId)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-xs flex justify-between items-center gap-2 transition cursor-pointer"
              >
                <span className="text-zinc-200 truncate">{h.title}</span>
                <span className="text-[11px] font-mono tabular-nums text-zinc-400 shrink-0">
                  {h.degree}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <Unlink className="size-3.5 text-zinc-400" />
              <span>Orphan Nodes</span>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-zinc-500">{orphanCount}</span>
          </div>
          <div className="space-y-0.5 max-h-56 overflow-y-auto">
            {(analytics.orphanNodes || []).slice(0, 40).map((id) => (
              <button
                key={id}
                onClick={() => onFocusNode(id)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-xs text-zinc-300 hover:text-zinc-100 truncate transition cursor-pointer"
              >
                {id}
              </button>
            ))}
            {orphanCount === 0 && (
              <p className="text-xs text-zinc-500 pt-1">No orphan nodes found.</p>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Cpu className="size-3.5 text-zinc-400" />
            <span>Local MCP Bridge</span>
          </div>
          <p className="text-xs text-zinc-400 leading-relaxed">
            Localhost endpoints for querying the semantic graph, shortest paths, and context packs:
          </p>
          <div className="space-y-1 text-[11px] font-mono text-zinc-300 bg-[#0a0b0f] p-2.5 rounded-lg border border-white/[0.07]">
            <div>GET  /api/mcp/tools</div>
            <div>POST /api/mcp/call</div>
            <div>GET  /api/context-pack</div>
          </div>
          {brokenCount > 0 && (
            <div className="pt-1 border-t border-white/[0.06]">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-300 font-medium mb-1.5">
                <AlertTriangle className="size-3.5 text-zinc-400" />
                <span>Broken Wikilinks ({brokenCount})</span>
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto text-[11px] font-mono text-zinc-500">
                {analytics.brokenLinks.slice(0, 8).map((b, i) => (
                  <div key={i} className="truncate">
                    <span className="text-zinc-400">{b.sourceId}</span> -&gt;{' '}
                    <span className="text-zinc-300">[[{b.targetRaw}]]</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* AI Memory Activity Feed (Recent Changes & Live fsnotify Events) */}
      <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <Clock className="size-3.5 text-zinc-400" />
            <span>AI Memory Activity Feed</span>
          </div>
          <span className="text-[11px] font-mono text-zinc-500">
            {liveActivity.length > 0 ? `${liveActivity.length} live updates` : 'Recent changes'}
          </span>
        </div>

        <div className="divide-y divide-white/[0.05] max-h-72 overflow-y-auto">
          {recentFeed.map((item) => {
            const nodeObj = nodes.find((n) => n.id === item.nodeId);
            const timeLabel = item.timestamp ? item.timestamp.replace('T', ' ').slice(0, 16) : '';
            return (
              <div
                key={`${item.source}:${item.nodeId}:${item.timestamp}`}
                className="py-2 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-zinc-200 truncate">{item.title}</span>
                    {item.source === 'live' && (
                      <span className="text-[9.5px] font-mono uppercase px-1.5 py-0.5 rounded bg-white/[0.1] text-zinc-100 shrink-0">
                        Live
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] font-mono text-zinc-500 truncate mt-0.5">
                    {item.path}
                    {timeLabel ? ` · ${timeLabel}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {nodeObj && onOpenEditor && (
                    <button
                      onClick={() => onOpenEditor(nodeObj)}
                      className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-zinc-100 text-[11px] flex items-center gap-1 transition cursor-pointer"
                      title="Open in Editor / Canvas"
                    >
                      <FileEdit className="size-3" />
                      <span className="hidden sm:inline">Open</span>
                    </button>
                  )}
                  <button
                    onClick={() => onFocusNode(item.nodeId)}
                    className="px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-zinc-200 text-[11px] flex items-center gap-1 transition cursor-pointer"
                    title="Fly to Node in 3D"
                  >
                    <Crosshair className="size-3" />
                    <span>3D</span>
                  </button>
                </div>
              </div>
            );
          })}
          {recentFeed.length === 0 && (
            <div className="py-4 text-xs text-zinc-500">No recent vault activity recorded yet.</div>
          )}
        </div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ label: string; value: number; warn?: boolean; muted?: boolean }> = ({
  label,
  value,
  warn = false,
  muted = false,
}) => (
  <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4">
    <div className="text-[11px] font-medium text-zinc-400">{label}</div>
    <div
      className={`text-2xl font-semibold mt-1 font-mono tabular-nums ${
        warn ? 'text-rose-300/90' : muted ? 'text-zinc-500' : 'text-zinc-100'
      }`}
    >
      {value.toLocaleString()}
    </div>
  </div>
);

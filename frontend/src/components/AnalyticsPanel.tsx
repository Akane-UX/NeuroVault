import React, { useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Cpu,
  Network,
  Route,
  Sparkles,
  Unlink,
} from 'lucide-react';
import { api } from '../api';
import type { GraphAnalytics, MemoryNode, PathResult } from '../types';

interface AnalyticsPanelProps {
  analytics: GraphAnalytics;
  nodes: MemoryNode[];
  onHighlightPath: (nodeIds: string[]) => void;
  onFocusNode: (nodeId: string) => void;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  analytics,
  nodes,
  onHighlightPath,
  onFocusNode,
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

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#06080f] space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard label="Total Memory Nodes" value={analytics.totalNodes} accent="text-cyan-300" />
        <StatCard label="Semantic Relations" value={analytics.totalEdges} accent="text-indigo-300" />
        <StatCard label="Orphan Nodes" value={analytics.orphanNodes?.length || 0} accent="text-amber-300" />
        <StatCard label="Broken Wikilinks" value={analytics.brokenLinks?.length || 0} accent="text-rose-300" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Shortest Path Finder */}
        <div className="nv-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-cyan-300">
            <Route className="size-4" />
            <span>Shortest Path Finder</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              value={fromNode}
              onChange={(e) => setFromNode(e.target.value)}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-100"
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
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-100"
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
              className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-semibold text-xs cursor-pointer"
            >
              Trace in 3D
            </button>
            {pathRes?.found && (
              <button
                onClick={() => {
                  setPathRes(null);
                  onHighlightPath([]);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>
          {pathRes && (
            <div className="text-xs bg-slate-950/70 rounded-xl p-3 border border-slate-800 space-y-1.5">
              {!pathRes.found ? (
                <span className="text-rose-300">No path connects these two nodes.</span>
              ) : (
                <>
                  <div className="text-amber-300 font-semibold">Found in {pathRes.hops} hops:</div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px]">
                    {pathRes.nodeIds.map((id, i) => (
                      <React.Fragment key={id}>
                        <button
                          onClick={() => onFocusNode(id)}
                          className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                        >
                          {id}
                        </button>
                        {i < pathRes.nodeIds.length - 1 && <span className="text-slate-500">→</span>}
                      </React.Fragment>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {/* 1-Click AI Context Pack Builder */}
        <div className="nv-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase text-cyan-300">
            <Sparkles className="size-4" />
            <span>AI Context Pack Builder</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              value={packNode}
              onChange={(e) => setPackNode(e.target.value)}
              className="flex-1 min-w-40 rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-100"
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
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-100"
            >
              <option value={1}>1-Hop</option>
              <option value={2}>2-Hop</option>
            </select>
            <select
              value={packFormat}
              onChange={(e) => setPackFormat(e.target.value as 'markdown' | 'json')}
              className="rounded-lg bg-slate-950 border border-slate-700 px-2 py-1.5 text-xs text-slate-100"
            >
              <option value="markdown">Markdown</option>
              <option value="json">JSON</option>
            </select>
            <button
              onClick={handleBuildPack}
              className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-zinc-950 font-semibold text-xs cursor-pointer"
            >
              Build
            </button>
          </div>
          {packOutput && (
            <div className="space-y-2">
              <pre className="max-h-44 overflow-auto text-[11px] font-mono bg-slate-950 p-3 rounded-xl border border-slate-800 text-slate-300 whitespace-pre-wrap">
                {packOutput}
              </pre>
              <button
                onClick={handleCopyPack}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-200 text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copied ? 'Copied to Clipboard!' : 'Copy Prompt Context'}</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Top Hubs, Orphans, Broken Links & MCP Bridge */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="nv-glass rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
            <Network className="w-4 h-4" />
            <span>Top Hub Nodes</span>
          </div>
          <div className="space-y-1 max-h-56 overflow-y-auto">
            {(analytics.topHubs || []).map((h) => (
              <button
                key={h.nodeId}
                onClick={() => onFocusNode(h.nodeId)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800/80 text-xs flex justify-between items-center cursor-pointer"
              >
                <span className="text-slate-200 truncate">{h.title}</span>
                <span className="text-[11px] font-mono text-cyan-400">{h.degree} links</span>
              </button>
            ))}
          </div>
        </div>

        <div className="nv-glass rounded-2xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
            <Unlink className="w-4 h-4" />
            <span>Orphan Nodes ({analytics.orphanNodes?.length || 0})</span>
          </div>
          <div className="space-y-1 max-h-56 overflow-y-auto">
            {(analytics.orphanNodes || []).slice(0, 40).map((id) => (
              <button
                key={id}
                onClick={() => onFocusNode(id)}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-slate-800/80 text-xs text-slate-300 truncate cursor-pointer"
              >
                {id}
              </button>
            ))}
            {(analytics.orphanNodes?.length || 0) === 0 && (
              <p className="text-xs text-emerald-400">Zero orphan nodes — clean graph!</p>
            )}
          </div>
        </div>

        <div className="nv-glass rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
            <Cpu className="w-4 h-4" />
            <span>Local MCP / Agent Bridge</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            AI agents can query NeuroVault&apos;s semantic graph, shortest paths, and relation descriptions over localhost:
          </p>
          <div className="space-y-1.5 text-[11px] font-mono text-cyan-300 bg-slate-950 p-2.5 rounded-xl border border-slate-800">
            <div>GET  /api/mcp/tools</div>
            <div>POST /api/mcp/call</div>
            <div>GET  /api/context-pack</div>
          </div>
          {(analytics.brokenLinks?.length || 0) > 0 && (
            <div className="pt-1">
              <div className="flex items-center gap-1.5 text-[11px] text-rose-300 font-semibold mb-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Sample Broken Wikilinks</span>
              </div>
              <div className="space-y-1 max-h-24 overflow-y-auto text-[11px] text-slate-400">
                {analytics.brokenLinks.slice(0, 8).map((b, i) => (
                  <div key={i} className="truncate">
                    {b.sourceId} → <span className="text-rose-300">[[{b.targetRaw}]]</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const StatCard: React.FC<{ label: string; value: number; accent: string }> = ({ label, value, accent }) => (
  <div className="nv-panel rounded-lg p-4">
    <div className="text-[11px] uppercase text-zinc-400">{label}</div>
    <div className={`text-2xl font-bold mt-1 font-mono tabular-nums ${accent}`}>{value}</div>
  </div>
);

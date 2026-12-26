import React, { useMemo, useState } from 'react';
import {
  BarChart2,
  BarChart3,
  Crosshair,
  FileEdit,
  PieChart,
} from 'lucide-react';
import type { MemoryNode, ProjectSummary } from '../types';

type ChartShape = 'bar' | 'column' | 'radial';
type RenderStyle = 'flat' | 'nodes';
type SortMetric = 'total' | 'logs';

interface ProjectAnalyticsChartProps {
  projects: ProjectSummary[];
  nodes: MemoryNode[];
  onFocusNode: (nodeId: string) => void;
  onOpenEditor?: (node: MemoryNode) => void;
}

interface ProjectBucket {
  project: ProjectSummary;
  nodes: MemoryNode[];
  logs: MemoryNode[];
  docs: MemoryNode[];
  canvases: MemoryNode[];
  total: number;
}

function getNodeKind(n: MemoryNode): 'canvas' | 'log' | 'doc' {
  if (n.isCanvas || n.path.endsWith('.canvas')) return 'canvas';
  if (n.type === 'log') return 'log';
  return 'doc';
}

export const ProjectAnalyticsChart: React.FC<ProjectAnalyticsChartProps> = ({
  projects,
  nodes,
  onFocusNode,
  onOpenEditor,
}) => {
  const [chartShape, setChartShape] = useState<ChartShape>('bar');
  const [renderStyle, setRenderStyle] = useState<RenderStyle>('flat');
  const [sortMetric, setSortMetric] = useState<SortMetric>('total');
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [hoveredNode, setHoveredNode] = useState<{ project: string; node: MemoryNode } | null>(null);

  const buckets = useMemo<ProjectBucket[]>(() => {
    const list: ProjectBucket[] = projects.map((proj) => {
      const pidLower = proj.id.toLowerCase();
      const pnameLower = proj.name.toLowerCase();
      const logsPrefix = `logs/${pidLower}/`;
      const canvasPathLower = (proj.canvasPath || '').toLowerCase();
      const dirSegments = (proj.directory || '').replace(/\/+$/, '').split('/').filter(Boolean);
      const dirTailLower = dirSegments.length > 0 ? dirSegments[dirSegments.length - 1].toLowerCase() : '';
      const vaultSubPrefix =
        dirTailLower && dirTailLower !== 'ai_memory' && dirTailLower !== 'github_project'
          ? `${dirTailLower}/`
          : '';

      const matched = nodes.filter((n) => {
        if (n.id === proj.nodeId || n.path === proj.path) return true;
        const np = (n.project || '').toLowerCase();
        if (np && (np === pidLower || np === pnameLower)) return true;
        const pathLower = n.path.toLowerCase();
        if (pathLower.startsWith(logsPrefix)) return true;
        if (vaultSubPrefix && pathLower.startsWith(vaultSubPrefix)) return true;
        if (canvasPathLower && pathLower === canvasPathLower) return true;
        if (n.isCanvas && pathLower.includes(pidLower)) return true;
        return false;
      });

      const logs: MemoryNode[] = [];
      const docs: MemoryNode[] = [];
      const canvases: MemoryNode[] = [];

      const sortedNodes = [...matched].sort((a, b) => {
        const rank = (n: MemoryNode) => {
          if (n.id === proj.nodeId) return 0;
          const k = getNodeKind(n);
          if (k === 'doc') return 1;
          if (k === 'canvas') return 2;
          return 3;
        };
        const ra = rank(a);
        const rb = rank(b);
        if (ra !== rb) return ra - rb;
        return (b.updatedAt || b.path).localeCompare(a.updatedAt || a.path);
      });

      for (const n of sortedNodes) {
        const k = getNodeKind(n);
        if (k === 'log') logs.push(n);
        else if (k === 'canvas') canvases.push(n);
        else docs.push(n);
      }

      return {
        project: proj,
        nodes: sortedNodes,
        logs,
        docs,
        canvases,
        total: sortedNodes.length,
      };
    });

    return list.sort((a, b) => {
      if (sortMetric === 'logs') {
        if (b.logs.length !== a.logs.length) return b.logs.length - a.logs.length;
        if (b.total !== a.total) return b.total - a.total;
      } else {
        if (b.total !== a.total) return b.total - a.total;
        if (b.logs.length !== a.logs.length) return b.logs.length - a.logs.length;
      }
      return a.project.name.localeCompare(b.project.name);
    });
  }, [projects, nodes, sortMetric]);

  const maxCount = useMemo(() => {
    if (buckets.length === 0) return 1;
    return Math.max(
      1,
      ...buckets.map((b) => (sortMetric === 'logs' ? b.logs.length : b.total))
    );
  }, [buckets, sortMetric]);

  const totalProjectNodes = useMemo(
    () => buckets.reduce((acc, b) => acc + (sortMetric === 'logs' ? b.logs.length : b.total), 0),
    [buckets, sortMetric]
  );

  const hoveredBucket = useMemo(
    () => (hoveredProjectId ? buckets.find((b) => b.project.id === hoveredProjectId) || null : null),
    [buckets, hoveredProjectId]
  );

  const shapeButtons: Array<{ id: ChartShape; label: string; icon: React.ReactNode }> = [
    { id: 'bar', label: 'Bar', icon: <BarChart2 className="size-3.5" /> },
    { id: 'column', label: 'Column', icon: <BarChart3 className="size-3.5" /> },
    { id: 'radial', label: 'Radial', icon: <PieChart className="size-3.5" /> },
  ];

  return (
    <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-4">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
            <BarChart3 className="size-3.5 text-zinc-400" />
            <span>Project Node Distribution (2D)</span>
            <span className="text-[10.5px] font-mono font-normal text-zinc-500">
              {buckets.length} projects · {totalProjectNodes} {sortMetric === 'logs' ? 'logs' : 'nodes'}
            </span>
          </div>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Ordered by volume. Switch between Flat statistical shapes and Node-composed shapes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Shape Selector */}
          <div className="flex items-center rounded-lg bg-[#0a0b0f] border border-white/[0.08] p-0.5">
            {shapeButtons.map((btn) => (
              <button
                key={btn.id}
                onClick={() => {
                  setChartShape(btn.id);
                  setHoveredNode(null);
                  setHoveredProjectId(null);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition cursor-pointer ${
                  chartShape === btn.id
                    ? 'bg-white/[0.12] text-zinc-100'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {btn.icon}
                <span>{btn.label}</span>
              </button>
            ))}
          </div>

          {/* 2-Option Render Style Toggle: Flat vs Nodes */}
          <div className="flex items-center rounded-lg bg-[#0a0b0f] border border-white/[0.08] p-0.5">
            <button
              onClick={() => {
                setRenderStyle('flat');
                setHoveredNode(null);
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                renderStyle === 'flat'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Flat
            </button>
            <button
              onClick={() => {
                setRenderStyle('nodes');
                setHoveredNode(null);
              }}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                renderStyle === 'nodes'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Nodes
            </button>
          </div>

          {/* Metric Toggle */}
          <div className="flex items-center rounded-lg bg-[#0a0b0f] border border-white/[0.08] p-0.5">
            <button
              onClick={() => setSortMetric('total')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                sortMetric === 'total'
                  ? 'bg-white/[0.12] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setSortMetric('logs')}
              className={`px-2 py-1 rounded-md text-[11px] font-medium transition cursor-pointer ${
                sortMetric === 'logs'
                  ? 'bg-white/[0.12] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Logs
            </button>
          </div>
        </div>
      </div>

      {/* Legend & Hover Readout */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-zinc-400 border-b border-white/[0.06] pb-2.5">
        <div className="flex items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="inline-block size-2 rounded-full bg-zinc-200" />
            <span>Logs</span>
          </span>
          {sortMetric === 'total' && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-[2px] bg-zinc-500" />
                <span>Docs / Notes</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block size-2 rounded-[2px] border border-zinc-400 bg-transparent" />
                <span>Canvas</span>
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 min-h-[20px] font-mono text-[10.5px]">
          {hoveredNode ? (
            <div className="flex items-center gap-2 text-zinc-300">
              <span className="text-zinc-500">{hoveredNode.project}</span>
              <span className="text-zinc-600">/</span>
              <span className="text-zinc-100 truncate max-w-[240px]">{hoveredNode.node.title}</span>
              <span className="text-[9.5px] uppercase px-1.5 py-0.5 rounded bg-white/[0.08] text-zinc-300">
                {getNodeKind(hoveredNode.node)}
              </span>
            </div>
          ) : hoveredBucket ? (
            <div className="flex items-center gap-2 text-zinc-300">
              <span className="text-zinc-100">{hoveredBucket.project.name}</span>
              <span className="text-zinc-500">
                {hoveredBucket.logs.length} logs · {hoveredBucket.docs.length} docs · {hoveredBucket.canvases.length} canvas
              </span>
            </div>
          ) : (
            <span className="text-zinc-600">
              {renderStyle === 'nodes'
                ? 'Hover any node dot to inspect · Click for 3D · Double-click to open'
                : 'Hover any bar or segment to inspect · Click to focus in 3D'}
            </span>
          )}
        </div>
      </div>

      {/* Chart Body */}
      {buckets.length === 0 ? (
        <div className="py-10 text-center text-xs text-zinc-500">
          No projects detected in this vault.
        </div>
      ) : (
        <div className="w-full space-y-2">
          {chartShape === 'bar' && (
            <HorizontalBarChart
              buckets={buckets}
              maxCount={maxCount}
              sortMetric={sortMetric}
              renderStyle={renderStyle}
              totalProjectNodes={totalProjectNodes}
              hoveredProjectId={hoveredProjectId}
              hoveredNode={hoveredNode}
              onHoverProject={setHoveredProjectId}
              onHoverNode={setHoveredNode}
              onFocusNode={onFocusNode}
              onOpenEditor={onOpenEditor}
            />
          )}

          {chartShape === 'column' && (
            <VerticalColumnChart
              buckets={buckets}
              maxCount={maxCount}
              sortMetric={sortMetric}
              renderStyle={renderStyle}
              hoveredProjectId={hoveredProjectId}
              hoveredNode={hoveredNode}
              onHoverProject={setHoveredProjectId}
              onHoverNode={setHoveredNode}
              onFocusNode={onFocusNode}
              onOpenEditor={onOpenEditor}
            />
          )}

          {chartShape === 'radial' && (
            <RadialDistributionChart
              buckets={buckets}
              sortMetric={sortMetric}
              renderStyle={renderStyle}
              totalProjectNodes={totalProjectNodes}
              hoveredProjectId={hoveredProjectId}
              hoveredNode={hoveredNode}
              onHoverProject={setHoveredProjectId}
              onHoverNode={setHoveredNode}
              onFocusNode={onFocusNode}
              onOpenEditor={onOpenEditor}
            />
          )}

          {/* Quick Action Footer when hovering a specific node in Nodes mode */}
          {renderStyle === 'nodes' && hoveredNode && (
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-[#0a0b0f] border border-white/[0.08] text-xs">
              <div className="min-w-0 flex items-center gap-2">
                <span className="font-medium text-zinc-100 truncate">{hoveredNode.node.title}</span>
                <span className="text-[10.5px] font-mono text-zinc-500 truncate">
                  {hoveredNode.node.path}
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenEditor && (
                  <button
                    onClick={() => onOpenEditor(hoveredNode.node)}
                    className="px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <FileEdit className="size-3" />
                    <span>Open</span>
                  </button>
                )}
                <button
                  onClick={() => onFocusNode(hoveredNode.node.id)}
                  className="px-2 py-0.5 rounded bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Crosshair className="size-3" />
                  <span>3D</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 1. Horizontal Bar Chart (Flat vs Node-Composed)                            */
/* -------------------------------------------------------------------------- */

const HorizontalBarChart: React.FC<{
  buckets: ProjectBucket[];
  maxCount: number;
  sortMetric: SortMetric;
  renderStyle: RenderStyle;
  totalProjectNodes: number;
  hoveredProjectId: string | null;
  hoveredNode: { project: string; node: MemoryNode } | null;
  onHoverProject: (id: string | null) => void;
  onHoverNode: (item: { project: string; node: MemoryNode } | null) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenEditor?: (node: MemoryNode) => void;
}> = ({
  buckets,
  maxCount,
  sortMetric,
  renderStyle,
  totalProjectNodes,
  hoveredProjectId,
  hoveredNode,
  onHoverProject,
  onHoverNode,
  onFocusNode,
  onOpenEditor,
}) => {
  return (
    <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
      {buckets.map((b, idx) => {
        const displayNodes = sortMetric === 'logs' ? b.logs : b.nodes;
        const value = displayNodes.length;
        const widthPct = maxCount > 0 ? (value / maxCount) * 100 : 0;
        const sharePct = totalProjectNodes > 0 ? Math.round((value / totalProjectNodes) * 100) : 0;
        const logPct = value > 0 ? (b.logs.length / value) * 100 : 0;
        const docPct = sortMetric === 'total' && value > 0 ? (b.docs.length / value) * 100 : 0;
        const canvasPct = sortMetric === 'total' && value > 0 ? (b.canvases.length / value) * 100 : 0;
        const isHovered = hoveredProjectId === b.project.id;

        if (renderStyle === 'flat') {
          return (
            <button
              key={b.project.id}
              onMouseEnter={() => onHoverProject(b.project.id)}
              onMouseLeave={() => onHoverProject(null)}
              onClick={() => onFocusNode(b.project.nodeId)}
              className={`w-full text-left flex items-center gap-3 px-2 py-1.5 rounded-lg transition cursor-pointer ${
                isHovered ? 'bg-white/[0.06]' : 'hover:bg-white/[0.04]'
              }`}
            >
              <span className="w-5 text-[10px] font-mono text-zinc-500 text-right shrink-0">
                {String(idx + 1).padStart(2, '0')}
              </span>
              <span className="w-36 sm:w-44 text-xs text-zinc-200 truncate shrink-0">
                {b.project.name}
              </span>
              <div className="flex-1 h-4 rounded bg-[#0a0b0f] border border-white/[0.06] overflow-hidden flex items-center">
                <div
                  className="h-full flex transition-all duration-300 ease-out"
                  style={{ width: `${Math.max(value > 0 ? 1.5 : 0, widthPct)}%` }}
                >
                  {logPct > 0 && <div className="h-full bg-zinc-200/90" style={{ width: `${logPct}%` }} />}
                  {docPct > 0 && <div className="h-full bg-zinc-500/85" style={{ width: `${docPct}%` }} />}
                  {canvasPct > 0 && (
                    <div
                      className="h-full bg-zinc-400/50 border-l border-zinc-200/40"
                      style={{ width: `${canvasPct}%` }}
                    />
                  )}
                </div>
              </div>
              <div className="w-20 flex items-center justify-end gap-2 shrink-0 font-mono tabular-nums">
                <span className="text-xs font-semibold text-zinc-100">{value}</span>
                <span className="text-[10px] text-zinc-500 w-8 text-right">{sharePct}%</span>
              </div>
            </button>
          );
        }

        // Node-composed Horizontal Bar
        return (
          <div
            key={b.project.id}
            onMouseEnter={() => onHoverProject(b.project.id)}
            onMouseLeave={() => {
              onHoverProject(null);
              onHoverNode(null);
            }}
            className={`w-full flex items-center gap-3 px-2 py-1.5 rounded-lg transition ${
              isHovered ? 'bg-white/[0.05]' : 'hover:bg-white/[0.03]'
            }`}
          >
            <span className="w-5 text-[10px] font-mono text-zinc-500 text-right shrink-0">
              {String(idx + 1).padStart(2, '0')}
            </span>
            <button
              onClick={() => onFocusNode(b.project.nodeId)}
              className="w-36 sm:w-44 text-left text-xs text-zinc-200 hover:text-white truncate shrink-0 cursor-pointer"
            >
              {b.project.name}
            </button>
            <div className="flex-1 min-h-[20px] rounded bg-[#0a0b0f] border border-white/[0.06] px-2 py-1 flex flex-wrap items-center gap-1">
              {displayNodes.length === 0 ? (
                <span className="text-[10px] font-mono text-zinc-600">—</span>
              ) : (
                displayNodes.map((n) => {
                  const kind = getNodeKind(n);
                  const isActive = hoveredNode?.node.id === n.id;
                  return (
                    <button
                      key={n.id}
                      onMouseEnter={() => onHoverNode({ project: b.project.name, node: n })}
                      onClick={() => onFocusNode(n.id)}
                      onDoubleClick={() => onOpenEditor?.(n)}
                      title={`${n.title} (${n.path})`}
                      className={`transition-transform duration-100 cursor-pointer flex items-center justify-center ${
                        isActive ? 'scale-135' : 'hover:scale-125'
                      }`}
                    >
                      {kind === 'log' ? (
                        <span
                          className={`block size-2 rounded-full ${
                            isActive ? 'bg-white ring-2 ring-white/40' : 'bg-zinc-200/90 hover:bg-white'
                          }`}
                        />
                      ) : kind === 'canvas' ? (
                        <span
                          className={`block size-2 rounded-[2px] border ${
                            isActive ? 'border-white bg-white/30' : 'border-zinc-300/80 hover:border-white'
                          }`}
                        />
                      ) : (
                        <span
                          className={`block size-2 rounded-[2px] ${
                            isActive ? 'bg-zinc-100 ring-2 ring-white/30' : 'bg-zinc-500 hover:bg-zinc-300'
                          }`}
                        />
                      )}
                    </button>
                  );
                })
              )}
            </div>
            <div className="w-20 flex items-center justify-end gap-2 shrink-0 font-mono tabular-nums">
              <span className="text-xs font-semibold text-zinc-100">{value}</span>
              <span className="text-[10px] text-zinc-500 w-8 text-right">{sharePct}%</span>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Vertical Column Chart (Flat vs Stacked Node-Unit Columns)               */
/* -------------------------------------------------------------------------- */

const VerticalColumnChart: React.FC<{
  buckets: ProjectBucket[];
  maxCount: number;
  sortMetric: SortMetric;
  renderStyle: RenderStyle;
  hoveredProjectId: string | null;
  hoveredNode: { project: string; node: MemoryNode } | null;
  onHoverProject: (id: string | null) => void;
  onHoverNode: (item: { project: string; node: MemoryNode } | null) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenEditor?: (node: MemoryNode) => void;
}> = ({
  buckets,
  maxCount,
  sortMetric,
  renderStyle,
  hoveredProjectId,
  hoveredNode,
  onHoverProject,
  onHoverNode,
  onFocusNode,
  onOpenEditor,
}) => {
  const visible = buckets.slice(0, 18);
  const svgW = Math.max(660, visible.length * 58 + 64);
  const svgH = 265;
  const padL = 38;
  const padR = 20;
  const padT = 24;
  const padB = 66;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const step = plotW / Math.max(1, visible.length);
  const barW = Math.min(34, Math.max(18, step * 0.56));

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(maxCount * t));
  const uniqueTicks = Array.from(new Set(ticks));

  const points = visible.map((b, i) => {
    const displayNodes = sortMetric === 'logs' ? b.logs : b.nodes;
    const val = displayNodes.length;
    const cx = padL + step * i + step / 2;
    const y = padT + plotH - (val / maxCount) * plotH;
    return { cx, y, val, displayNodes, bucket: b };
  });

  const polylinePts = points.map((p) => `${p.cx},${p.y}`).join(' ');
  const areaPts =
    points.length > 0
      ? `${points[0].cx},${padT + plotH} ${polylinePts} ${points[points.length - 1].cx},${padT + plotH}`
      : '';

  // For Nodes mode: determine how many dot columns per bar so all nodes fit inside plotH cleanly
  const dotPitch = 7;
  const maxRowsInPlot = Math.max(1, Math.floor((plotH - 4) / dotPitch));
  const dotsPerRow = Math.max(1, Math.min(5, Math.ceil(maxCount / maxRowsInPlot)));

  return (
    <div className="w-full overflow-x-auto bg-[#0a0b0f] rounded-lg border border-white/[0.06] p-2">
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="w-full min-w-[620px] h-[265px] select-none"
      >
        <defs>
          <linearGradient id="nvAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#e4e4e7" stopOpacity="0.12" />
            <stop offset="100%" stopColor="#e4e4e7" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines */}
        {uniqueTicks.map((tick) => {
          const y = padT + plotH - (tick / maxCount) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padL}
                y1={y}
                x2={svgW - padR}
                y2={y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="3 3"
              />
              <text
                x={padL - 8}
                y={y + 3}
                textAnchor="end"
                fill="#71717a"
                fontSize="10"
                fontFamily="monospace"
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <line
          x1={padL}
          y1={padT + plotH}
          x2={svgW - padR}
          y2={padT + plotH}
          stroke="rgba(255,255,255,0.14)"
        />

        {/* Trendline (Flat mode only) */}
        {renderStyle === 'flat' && points.length > 1 && (
          <>
            <polygon points={areaPts} fill="url(#nvAreaGrad)" />
            <polyline
              points={polylinePts}
              fill="none"
              stroke="rgba(228,228,231,0.4)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
          </>
        )}

        {/* Columns */}
        {points.map(({ cx, y, val, displayNodes, bucket }) => {
          const x = cx - barW / 2;
          const totalH = padT + plotH - y;
          const logH = val > 0 ? (bucket.logs.length / val) * totalH : 0;
          const docH = sortMetric === 'total' && val > 0 ? (bucket.docs.length / val) * totalH : 0;
          const canvasH =
            sortMetric === 'total' && val > 0 ? (bucket.canvases.length / val) * totalH : 0;
          const isHovered = hoveredProjectId === bucket.project.id;
          const shortName =
            bucket.project.name.length > 11
              ? `${bucket.project.name.slice(0, 10)}..`
              : bucket.project.name;

          // Compute top Y of node stack in nodes mode so count label aligns cleanly above the dots
          const stackRows = Math.ceil(val / dotsPerRow);
          const actualDotPitch = Math.min(dotPitch, plotH / Math.max(1, Math.ceil(maxCount / dotsPerRow)));
          const nodeTopY =
            val > 0 ? Math.max(padT, padT + plotH - stackRows * actualDotPitch) : padT + plotH;
          const labelY = renderStyle === 'flat' ? y - 7 : nodeTopY - 7;

          return (
            <g
              key={bucket.project.id}
              onMouseEnter={() => onHoverProject(bucket.project.id)}
              onMouseLeave={() => {
                onHoverProject(null);
                onHoverNode(null);
              }}
            >
              {/* Column hover backdrop */}
              <rect
                x={x - 5}
                y={padT}
                width={barW + 10}
                height={plotH}
                rx={4}
                fill={isHovered ? 'rgba(255,255,255,0.04)' : 'transparent'}
                className="cursor-pointer"
                onClick={() => onFocusNode(bucket.project.nodeId)}
              />

              {renderStyle === 'flat' ? (
                <g className="cursor-pointer" onClick={() => onFocusNode(bucket.project.nodeId)}>
                  {docH > 0 && (
                    <rect
                      x={x}
                      y={padT + plotH - docH}
                      width={barW}
                      height={docH}
                      fill={isHovered ? '#a1a1aa' : '#52525b'}
                    />
                  )}
                  {canvasH > 0 && (
                    <rect
                      x={x}
                      y={padT + plotH - docH - canvasH}
                      width={barW}
                      height={canvasH}
                      fill="#71717a"
                    />
                  )}
                  {logH > 0 && (
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={logH}
                      rx={1.5}
                      fill={isHovered ? '#ffffff' : '#d4d4d8'}
                    />
                  )}
                  <circle cx={cx} cy={y} r={isHovered ? 3.4 : 2.1} fill={isHovered ? '#ffffff' : '#e4e4e7'} />
                </g>
              ) : (
                /* Node-Unit Stacked Column */
                <g>
                  {displayNodes.map((n, ni) => {
                    const rowIdx = Math.floor(ni / dotsPerRow);
                    const colIdx = ni % dotsPerRow;
                    const rowSpan = Math.min(dotsPerRow, val - rowIdx * dotsPerRow);
                    const hSpacing = Math.min(7.5, barW / Math.max(1, dotsPerRow));
                    const dotX = cx + (colIdx - (rowSpan - 1) / 2) * hSpacing;
                    const dotY = padT + plotH - (rowIdx + 0.5) * actualDotPitch;
                    const kind = getNodeKind(n);
                    const isActive = hoveredNode?.node.id === n.id;
                    const r = Math.min(2.6, actualDotPitch * 0.38);

                    if (kind === 'canvas') {
                      const s = isActive ? r * 2.8 : r * 2;
                      return (
                        <rect
                          key={n.id}
                          x={dotX - s / 2}
                          y={dotY - s / 2}
                          width={s}
                          height={s}
                          rx={1}
                          fill="#0a0b0f"
                          stroke={isActive ? '#ffffff' : '#d4d4d8'}
                          strokeWidth={isActive ? 1.4 : 0.9}
                          className="cursor-pointer"
                          onMouseEnter={() => onHoverNode({ project: bucket.project.name, node: n })}
                          onClick={() => onFocusNode(n.id)}
                          onDoubleClick={() => onOpenEditor?.(n)}
                        />
                      );
                    }

                    if (kind === 'doc') {
                      const s = isActive ? r * 2.8 : r * 1.95;
                      return (
                        <rect
                          key={n.id}
                          x={dotX - s / 2}
                          y={dotY - s / 2}
                          width={s}
                          height={s}
                          rx={0.8}
                          fill={isActive ? '#ffffff' : '#71717a'}
                          className="cursor-pointer"
                          onMouseEnter={() => onHoverNode({ project: bucket.project.name, node: n })}
                          onClick={() => onFocusNode(n.id)}
                          onDoubleClick={() => onOpenEditor?.(n)}
                        />
                      );
                    }

                    return (
                      <circle
                        key={n.id}
                        cx={dotX}
                        cy={dotY}
                        r={isActive ? r * 1.55 : r}
                        fill={isActive ? '#ffffff' : '#e4e4e7'}
                        className="cursor-pointer"
                        onMouseEnter={() => onHoverNode({ project: bucket.project.name, node: n })}
                        onClick={() => onFocusNode(n.id)}
                        onDoubleClick={() => onOpenEditor?.(n)}
                      />
                    );
                  })}
                </g>
              )}

              {/* Value label */}
              <text
                x={cx}
                y={labelY}
                textAnchor="middle"
                fill={isHovered ? '#ffffff' : '#a1a1aa'}
                fontSize="10"
                fontFamily="monospace"
              >
                {val}
              </text>

              {/* Rotated X label */}
              <text
                x={cx}
                y={padT + plotH + 14}
                textAnchor="end"
                transform={`rotate(-32 ${cx} ${padT + plotH + 14})`}
                fill={isHovered ? '#f4f4f5' : '#a1a1aa'}
                fontSize="10"
                className="cursor-pointer"
                onClick={() => onFocusNode(bucket.project.nodeId)}
              >
                {shortName}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Radial / Donut Chart (Flat Ring vs Node-Filled Radial Wedges)           */
/* -------------------------------------------------------------------------- */

function describeArcWedge(
  cx: number,
  cy: number,
  rInner: number,
  rOuter: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = Math.min(Math.PI * 1.999, Math.max(0.001, endAngle - startAngle));
  const end = startAngle + sweep;
  const largeArc = sweep > Math.PI ? 1 : 0;

  const x1 = cx + Math.cos(startAngle) * rOuter;
  const y1 = cy + Math.sin(startAngle) * rOuter;
  const x2 = cx + Math.cos(end) * rOuter;
  const y2 = cy + Math.sin(end) * rOuter;
  const x3 = cx + Math.cos(end) * rInner;
  const y3 = cy + Math.sin(end) * rInner;
  const x4 = cx + Math.cos(startAngle) * rInner;
  const y4 = cy + Math.sin(startAngle) * rInner;

  return `M ${x1} ${y1} A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4} Z`;
}

const MONO_SHADES = [
  '#f4f4f5',
  '#d4d4d8',
  '#a1a1aa',
  '#71717a',
  '#52525b',
  '#3f3f46',
  '#27272a',
];

const RadialDistributionChart: React.FC<{
  buckets: ProjectBucket[];
  sortMetric: SortMetric;
  renderStyle: RenderStyle;
  totalProjectNodes: number;
  hoveredProjectId: string | null;
  hoveredNode: { project: string; node: MemoryNode } | null;
  onHoverProject: (id: string | null) => void;
  onHoverNode: (item: { project: string; node: MemoryNode } | null) => void;
  onFocusNode: (nodeId: string) => void;
  onOpenEditor?: (node: MemoryNode) => void;
}> = ({
  buckets,
  sortMetric,
  renderStyle,
  totalProjectNodes,
  hoveredProjectId,
  hoveredNode,
  onHoverProject,
  onHoverNode,
  onFocusNode,
  onOpenEditor,
}) => {
  const cx = 145;
  const cy = 145;
  const rInner = 54;
  const rOuter = 122;

  const slices = useMemo(() => {
    const nonEmpty = buckets.filter((b) => (sortMetric === 'logs' ? b.logs.length : b.total) > 0);
    const sum = nonEmpty.reduce((acc, b) => acc + (sortMetric === 'logs' ? b.logs.length : b.total), 0) || 1;
    let cursor = -Math.PI / 2;

    return nonEmpty.map((b, idx) => {
      const displayNodes = sortMetric === 'logs' ? b.logs : b.nodes;
      const val = displayNodes.length;
      const angle = (val / sum) * Math.PI * 2;
      const startAngle = cursor;
      const endAngle = cursor + angle;
      cursor = endAngle;

      // Place each node inside the wedge in concentric radial rings
      const padAngle = Math.min(0.04, angle * 0.12);
      const a0 = startAngle + padAngle;
      const a1 = Math.max(a0 + 0.001, endAngle - padAngle);
      const radialSpan = rOuter - rInner - 14;
      const ringCount = Math.max(1, Math.min(7, Math.ceil(Math.sqrt(val * 0.9))));
      const nodeCoords = displayNodes.map((n, ni) => {
        const ringIdx = ni % ringCount;
        const posInRing = Math.floor(ni / ringCount);
        const totalInRing = Math.ceil((val - ringIdx) / ringCount);
        const r = rInner + 10 + (ringCount === 1 ? radialSpan * 0.5 : (ringIdx / (ringCount - 1)) * radialSpan);
        const t = totalInRing <= 1 ? 0.5 : (posInRing + 0.5) / totalInRing;
        const theta = a0 + t * (a1 - a0);
        return {
          node: n,
          kind: getNodeKind(n),
          x: cx + Math.cos(theta) * r,
          y: cy + Math.sin(theta) * r,
        };
      });

      return {
        bucket: b,
        rank: idx + 1,
        val,
        pct: Math.round((val / sum) * 100),
        startAngle,
        endAngle,
        shade: MONO_SHADES[idx % MONO_SHADES.length],
        nodeCoords,
      };
    });
  }, [buckets, sortMetric]);

  const activeSlice = slices.find((s) => s.bucket.project.id === hoveredProjectId) || null;

  return (
    <div className="grid grid-cols-1 md:grid-cols-[290px_1fr] gap-4 items-center bg-[#0a0b0f] rounded-lg border border-white/[0.06] p-3">
      {/* 2D Radial SVG */}
      <div className="flex items-center justify-center">
        <svg viewBox="0 0 290 290" className="w-[270px] h-[270px] select-none">
          {/* Guide rings */}
          <circle cx={cx} cy={cy} r={rInner} fill="none" stroke="rgba(255,255,255,0.08)" />
          <circle cx={cx} cy={cy} r={rOuter} fill="none" stroke="rgba(255,255,255,0.08)" />

          {slices.map((s) => {
            const isHovered = hoveredProjectId === s.bucket.project.id;
            const d = describeArcWedge(
              cx,
              cy,
              rInner,
              isHovered && renderStyle === 'flat' ? rOuter + 4 : rOuter,
              s.startAngle,
              s.endAngle
            );

            return (
              <g
                key={s.bucket.project.id}
                onMouseEnter={() => onHoverProject(s.bucket.project.id)}
                onMouseLeave={() => {
                  onHoverProject(null);
                  onHoverNode(null);
                }}
              >
                {renderStyle === 'flat' ? (
                  <path
                    d={d}
                    fill={s.shade}
                    fillOpacity={hoveredProjectId && !isHovered ? 0.35 : 0.9}
                    stroke="#0a0b0f"
                    strokeWidth={1.5}
                    className="cursor-pointer transition-opacity duration-150"
                    onClick={() => onFocusNode(s.bucket.project.nodeId)}
                  />
                ) : (
                  <g>
                    {/* Subtle wedge frame */}
                    <path
                      d={d}
                      fill={isHovered ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.015)'}
                      stroke="rgba(255,255,255,0.1)"
                      strokeWidth={0.8}
                      className="cursor-pointer"
                      onClick={() => onFocusNode(s.bucket.project.nodeId)}
                    />
                    {/* Individual nodes packed inside the project's radial wedge */}
                    {s.nodeCoords.map((nc) => {
                      const isActive = hoveredNode?.node.id === nc.node.id;
                      if (nc.kind === 'canvas') {
                        return (
                          <rect
                            key={nc.node.id}
                            x={nc.x - (isActive ? 3.6 : 2.3)}
                            y={nc.y - (isActive ? 3.6 : 2.3)}
                            width={isActive ? 7.2 : 4.6}
                            height={isActive ? 7.2 : 4.6}
                            rx={0.8}
                            fill="#0a0b0f"
                            stroke={isActive ? '#ffffff' : '#d4d4d8'}
                            strokeWidth={isActive ? 1.4 : 0.9}
                            className="cursor-pointer"
                            onMouseEnter={() =>
                              onHoverNode({ project: s.bucket.project.name, node: nc.node })
                            }
                            onClick={() => onFocusNode(nc.node.id)}
                            onDoubleClick={() => onOpenEditor?.(nc.node)}
                          />
                        );
                      }
                      return (
                        <circle
                          key={nc.node.id}
                          cx={nc.x}
                          cy={nc.y}
                          r={isActive ? 4.2 : nc.kind === 'log' ? 2.6 : 2.3}
                          fill={
                            isActive
                              ? '#ffffff'
                              : nc.kind === 'log'
                              ? '#e4e4e7'
                              : '#71717a'
                          }
                          opacity={hoveredProjectId && !isHovered ? 0.35 : 0.95}
                          className="cursor-pointer"
                          onMouseEnter={() =>
                            onHoverNode({ project: s.bucket.project.name, node: nc.node })
                          }
                          onClick={() => onFocusNode(nc.node.id)}
                          onDoubleClick={() => onOpenEditor?.(nc.node)}
                        />
                      );
                    })}
                  </g>
                )}
              </g>
            );
          })}

          {/* Center Summary */}
          <text
            x={cx}
            y={cy - 4}
            textAnchor="middle"
            fill="#f4f4f5"
            fontSize="20"
            fontWeight="600"
            fontFamily="monospace"
          >
            {activeSlice ? activeSlice.val : totalProjectNodes}
          </text>
          <text
            x={cx}
            y={cy + 14}
            textAnchor="middle"
            fill="#71717a"
            fontSize="10"
          >
            {activeSlice
              ? activeSlice.bucket.project.name.slice(0, 14)
              : sortMetric === 'logs'
              ? 'Total Logs'
              : 'Total Nodes'}
          </text>
        </svg>
      </div>

      {/* Ordered Project Legend */}
      <div className="space-y-1 max-h-[255px] overflow-y-auto pr-1">
        {slices.map((s) => {
          const isHovered = hoveredProjectId === s.bucket.project.id;
          return (
            <button
              key={s.bucket.project.id}
              onMouseEnter={() => onHoverProject(s.bucket.project.id)}
              onMouseLeave={() => onHoverProject(null)}
              onClick={() => onFocusNode(s.bucket.project.nodeId)}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs transition cursor-pointer ${
                isHovered ? 'bg-white/[0.08] text-white' : 'hover:bg-white/[0.04] text-zinc-300'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-[10px] font-mono text-zinc-500 w-4">
                  {String(s.rank).padStart(2, '0')}
                </span>
                <span
                  className="size-2.5 rounded-sm shrink-0 border border-white/15"
                  style={{ backgroundColor: s.shade }}
                />
                <span className="truncate">{s.bucket.project.name}</span>
              </div>
              <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                <span className="text-zinc-100">{s.val}</span>
                <span className="text-[10px] text-zinc-500 w-8 text-right">{s.pct}%</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

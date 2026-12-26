import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderPlus,
  Grid,
  LayoutDashboard,
  LayoutGrid,
  Link2,
  Maximize2,
  Plus,
  Redo2,
  Save,
  Search,
  SquareDashed,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { api } from '../api';
import { isImagePath, isVideoPath, resolveMediaUrl } from '../utils/media';
import type { MemoryNode } from '../types';

export type CanvasSide = 'top' | 'right' | 'bottom' | 'left';
export type CanvasEnd = 'none' | 'arrow';

export interface CanvasNode {
  id: string;
  type: 'text' | 'file' | 'link' | 'group';
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  text?: string;
  file?: string;
  subpath?: string;
  url?: string;
  label?: string;
  background?: string;
  backgroundStyle?: string;
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: CanvasSide;
  fromEnd?: CanvasEnd;
  toNode: string;
  toSide?: CanvasSide;
  toEnd?: CanvasEnd;
  color?: string;
  label?: string;
}

interface CanvasDoc {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

interface CanvasEditorProps {
  canvasNodes: MemoryNode[];
  allNodes: MemoryNode[];
  activeCanvasPath: string | null;
  onSelectCanvasPath: (path: string | null) => void;
  onSaveCanvas: (path: string, jsonContent: string) => Promise<void>;
  onOpenNoteByPath: (relPath: string) => void;
  onNavigateWikilink: (target: string) => void;
}

const PRESET_COLORS: Record<string, { border: string; bg: string; stroke: string; label: string }> = {
  '1': { border: '#ef4444', bg: 'rgba(239,68,68,0.10)', stroke: '#ef4444', label: 'Red' },
  '2': { border: '#f97316', bg: 'rgba(249,115,22,0.10)', stroke: '#f97316', label: 'Orange' },
  '3': { border: '#eab308', bg: 'rgba(234,179,8,0.10)', stroke: '#eab308', label: 'Yellow' },
  '4': { border: '#22c55e', bg: 'rgba(34,197,94,0.10)', stroke: '#22c55e', label: 'Green' },
  '5': { border: '#06b6d4', bg: 'rgba(6,182,212,0.10)', stroke: '#06b6d4', label: 'Cyan' },
  '6': { border: '#a855f7', bg: 'rgba(168,85,247,0.10)', stroke: '#a855f7', label: 'Purple' },
};

function resolveColor(color?: string): { border: string; bg: string; stroke: string } {
  if (!color) {
    return { border: 'rgba(255,255,255,0.14)', bg: '#13161d', stroke: '#71717a' };
  }
  if (PRESET_COLORS[color]) {
    return PRESET_COLORS[color];
  }
  if (/^#[0-9a-fA-F]{3,8}$/.test(color)) {
    return { border: color, bg: `${color}1a`, stroke: color };
  }
  return { border: 'rgba(255,255,255,0.14)', bg: '#13161d', stroke: '#71717a' };
}

function genHexId(existing: Set<string>): string {
  const bytes = new Uint8Array(8);
  for (let attempt = 0; attempt < 20; attempt++) {
    crypto.getRandomValues(bytes);
    const id = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    if (!existing.has(id)) return id;
  }
  return `${Date.now().toString(16).padStart(16, '0').slice(-16)}`;
}

function getSideAnchor(node: CanvasNode, side: CanvasSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: node.x + node.width / 2, y: node.y };
    case 'bottom':
      return { x: node.x + node.width / 2, y: node.y + node.height };
    case 'left':
      return { x: node.x, y: node.y + node.height / 2 };
    case 'right':
      return { x: node.x + node.width, y: node.y + node.height / 2 };
  }
}

function inferSides(a: CanvasNode, b: CanvasNode): { fromSide: CanvasSide; toSide: CanvasSide } {
  const acx = a.x + a.width / 2;
  const acy = a.y + a.height / 2;
  const bcx = b.x + b.width / 2;
  const bcy = b.y + b.height / 2;
  const dx = bcx - acx;
  const dy = bcy - acy;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? { fromSide: 'right', toSide: 'left' } : { fromSide: 'left', toSide: 'right' };
  }
  return dy >= 0 ? { fromSide: 'bottom', toSide: 'top' } : { fromSide: 'top', toSide: 'bottom' };
}

function sideOffset(side: CanvasSide, dist: number): { dx: number; dy: number } {
  switch (side) {
    case 'top':
      return { dx: 0, dy: -dist };
    case 'bottom':
      return { dx: 0, dy: dist };
    case 'left':
      return { dx: -dist, dy: 0 };
    case 'right':
      return { dx: dist, dy: 0 };
  }
}

function buildEdgePath(
  p1: { x: number; y: number },
  s1: CanvasSide,
  p2: { x: number; y: number },
  s2: CanvasSide
): { d: string; midX: number; midY: number } {
  const dist = Math.min(180, Math.max(48, Math.hypot(p2.x - p1.x, p2.y - p1.y) * 0.38));
  const o1 = sideOffset(s1, dist);
  const o2 = sideOffset(s2, dist);
  const c1x = p1.x + o1.dx;
  const c1y = p1.y + o1.dy;
  const c2x = p2.x + o2.dx;
  const c2y = p2.y + o2.dy;
  const midX = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
  const midY = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;
  return {
    d: `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`,
    midX,
    midY,
  };
}

/* ---------- Memoized SVG Edges Layer (Zero <foreignObject>, pure SVG) ---------- */
interface CanvasEdgesLayerProps {
  edges: CanvasEdge[];
  nodeMap: Map<string, CanvasNode>;
  selectedEdgeId: string | null;
  connecting: { fromNode: string; fromSide: CanvasSide; x: number; y: number } | null;
  onSelectEdge: (id: string) => void;
  onEditEdgeLabel: (id: string) => void;
}

const CanvasEdgesLayer: React.FC<CanvasEdgesLayerProps> = React.memo(
  ({ edges, nodeMap, selectedEdgeId, connecting, onSelectEdge, onEditEdgeLabel }) => (
    <svg className="overflow-visible pointer-events-none absolute top-0 left-0" width="1" height="1">
      <defs>
        <marker id="nv-arrow-default" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill="#71717a" />
        </marker>
        <marker id="nv-arrow-selected" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
          <path d="M 0 1 L 8 5 L 0 9 z" fill="#f4f4f5" />
        </marker>
        {Object.entries(PRESET_COLORS).map(([k, val]) => (
          <marker key={k} id={`nv-arrow-${k}`} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto">
            <path d="M 0 1 L 8 5 L 0 9 z" fill={val.stroke} />
          </marker>
        ))}
      </defs>

      {edges.map((edge) => {
        const a = nodeMap.get(edge.fromNode);
        const b = nodeMap.get(edge.toNode);
        if (!a || !b) return null;
        const inferred = inferSides(a, b);
        const s1 = edge.fromSide || inferred.fromSide;
        const s2 = edge.toSide || inferred.toSide;
        const p1 = getSideAnchor(a, s1);
        const p2 = getSideAnchor(b, s2);
        const { d, midX, midY } = buildEdgePath(p1, s1, p2, s2);
        const isSelected = edge.id === selectedEdgeId;
        const col = resolveColor(edge.color);
        const stroke = isSelected ? '#f4f4f5' : col.stroke;
        const markerId = isSelected
          ? 'nv-arrow-selected'
          : edge.color && PRESET_COLORS[edge.color]
            ? `nv-arrow-${edge.color}`
            : 'nv-arrow-default';
        const showToArrow = (edge.toEnd ?? 'arrow') === 'arrow';
        const showFromArrow = edge.fromEnd === 'arrow';
        const labelText = edge.label || '';
        const pillW = Math.max(44, Math.min(220, labelText.length * 6.8 + 18));

        return (
          <g key={edge.id} className="pointer-events-auto">
            <path
              d={d}
              fill="none"
              stroke="transparent"
              strokeWidth="16"
              className="cursor-pointer"
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
              }}
              onDoubleClick={(e) => {
                e.stopPropagation();
                onEditEdgeLabel(edge.id);
              }}
            />
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={isSelected ? 2.6 : 1.8}
              markerEnd={showToArrow ? `url(#${markerId})` : undefined}
              markerStart={showFromArrow ? `url(#${markerId})` : undefined}
              className="pointer-events-none"
            />
            {labelText && (
              <g
                className="cursor-pointer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onSelectEdge(edge.id);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  onEditEdgeLabel(edge.id);
                }}
              >
                <rect
                  x={midX - pillW / 2}
                  y={midY - 11}
                  width={pillW}
                  height={22}
                  rx={11}
                  fill={isSelected ? '#f4f4f5' : '#0e1016'}
                  stroke={isSelected ? '#f4f4f5' : 'rgba(255,255,255,0.18)'}
                  strokeWidth={1}
                />
                <text
                  x={midX}
                  y={midY + 3.5}
                  textAnchor="middle"
                  fill={isSelected ? '#09090b' : '#e4e4e7'}
                  fontSize="11"
                  fontFamily="ui-sans-serif, system-ui, sans-serif"
                  fontWeight={500}
                >
                  {labelText.length > 28 ? labelText.slice(0, 26) + '...' : labelText}
                </text>
              </g>
            )}
          </g>
        );
      })}

      {connecting && (() => {
        const fromNodeObj = nodeMap.get(connecting.fromNode);
        if (!fromNodeObj) return null;
        const p1 = getSideAnchor(fromNodeObj, connecting.fromSide);
        const { d } = buildEdgePath(p1, connecting.fromSide, { x: connecting.x, y: connecting.y }, 'left');
        return (
          <path
            d={d}
            fill="none"
            stroke="#e4e4e7"
            strokeWidth="2"
            strokeDasharray="6 4"
            markerEnd="url(#nv-arrow-selected)"
          />
        );
      })()}
    </svg>
  )
);

/* ---------- Memoized Canvas Card (Zero re-render during pan/zoom!) ---------- */
interface CanvasCardProps {
  node: CanvasNode;
  isSelected: boolean;
  isEditing: boolean;
  onPointerDown: (e: React.PointerEvent, node: CanvasNode) => void;
  onDoubleClick: (e: React.MouseEvent, node: CanvasNode) => void;
  onAnchorPointerDown: (e: React.PointerEvent, node: CanvasNode, side: CanvasSide) => void;
  onResizePointerDown: (e: React.PointerEvent, node: CanvasNode) => void;
  onUpdateNode: (id: string, patch: Partial<CanvasNode>) => void;
  onFinishEdit: () => void;
  onOpenNoteByPath: (relPath: string) => void;
  onNavigateWikilink: (target: string) => void;
}

const CanvasCard: React.FC<CanvasCardProps> = React.memo(
  ({
    node,
    isSelected,
    isEditing,
    onPointerDown,
    onDoubleClick,
    onAnchorPointerDown,
    onResizePointerDown,
    onUpdateNode,
    onFinishEdit,
    onOpenNoteByPath,
    onNavigateWikilink,
  }) => {
    const col = resolveColor(node.color);
    const isGroup = node.type === 'group';

    const renderedMarkdown = useMemo(() => {
      if (node.type !== 'text' || isEditing) return null;
      return renderCanvasMarkdown(node.text || '', onNavigateWikilink);
    }, [node.type, node.text, isEditing, onNavigateWikilink]);

    return (
      <div
        onPointerDown={(e) => onPointerDown(e, node)}
        onDoubleClick={(e) => onDoubleClick(e, node)}
        style={{
          transform: `translate3d(${node.x}px, ${node.y}px, 0)`,
          width: `${node.width}px`,
          height: `${node.height}px`,
          borderColor: isSelected ? '#f4f4f5' : col.border,
          backgroundColor: isGroup ? col.bg : node.color ? col.bg : '#11141b',
          contain: 'layout style paint',
        }}
        className={`group absolute top-0 left-0 rounded-xl border ${
          isGroup ? 'border-dashed z-0' : 'z-10'
        } ${isSelected ? 'ring-2 ring-white/30' : ''}`}
      >
        {/* Group Header Label */}
        {isGroup && (
          <div className="absolute -top-7 left-1 flex items-center">
            {isEditing ? (
              <input
                autoFocus
                value={node.label || ''}
                onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
                onBlur={onFinishEdit}
                onKeyDown={(e) => e.key === 'Enter' && onFinishEdit()}
                onPointerDown={(e) => e.stopPropagation()}
                className="px-2 py-0.5 rounded-md bg-[#151821] border border-white/25 text-xs font-semibold text-zinc-100 focus:outline-none"
              />
            ) : (
              <span
                className="px-2 py-0.5 rounded-md bg-[#11141b] border border-white/10 text-xs font-semibold text-zinc-200"
                style={{ borderColor: col.border }}
              >
                {node.label || 'Group'}
              </span>
            )}
          </div>
        )}

        {/* Text Card */}
        {node.type === 'text' && (
          <div data-card-scroll="true" className="w-full h-full p-3.5 overflow-y-auto">
            {isEditing ? (
              <textarea
                autoFocus
                value={node.text || ''}
                onChange={(e) => onUpdateNode(node.id, { text: e.target.value })}
                onBlur={onFinishEdit}
                onPointerDown={(e) => e.stopPropagation()}
                spellCheck={false}
                className="w-full h-full resize-none bg-transparent text-xs font-mono text-zinc-100 leading-relaxed focus:outline-none select-text"
              />
            ) : (
              <div className="space-y-1.5 text-xs text-zinc-200 leading-relaxed select-text">
                {renderedMarkdown}
              </div>
            )}
          </div>
        )}

        {/* File Card (Notes, Images, and Videos) */}
        {node.type === 'file' && (
          <div className="w-full h-full p-2.5 flex flex-col justify-between gap-2 overflow-hidden">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <FileText className="size-3.5 text-zinc-400 shrink-0" />
                <span className="text-xs font-semibold text-zinc-100 truncate">
                  {(node.file || 'Untitled').split('/').pop()}
                </span>
              </div>
              {node.file && (
                <button
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={() => onOpenNoteByPath(node.file!)}
                  className="px-2 py-0.5 rounded bg-white/[0.08] hover:bg-white/[0.15] text-[10px] text-zinc-200 shrink-0 cursor-pointer"
                >
                  Open
                </button>
              )}
            </div>

            {node.file && isImagePath(node.file) ? (
              <div className="flex-1 min-h-0 rounded-lg overflow-hidden bg-black/50 border border-white/[0.06] flex items-center justify-center">
                <img
                  src={resolveMediaUrl(node.file)}
                  alt={node.file}
                  draggable={false}
                  className="w-full h-full object-contain select-none"
                />
              </div>
            ) : node.file && isVideoPath(node.file) ? (
              <div
                onPointerDown={(e) => e.stopPropagation()}
                className="flex-1 min-h-0 rounded-lg overflow-hidden bg-black border border-white/[0.06] flex items-center justify-center"
              >
                <video
                  src={resolveMediaUrl(node.file)}
                  controls
                  preload="metadata"
                  playsInline
                  className="w-full h-full object-contain"
                />
              </div>
            ) : (
              <>
                <div className="text-[11px] font-mono text-zinc-400 break-all">
                  {node.file}
                  {node.subpath ? <span className="text-zinc-300">{node.subpath}</span> : null}
                </div>
                <div className="text-[10px] text-zinc-500">Double-click to open note</div>
              </>
            )}
          </div>
        )}

        {/* Link Card */}
        {node.type === 'link' && (
          <div className="w-full h-full p-3.5 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <ExternalLink className="size-4 text-zinc-400 shrink-0" />
              <span>External Link</span>
            </div>
            {isEditing ? (
              <input
                autoFocus
                value={node.url || ''}
                onChange={(e) => onUpdateNode(node.id, { url: e.target.value })}
                onBlur={onFinishEdit}
                onKeyDown={(e) => e.key === 'Enter' && onFinishEdit()}
                onPointerDown={(e) => e.stopPropagation()}
                className="w-full px-2 py-1 rounded bg-zinc-950 border border-white/20 text-xs font-mono text-zinc-100 focus:outline-none"
              />
            ) : (
              <a
                href={node.url}
                target="_blank"
                rel="noreferrer"
                onPointerDown={(e) => e.stopPropagation()}
                className="text-xs font-mono text-sky-300 hover:underline break-all"
              >
                {node.url || 'https://...'}
              </a>
            )}
            <div className="text-[10px] text-zinc-500">Double-click to edit URL</div>
          </div>
        )}

        {/* 4 Connection Anchor Handles */}
        {(['top', 'right', 'bottom', 'left'] as const).map((side) => {
          const posClass =
            side === 'top'
              ? '-top-1.5 left-1/2 -translate-x-1/2'
              : side === 'bottom'
                ? '-bottom-1.5 left-1/2 -translate-x-1/2'
                : side === 'left'
                  ? '-left-1.5 top-1/2 -translate-y-1/2'
                  : '-right-1.5 top-1/2 -translate-y-1/2';
          return (
            <button
              key={side}
              type="button"
              aria-label={`Connect from ${side}`}
              onPointerDown={(e) => onAnchorPointerDown(e, node, side)}
              className={`absolute ${posClass} size-3 rounded-full bg-zinc-100 border-2 border-[#08090d] opacity-0 group-hover:opacity-100 ${
                isSelected ? 'opacity-100' : ''
              } hover:scale-125 transition cursor-crosshair z-20`}
              title="Drag to connect to another node"
            />
          );
        })}

        {/* Bottom-Right Resize Handle */}
        <div
          onPointerDown={(e) => onResizePointerDown(e, node)}
          className="absolute bottom-0 right-0 size-4 cursor-nwse-resize opacity-0 group-hover:opacity-100 flex items-end justify-end p-1"
          title="Drag to resize"
        >
          <div className="size-2 border-r-2 border-b-2 border-zinc-400 rounded-br-[2px]" />
        </div>
      </div>
    );
  }
);

export const CanvasEditor: React.FC<CanvasEditorProps> = ({
  canvasNodes,
  allNodes,
  activeCanvasPath,
  onSelectCanvasPath,
  onSaveCanvas,
  onOpenNoteByPath,
  onNavigateWikilink,
}) => {
  const [doc, setDoc] = useState<CanvasDoc>({ nodes: [], edges: [] });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingEdgeLabelId, setEditingEdgeLabelId] = useState<string | null>(null);

  const [snapToGrid, setSnapToGrid] = useState(true);
  const [listSearch, setListSearch] = useState('');
  const [newCanvasModal, setNewCanvasModal] = useState(false);
  const [newCanvasName, setNewCanvasName] = useState('');
  const [filePickerModal, setFilePickerModal] = useState(false);
  const [filePickerQuery, setFilePickerQuery] = useState('');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);

  // Undo / Redo snapshot stacks (capped at 50 entries)
  const historyRef = useRef<{ past: CanvasDoc[]; future: CanvasDoc[] }>({ past: [], future: [] });
  const [, setHistTick] = useState(0);

  const pushHistory = useCallback(() => {
    const snapDoc: CanvasDoc = {
      nodes: docRef.current.nodes.map((n) => ({ ...n })),
      edges: docRef.current.edges.map((e) => ({ ...e })),
    };
    const past = historyRef.current.past;
    past.push(snapDoc);
    if (past.length > 50) past.shift();
    historyRef.current.future = [];
    setHistTick((t) => t + 1);
  }, []);

  const handleUndo = useCallback(() => {
    const prev = historyRef.current.past.pop();
    if (!prev) return;
    historyRef.current.future.push({
      nodes: docRef.current.nodes.map((n) => ({ ...n })),
      edges: docRef.current.edges.map((e) => ({ ...e })),
    });
    setDoc(prev);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setEditingNodeId(null);
    setDirty(true);
    setHistTick((t) => t + 1);
  }, []);

  const handleRedo = useCallback(() => {
    const next = historyRef.current.future.pop();
    if (!next) return;
    historyRef.current.past.push({
      nodes: docRef.current.nodes.map((n) => ({ ...n })),
      edges: docRef.current.edges.map((e) => ({ ...e })),
    });
    setDoc(next);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setEditingNodeId(null);
    setDirty(true);
    setHistTick((t) => t + 1);
  }, []);

  // Zero-React-Rerender Viewport: stored in ref, painted via requestAnimationFrame directly on DOM!
  const viewportRef = useRef({ panX: 120, panY: 120, zoom: 0.8 });
  const worldRef = useRef<HTMLDivElement | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number>(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const docRef = useRef(doc);
  docRef.current = doc;
  const editingNodeIdRef = useRef(editingNodeId);
  editingNodeIdRef.current = editingNodeId;

  const paintViewportNow = useCallback(() => {
    rafRef.current = 0;
    const { panX, panY, zoom } = viewportRef.current;
    if (worldRef.current) {
      worldRef.current.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`;
    }
    if (zoomLabelRef.current) {
      zoomLabelRef.current.textContent = `${Math.round(zoom * 100)}%`;
    }
  }, []);

  const scheduleViewportPaint = useCallback(() => {
    if (!rafRef.current) {
      rafRef.current = requestAnimationFrame(paintViewportNow);
    }
  }, [paintViewportNow]);

  useEffect(() => {
    paintViewportNow();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [paintViewportNow]);

  const [connecting, setConnecting] = useState<{
    fromNode: string;
    fromSide: CanvasSide;
    x: number;
    y: number;
  } | null>(null);

  const dragRef = useRef<
    | { kind: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | {
        kind: 'move';
        nodeId: string;
        startX: number;
        startY: number;
        origPositions: Map<string, { x: number; y: number }>;
      }
    | {
        kind: 'resize';
        nodeId: string;
        startX: number;
        startY: number;
        origW: number;
        origH: number;
      }
    | { kind: 'connect'; fromNode: string; fromSide: CanvasSide }
    | null
  >(null);

  const filteredCanvasList = useMemo(() => {
    const q = listSearch.trim().toLowerCase();
    return [...canvasNodes]
      .filter(
        (n) =>
          !q ||
          n.title.toLowerCase().includes(q) ||
          n.path.toLowerCase().includes(q) ||
          (n.project || '').toLowerCase().includes(q)
      )
      .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }, [canvasNodes, listSearch]);

  const fitToView = useCallback(
    (nodesToFit: CanvasNode[]) => {
      const el = containerRef.current;
      if (!el || nodesToFit.length === 0) {
        viewportRef.current = { panX: 120, panY: 120, zoom: 0.85 };
        scheduleViewportPaint();
        return;
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const n of nodesToFit) {
        minX = Math.min(minX, n.x);
        minY = Math.min(minY, n.y);
        maxX = Math.max(maxX, n.x + n.width);
        maxY = Math.max(maxY, n.y + n.height);
      }
      const pad = 80;
      const bw = Math.max(200, maxX - minX + pad * 2);
      const bh = Math.max(200, maxY - minY + pad * 2);
      const cw = Math.max(300, el.clientWidth);
      const ch = Math.max(240, el.clientHeight);
      const zoom = Math.max(0.18, Math.min(1.15, Math.min(cw / bw, ch / bh)));
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      viewportRef.current = {
        zoom,
        panX: cw / 2 - cx * zoom,
        panY: ch / 2 - cy * zoom,
      };
      scheduleViewportPaint();
    },
    [scheduleViewportPaint]
  );

  // Load selected .canvas file
  useEffect(() => {
    if (!activeCanvasPath) {
      setDoc({ nodes: [], edges: [] });
      setDirty(false);
      setLoadError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setEditingNodeId(null);
    historyRef.current = { past: [], future: [] };
    setHistTick((t) => t + 1);

    api
      .getNote(activeCanvasPath)
      .then((res) => {
        if (cancelled) return;
        const parsed = JSON.parse(res.content || '{"nodes":[],"edges":[]}');
        const loaded: CanvasDoc = {
          nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
          edges: Array.isArray(parsed.edges) ? parsed.edges : [],
        };
        setDoc(loaded);
        setDirty(false);
        window.setTimeout(() => fitToView(loaded.nodes), 30);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err instanceof Error ? err.message : 'Invalid JSON Canvas file');
        setDoc({ nodes: [], edges: [] });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeCanvasPath, fitToView]);

  const handleSave = useCallback(async () => {
    if (!activeCanvasPath || saving) return;
    setSaving(true);
    try {
      const validIds = new Set(docRef.current.nodes.map((n) => n.id));
      const cleanEdges = docRef.current.edges.filter(
        (e) => validIds.has(e.fromNode) && validIds.has(e.toNode)
      );
      const serialized = JSON.stringify({ nodes: docRef.current.nodes, edges: cleanEdges }, null, 2);
      await onSaveCanvas(activeCanvasPath, serialized);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }, [activeCanvasPath, saving, onSaveCanvas]);

  const deleteSelection = useCallback(() => {
    if (selectedNodeId) {
      pushHistory();
      setDoc((prev) => ({
        nodes: prev.nodes.filter((n) => n.id !== selectedNodeId),
        edges: prev.edges.filter((e) => e.fromNode !== selectedNodeId && e.toNode !== selectedNodeId),
      }));
      setSelectedNodeId(null);
      setEditingNodeId(null);
      setDirty(true);
    } else if (selectedEdgeId) {
      pushHistory();
      setDoc((prev) => ({
        ...prev,
        edges: prev.edges.filter((e) => e.id !== selectedEdgeId),
      }));
      setSelectedEdgeId(null);
      setEditingEdgeLabelId(null);
      setDirty(true);
    }
  }, [selectedNodeId, selectedEdgeId, pushHistory]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedNodeId || selectedEdgeId) {
          e.preventDefault();
          deleteSelection();
        }
      } else if (e.key === 'Escape') {
        setSelectedNodeId(null);
        setSelectedEdgeId(null);
        setEditingNodeId(null);
        setEditingEdgeLabelId(null);
        setConnecting(null);
        setExportMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSave, handleUndo, handleRedo, deleteSelection, selectedNodeId, selectedEdgeId]);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const vp = viewportRef.current;
    return {
      x: (clientX - rect.left - vp.panX) / vp.zoom,
      y: (clientY - rect.top - vp.panY) / vp.zoom,
    };
  }, []);

  const snap = useCallback(
    (v: number) => (snapToGrid ? Math.round(v / 20) * 20 : Math.round(v)),
    [snapToGrid]
  );

  // Zero-React-Rerender Wheel Zoom centered at cursor
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (!e.ctrlKey && target.closest('[data-card-scroll]')) {
      const scrollable = target.closest('[data-card-scroll]') as HTMLElement;
      if (scrollable.scrollHeight > scrollable.clientHeight + 2) return;
    }
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const step = Math.min(0.18, Math.max(0.04, Math.abs(e.deltaY) * (e.ctrlKey ? 0.008 : 0.0014)));
    const factor = e.deltaY < 0 ? 1 + step : 1 / (1 + step);
    const prev = viewportRef.current;
    const nextZoom = Math.max(0.15, Math.min(2.5, prev.zoom * factor));
    const worldX = (mx - prev.panX) / prev.zoom;
    const worldY = (my - prev.panY) / prev.zoom;
    viewportRef.current = {
      zoom: nextZoom,
      panX: mx - worldX * nextZoom,
      panY: my - worldY * nextZoom,
    };
    scheduleViewportPaint();
  };

  const zoomStepButton = (mult: number) => {
    const el = containerRef.current;
    const prev = viewportRef.current;
    const mx = el ? el.clientWidth / 2 : 400;
    const my = el ? el.clientHeight / 2 : 300;
    const nextZoom = Math.max(0.15, Math.min(2.5, prev.zoom * mult));
    const worldX = (mx - prev.panX) / prev.zoom;
    const worldY = (my - prev.panY) / prev.zoom;
    viewportRef.current = {
      zoom: nextZoom,
      panX: mx - worldX * nextZoom,
      panY: my - worldY * nextZoom,
    };
    scheduleViewportPaint();
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.button !== 1) return;
    setSelectedNodeId(null);
    setSelectedEdgeId(null);
    setEditingNodeId(null);
    historyRef.current = { past: [], future: [] };
    setHistTick((t) => t + 1);
    setEditingEdgeLabelId(null);
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: viewportRef.current.panX,
      origPanY: viewportRef.current.panY,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleNodePointerDown = useCallback((e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation();
    if (editingNodeIdRef.current === node.id) return;
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    setEditingEdgeLabelId(null);
    pushHistory();

    const origPositions = new Map<string, { x: number; y: number }>();
    origPositions.set(node.id, { x: node.x, y: node.y });

    if (node.type === 'group') {
      for (const other of docRef.current.nodes) {
        if (other.id === node.id) continue;
        const cx = other.x + other.width / 2;
        const cy = other.y + other.height / 2;
        if (cx >= node.x && cx <= node.x + node.width && cy >= node.y && cy <= node.y + node.height) {
          origPositions.set(other.id, { x: other.x, y: other.y });
        }
      }
    }

    dragRef.current = {
      kind: 'move',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origPositions,
    };
  }, []);

  const handleNodeDoubleClick = useCallback(
    (e: React.MouseEvent, node: CanvasNode) => {
      e.stopPropagation();
      if (node.type === 'text' || node.type === 'group' || node.type === 'link') {
        setEditingNodeId(node.id);
      } else if (node.type === 'file' && node.file) {
        onOpenNoteByPath(node.file);
      }
    },
    [onOpenNoteByPath]
  );

  const handleResizePointerDown = useCallback((e: React.PointerEvent, node: CanvasNode) => {
    e.stopPropagation();
    setSelectedNodeId(node.id);
    pushHistory();
    dragRef.current = {
      kind: 'resize',
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origW: node.width,
      origH: node.height,
    };
  }, []);

  const handleAnchorPointerDown = useCallback(
    (e: React.PointerEvent, node: CanvasNode, side: CanvasSide) => {
      e.stopPropagation();
      const anchor = getSideAnchor(node, side);
      dragRef.current = { kind: 'connect', fromNode: node.id, fromSide: side };
      setConnecting({ fromNode: node.id, fromSide: side, x: anchor.x, y: anchor.y });
    },
    []
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;

    if (d.kind === 'pan') {
      viewportRef.current.panX = d.origPanX + (e.clientX - d.startX);
      viewportRef.current.panY = d.origPanY + (e.clientY - d.startY);
      scheduleViewportPaint();
      return;
    }

    const zoom = viewportRef.current.zoom;
    if (d.kind === 'move') {
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => {
          const orig = d.origPositions.get(n.id);
          if (!orig) return n;
          const nx = snap(orig.x + dx);
          const ny = snap(orig.y + dy);
          if (nx === n.x && ny === n.y) return n;
          return { ...n, x: nx, y: ny };
        }),
      }));
      setDirty(true);
      return;
    }

    if (d.kind === 'resize') {
      const dx = (e.clientX - d.startX) / zoom;
      const dy = (e.clientY - d.startY) / zoom;
      setDoc((prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) =>
          n.id === d.nodeId
            ? {
                ...n,
                width: Math.max(160, snap(d.origW + dx)),
                height: Math.max(80, snap(d.origH + dy)),
              }
            : n
        ),
      }));
      setDirty(true);
      return;
    }

    if (d.kind === 'connect') {
      const pt = screenToWorld(e.clientX, e.clientY);
      setConnecting({ fromNode: d.fromNode, fromSide: d.fromSide, x: pt.x, y: pt.y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;

    if (d && d.kind === 'connect') {
      const pt = screenToWorld(e.clientX, e.clientY);
      const candidates = [...docRef.current.nodes].reverse();
      const target = candidates.find(
        (n) =>
          n.id !== d.fromNode &&
          pt.x >= n.x - 14 &&
          pt.x <= n.x + n.width + 14 &&
          pt.y >= n.y - 14 &&
          pt.y <= n.y + n.height + 14
      );
      if (target) {
        const fromNodeObj = docRef.current.nodes.find((n) => n.id === d.fromNode);
        const inferred = fromNodeObj
          ? inferSides(fromNodeObj, target)
          : { fromSide: d.fromSide, toSide: 'left' as CanvasSide };
        const existingIds = new Set([
          ...docRef.current.nodes.map((n) => n.id),
          ...docRef.current.edges.map((ed) => ed.id),
        ]);
        const newEdge: CanvasEdge = {
          id: genHexId(existingIds),
          fromNode: d.fromNode,
          fromSide: d.fromSide,
          toNode: target.id,
          toSide: inferred.toSide,
          toEnd: 'arrow',
        };
        pushHistory();
        setDoc((prev) => ({ ...prev, edges: [...prev.edges, newEdge] }));
        setSelectedEdgeId(newEdge.id);
        setSelectedNodeId(null);
        setDirty(true);
      }
      setConnecting(null);
    }
  };

  const getViewportCenterWorld = () => {
    const el = containerRef.current;
    const vp = viewportRef.current;
    if (!el) return { x: 0, y: 0 };
    return {
      x: snap((el.clientWidth / 2 - vp.panX) / vp.zoom),
      y: snap((el.clientHeight / 2 - vp.panY) / vp.zoom),
    };
  };

  const addNode = (partial: Omit<CanvasNode, 'id' | 'x' | 'y'>) => {
    pushHistory();
    const existingIds = new Set([
      ...docRef.current.nodes.map((n) => n.id),
      ...docRef.current.edges.map((e) => e.id),
    ]);
    const center = getViewportCenterWorld();
    const jitter = (docRef.current.nodes.length % 5) * 20;
    const node: CanvasNode = {
      id: genHexId(existingIds),
      x: snap(center.x - partial.width / 2 + jitter),
      y: snap(center.y - partial.height / 2 + jitter),
      ...partial,
    };
    setDoc((prev) => ({
      ...prev,
      nodes: partial.type === 'group' ? [node, ...prev.nodes] : [...prev.nodes, node],
    }));
    setSelectedNodeId(node.id);
    setSelectedEdgeId(null);
    if (partial.type === 'text') setEditingNodeId(node.id);
    setDirty(true);
  };

  const duplicateSelectedNode = () => {
    if (!selectedNodeId) return;
    const orig = doc.nodes.find((n) => n.id === selectedNodeId);
    if (!orig) return;
    pushHistory();
    const existingIds = new Set([...doc.nodes.map((n) => n.id), ...doc.edges.map((e) => e.id)]);
    const copy: CanvasNode = {
      ...orig,
      id: genHexId(existingIds),
      x: orig.x + 40,
      y: orig.y + 40,
    };
    setDoc((prev) => ({ ...prev, nodes: [...prev.nodes, copy] }));
    setSelectedNodeId(copy.id);
    setDirty(true);
  };

  const updateNode = useCallback((id: string, patch: Partial<CanvasNode>) => {
    setDoc((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    }));
    setDirty(true);
  }, []);

  const updateEdge = useCallback((id: string, patch: Partial<CanvasEdge>) => {
    setDoc((prev) => ({
      ...prev,
      edges: prev.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    }));
    setDirty(true);
  }, []);

  const handleFinishEdit = useCallback(() => setEditingNodeId(null), []);

  const handleSelectEdge = useCallback((id: string) => {
    setSelectedEdgeId(id);
    setSelectedNodeId(null);
    setEditingNodeId(null);
  }, []);

  const handleEditEdgeLabel = useCallback((id: string) => {
    setSelectedEdgeId(id);
    setSelectedNodeId(null);
    setEditingEdgeLabelId(id);
  }, []);

  const handleAutoLayout = () => {
    const curNodes = docRef.current.nodes;
    const curEdges = docRef.current.edges;
    if (curNodes.length === 0) return;
    pushHistory();

    const groups = curNodes.filter((n) => n.type === 'group');
    const cards = curNodes.filter((n) => n.type !== 'group');

    // Remember which cards belonged to which group before moving
    const groupChildren = new Map<string, string[]>();
    for (const g of groups) {
      const kids: string[] = [];
      for (const c of cards) {
        const cx = c.x + c.width / 2;
        const cy = c.y + c.height / 2;
        if (cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height) {
          kids.push(c.id);
        }
      }
      groupChildren.set(g.id, kids);
    }

    // BFS topological layering for cards
    const cardIds = new Set(cards.map((c) => c.id));
    const inDeg = new Map<string, number>();
    const outAdj = new Map<string, string[]>();
    for (const c of cards) {
      inDeg.set(c.id, 0);
      outAdj.set(c.id, []);
    }
    for (const e of curEdges) {
      if (cardIds.has(e.fromNode) && cardIds.has(e.toNode) && e.fromNode !== e.toNode) {
        inDeg.set(e.toNode, (inDeg.get(e.toNode) || 0) + 1);
        outAdj.get(e.fromNode)!.push(e.toNode);
      }
    }

    const layerMap = new Map<string, number>();
    const queue: string[] = [];
    for (const c of cards) {
      if ((inDeg.get(c.id) || 0) === 0) {
        layerMap.set(c.id, 0);
        queue.push(c.id);
      }
    }
    if (queue.length === 0 && cards.length > 0) {
      layerMap.set(cards[0].id, 0);
      queue.push(cards[0].id);
    }
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      const uLayer = layerMap.get(u) || 0;
      for (const v of outAdj.get(u) || []) {
        if (!layerMap.has(v)) {
          layerMap.set(v, uLayer + 1);
          queue.push(v);
        }
      }
    }
    let maxLayer = 0;
    for (const l of layerMap.values()) maxLayer = Math.max(maxLayer, l);
    for (const c of cards) {
      if (!layerMap.has(c.id)) {
        layerMap.set(c.id, maxLayer + 1);
      }
    }

    const columns = new Map<number, CanvasNode[]>();
    for (const c of cards) {
      const col = layerMap.get(c.id) || 0;
      const arr = columns.get(col) || [];
      arr.push(c);
      columns.set(col, arr);
    }

    const sortedCols = Array.from(columns.keys()).sort((a, b) => a - b);
    const placed = new Map<string, CanvasNode>();
    let curX = 0;
    for (const colIdx of sortedCols) {
      const colCards = columns.get(colIdx) || [];
      let colMaxW = 0;
      let curY = 0;
      for (const c of colCards) {
        placed.set(c.id, { ...c, x: snap(curX), y: snap(curY) });
        curY += c.height + 48;
        colMaxW = Math.max(colMaxW, c.width);
      }
      curX += colMaxW + 100;
    }

    const nextGroups = groups.map((g) => {
      const kids = (groupChildren.get(g.id) || [])
        .map((id) => placed.get(id))
        .filter((n): n is CanvasNode => Boolean(n));
      if (kids.length === 0) return g;
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const k of kids) {
        minX = Math.min(minX, k.x);
        minY = Math.min(minY, k.y);
        maxX = Math.max(maxX, k.x + k.width);
        maxY = Math.max(maxY, k.y + k.height);
      }
      const pad = 36;
      return {
        ...g,
        x: snap(minX - pad),
        y: snap(minY - pad),
        width: snap(maxX - minX + pad * 2),
        height: snap(maxY - minY + pad * 2),
      };
    });

    const nextNodes: CanvasNode[] = [
      ...nextGroups,
      ...cards.map((c) => placed.get(c.id) || c),
    ];
    setDoc((prev) => ({ ...prev, nodes: nextNodes }));
    setDirty(true);
    window.setTimeout(() => fitToView(nextNodes), 20);
  };

  const handleExport = (format: 'svg' | 'png') => {
    setExportMenuOpen(false);
    const svgStr = buildCanvasExportSVG(docRef.current);
    const baseName = (activeCanvasPath || 'canvas').split('/').pop()?.replace(/\.canvas$/i, '') || 'canvas';
    if (format === 'svg') {
      const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
      triggerDownload(blob, `${baseName}.svg`);
      return;
    }
    // Render SVG onto 2x offscreen canvas for crisp PNG download
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = Math.min(4096, img.width * scale);
      canvas.height = Math.min(4096, img.height * scale);
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#08090d';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((pngBlob) => {
          if (pngBlob) triggerDownload(pngBlob, `${baseName}.png`);
          URL.revokeObjectURL(url);
        }, 'image/png');
      } else {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handleCreateNewCanvas = async () => {
    const clean = newCanvasName.trim().replace(/\.canvas$/i, '');
    if (!clean) return;
    const relPath = clean.includes('/') ? `${clean}.canvas` : `Canvas/${clean}.canvas`;
    const emptyJson = JSON.stringify({ nodes: [], edges: [] }, null, 2);
    await onSaveCanvas(relPath, emptyJson);
    setNewCanvasName('');
    setNewCanvasModal(false);
    onSelectCanvasPath(relPath);
  };

  const nodeMap = useMemo(() => {
    const m = new Map<string, CanvasNode>();
    for (const n of doc.nodes) m.set(n.id, n);
    return m;
  }, [doc.nodes]);

  const selectedNode = selectedNodeId ? nodeMap.get(selectedNodeId) || null : null;
  const selectedEdge = selectedEdgeId ? doc.edges.find((e) => e.id === selectedEdgeId) || null : null;

  const filteredVaultFiles = useMemo(() => {
    const q = filePickerQuery.trim().toLowerCase();
    return allNodes
      .filter((n) => !q || n.path.toLowerCase().includes(q) || n.title.toLowerCase().includes(q))
      .slice(0, 14);
  }, [allNodes, filePickerQuery]);

  const orderedNodes = useMemo(() => {
    const groups = doc.nodes.filter((n) => n.type === 'group');
    const others = doc.nodes.filter((n) => n.type !== 'group');
    return [...groups, ...others];
  }, [doc.nodes]);

  const newCanvasModalEl = newCanvasModal ? (
    <div
      onClick={() => setNewCanvasModal(false)}
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-xl bg-[#11141b] border border-white/15 p-4 space-y-3 shadow-2xl"
      >
        <div className="text-sm font-semibold text-zinc-100">Create New Canvas</div>
        <input
          autoFocus
          value={newCanvasName}
          onChange={(e) => setNewCanvasName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleCreateNewCanvas()}
          placeholder="e.g. Architecture_Map or Canvas/Ideas"
          className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-white/15 text-xs text-zinc-100 focus:outline-none"
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={() => setNewCanvasModal(false)}
            className="px-3 py-1.5 rounded-lg text-xs text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleCreateNewCanvas}
            className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs cursor-pointer"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Canvas Hub / List View (shown on fresh app launch or when clicking Back)
  if (!activeCanvasPath) {
    return (
      <div className="h-full w-full flex flex-col bg-[#08090d] text-zinc-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] bg-[#0e1016] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <LayoutDashboard className="size-4 text-zinc-300" />
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">Canvas Workspace</h2>
              <p className="text-[11px] text-zinc-400">
                {canvasNodes.length} JSON Canvas {canvasNodes.length === 1 ? 'file' : 'files'} in vault
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="size-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
                placeholder="Filter canvases..."
                className="pl-8 pr-3 py-1.5 w-52 rounded-lg bg-[#151821] border border-white/[0.09] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
              />
            </div>

            <button
              onClick={() => setNewCanvasModal(true)}
              className="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>New Canvas</span>
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {filteredCanvasList.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center gap-3 text-zinc-400">
              <LayoutDashboard className="size-8 text-zinc-600" />
              <p className="text-sm">
                {canvasNodes.length === 0
                  ? 'No .canvas files found in this vault yet.'
                  : 'No canvases match your search.'}
              </p>
              {canvasNodes.length === 0 && (
                <button
                  onClick={() => setNewCanvasModal(true)}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Create First Canvas</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {filteredCanvasList.map((cn) => {
                const updatedDate = cn.updatedAt ? cn.updatedAt.slice(0, 10) : '';
                const folder = cn.path.includes('/') ? cn.path.slice(0, cn.path.lastIndexOf('/')) : 'Root';
                return (
                  <button
                    key={cn.path}
                    onClick={() => onSelectCanvasPath(cn.path)}
                    className="group text-left rounded-xl bg-[#10131a] hover:bg-[#151923] border border-white/[0.08] hover:border-white/20 p-4 flex flex-col justify-between gap-3 transition cursor-pointer"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-zinc-100 group-hover:text-white truncate">
                          {cn.title.replace(/\.canvas$/i, '')}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 shrink-0">
                          .canvas
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500 truncate">{cn.path}</div>
                      {cn.description && (
                        <p className="text-[11px] text-zinc-400 line-clamp-2 leading-relaxed pt-0.5">
                          {cn.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-2.5 border-t border-white/[0.06] flex items-center justify-between text-[10px] font-mono text-zinc-500">
                      <span className="truncate max-w-[60%]">{folder}</span>
                      <span className="tabular-nums shrink-0">
                        {cn.inDegree + cn.outDegree} links{updatedDate ? ` · ${updatedDate}` : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {newCanvasModalEl}
      </div>
    );
  }

  return (
    <div className="h-full w-full flex flex-col bg-[#08090d] text-zinc-100 select-none overflow-hidden">
      {/* Top Canvas Toolbar */}
      <div className="h-11 shrink-0 px-3 border-b border-white/[0.08] bg-[#0e1016] flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={() => onSelectCanvasPath(null)}
            className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 hover:text-white flex items-center gap-1 cursor-pointer shrink-0"
            title="Back to Canvas List"
          >
            <ArrowLeft className="size-3.5" />
            <span className="hidden sm:inline">Canvases</span>
          </button>

          <select
            aria-label="Select canvas file"
            value={activeCanvasPath || ''}
            onChange={(e) => onSelectCanvasPath(e.target.value)}
            className="bg-[#151821] border border-white/[0.1] rounded-lg px-2.5 py-1 text-xs font-mono text-zinc-100 max-w-[230px] truncate focus:outline-none focus:border-white/25"
          >
            {canvasNodes.length === 0 && <option value="">No .canvas files</option>}
            {canvasNodes.map((cn) => (
              <option key={cn.path} value={cn.path}>
                {cn.path}
              </option>
            ))}
          </select>

          <button
            onClick={() => setNewCanvasModal(true)}
            className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-300 hover:text-white flex items-center gap-1 cursor-pointer"
            title="Create New .canvas File"
          >
            <FolderPlus className="size-3.5" />
            <span className="hidden sm:inline">New</span>
          </button>

          {dirty && (
            <span className="text-[10px] font-mono text-amber-300 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30">
              Unsaved
            </span>
          )}
        </div>

        {/* Center: Add Node Tools */}
        <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08]">
          <button
            onClick={() =>
              addNode({
                type: 'text',
                width: 300,
                height: 160,
                text: '### New Card\n\nDouble-click to edit Markdown.',
              })
            }
            disabled={!activeCanvasPath}
            className="px-2 py-1 rounded-md text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center gap-1 cursor-pointer disabled:opacity-35"
            title="Add Text Card"
          >
            <Type className="size-3.5" />
            <span className="hidden md:inline">Text</span>
          </button>
          <button
            onClick={() =>
              addNode({
                type: 'group',
                width: 480,
                height: 320,
                label: 'New Group',
                color: '5',
              })
            }
            disabled={!activeCanvasPath}
            className="px-2 py-1 rounded-md text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center gap-1 cursor-pointer disabled:opacity-35"
            title="Add Group Container"
          >
            <SquareDashed className="size-3.5" />
            <span className="hidden md:inline">Group</span>
          </button>
          <button
            onClick={() => {
              setFilePickerQuery('');
              setFilePickerModal(true);
            }}
            disabled={!activeCanvasPath}
            className="px-2 py-1 rounded-md text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center gap-1 cursor-pointer disabled:opacity-35"
            title="Add Vault File Card"
          >
            <FileText className="size-3.5" />
            <span className="hidden md:inline">File</span>
          </button>
          <button
            onClick={() =>
              addNode({
                type: 'link',
                width: 300,
                height: 110,
                url: 'https://github.com/Akane-UX/NeuroVault',
              })
            }
            disabled={!activeCanvasPath}
            className="px-2 py-1 rounded-md text-xs text-zinc-300 hover:text-white hover:bg-white/[0.08] flex items-center gap-1 cursor-pointer disabled:opacity-35"
            title="Add Web Link Card"
          >
            <Link2 className="size-3.5" />
            <span className="hidden md:inline">Link</span>
          </button>
        </div>

        {/* Right: Undo/Redo, Auto-Layout, Export, Zoom, Grid, Fit, Save */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center bg-white/[0.04] rounded-lg border border-white/[0.08] overflow-hidden">
            <button
              onClick={handleUndo}
              disabled={historyRef.current.past.length === 0}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 cursor-pointer"
              title="Undo (Ctrl+Z)"
            >
              <Undo2 className="size-3.5" />
            </button>
            <button
              onClick={handleRedo}
              disabled={historyRef.current.future.length === 0}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] border-l border-white/[0.08] disabled:opacity-30 cursor-pointer"
              title="Redo (Ctrl+Shift+Z)"
            >
              <Redo2 className="size-3.5" />
            </button>
          </div>

          <button
            onClick={handleAutoLayout}
            disabled={doc.nodes.length === 0}
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer"
            title="Auto-Layout Cards (Undoable with Ctrl+Z)"
          >
            <LayoutGrid className="size-3.5" />
          </button>

          <div className="relative">
            <button
              onClick={() => setExportMenuOpen((v) => !v)}
              disabled={doc.nodes.length === 0}
              className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-white disabled:opacity-35 cursor-pointer"
              title="Export Canvas (SVG / PNG)"
            >
              <Download className="size-3.5" />
            </button>
            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-36 rounded-lg bg-[#11141b] border border-white/15 p-1 shadow-2xl z-30 text-xs">
                <button
                  onClick={() => handleExport('svg')}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-white/[0.08] text-zinc-200 cursor-pointer"
                >
                  Export as SVG
                </button>
                <button
                  onClick={() => handleExport('png')}
                  className="w-full text-left px-2.5 py-1.5 rounded hover:bg-white/[0.08] text-zinc-200 cursor-pointer"
                >
                  Export as PNG
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center bg-white/[0.04] rounded-lg border border-white/[0.08] overflow-hidden">
            <button
              onClick={() => zoomStepButton(1 / 1.18)}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <span
              ref={zoomLabelRef}
              className="px-1.5 text-[10px] font-mono tabular-nums text-zinc-300 w-10 text-center"
            >
              80%
            </span>
            <button
              onClick={() => zoomStepButton(1.18)}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              onClick={() => fitToView(doc.nodes)}
              className="p-1.5 text-zinc-400 hover:text-white hover:bg-white/[0.07] border-l border-white/[0.08] cursor-pointer"
              title="Fit All Nodes to View"
            >
              <Maximize2 className="size-3.5" />
            </button>
          </div>

          <button
            onClick={() => setSnapToGrid((v) => !v)}
            className={`p-1.5 rounded-lg border text-xs cursor-pointer ${
              snapToGrid
                ? 'bg-white/[0.12] border-white/20 text-zinc-100'
                : 'bg-white/[0.04] border-white/[0.08] text-zinc-500 hover:text-zinc-200'
            }`}
            title="Toggle 20px Grid Snap"
          >
            <Grid className="size-3.5" />
          </button>

          <button
            onClick={handleSave}
            disabled={!activeCanvasPath || saving || !dirty}
            className="px-3 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-35"
            title="Save Canvas (Ctrl+S)"
          >
            <Save className="size-3.5" />
            <span>{saving ? 'Saving' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Infinite Canvas Viewport (Static lightweight dot-grid: ZERO background repaint during zoom!) */}
      <div
        ref={containerRef}
        data-canvas-viewport="true"
        onWheel={handleWheel}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        style={{
          backgroundImage: 'radial-gradient(rgba(255,255,255,0.09) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
        className="flex-1 relative overflow-hidden cursor-grab active:cursor-grabbing"
      >
        {loading && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50 text-xs font-mono text-zinc-400">
            Loading canvas...
          </div>
        )}

        {loadError && (
          <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 px-4 py-2 rounded-lg bg-rose-950/90 border border-rose-500/40 text-xs text-rose-200">
            {loadError}
          </div>
        )}

        {!activeCanvasPath && !loading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-zinc-400">
            <p className="text-sm">No `.canvas` file found in this vault yet.</p>
            <button
              onClick={() => setNewCanvasModal(true)}
              className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>Create First Canvas</span>
            </button>
          </div>
        )}

        {/* GPU-Composited World Space Layer (transformed directly via ref in rAF) */}
        <div
          ref={worldRef}
          style={{ transformOrigin: '0 0' }}
          className="absolute top-0 left-0 will-change-transform"
        >
          <CanvasEdgesLayer
            edges={doc.edges}
            nodeMap={nodeMap}
            selectedEdgeId={selectedEdgeId}
            connecting={connecting}
            onSelectEdge={handleSelectEdge}
            onEditEdgeLabel={handleEditEdgeLabel}
          />

          {orderedNodes.map((node) => (
            <CanvasCard
              key={node.id}
              node={node}
              isSelected={node.id === selectedNodeId}
              isEditing={node.id === editingNodeId}
              onPointerDown={handleNodePointerDown}
              onDoubleClick={handleNodeDoubleClick}
              onAnchorPointerDown={handleAnchorPointerDown}
              onResizePointerDown={handleResizePointerDown}
              onUpdateNode={updateNode}
              onFinishEdit={handleFinishEdit}
              onOpenNoteByPath={onOpenNoteByPath}
              onNavigateWikilink={onNavigateWikilink}
            />
          ))}
        </div>

        {/* Floating Selection Context Bar (Node or Edge) */}
        {(selectedNode || selectedEdge) && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#11141b] border border-white/15 shadow-2xl text-xs"
          >
            <div className="flex items-center gap-1">
              <button
                onClick={() =>
                  selectedNode
                    ? updateNode(selectedNode.id, { color: undefined })
                    : selectedEdge && updateEdge(selectedEdge.id, { color: undefined })
                }
                className="size-4 rounded-full bg-zinc-700 border border-white/25 hover:scale-110 transition cursor-pointer"
                title="Default color"
              />
              {Object.entries(PRESET_COLORS).map(([key, c]) => (
                <button
                  key={key}
                  onClick={() =>
                    selectedNode
                      ? updateNode(selectedNode.id, { color: key })
                      : selectedEdge && updateEdge(selectedEdge.id, { color: key })
                  }
                  style={{ backgroundColor: c.border }}
                  className="size-4 rounded-full border border-black/40 hover:scale-110 transition cursor-pointer"
                  title={c.label}
                />
              ))}
            </div>

            <div className="h-4 w-px bg-white/10" />

            {selectedNode && (
              <>
                {(selectedNode.type === 'text' ||
                  selectedNode.type === 'group' ||
                  selectedNode.type === 'link') && (
                  <button
                    onClick={() => setEditingNodeId(selectedNode.id)}
                    className="px-2 py-0.5 rounded hover:bg-white/[0.08] text-zinc-200 cursor-pointer"
                  >
                    Edit
                  </button>
                )}
                <button
                  onClick={duplicateSelectedNode}
                  className="p-1 rounded hover:bg-white/[0.08] text-zinc-300 hover:text-white cursor-pointer"
                  title="Duplicate Node"
                >
                  <Copy className="size-3.5" />
                </button>
              </>
            )}

            {selectedEdge && (
              <input
                value={selectedEdge.label || ''}
                autoFocus={editingEdgeLabelId === selectedEdge.id}
                onChange={(e) => updateEdge(selectedEdge.id, { label: e.target.value })}
                placeholder="Edge label..."
                className="w-32 px-2 py-0.5 rounded bg-zinc-950 border border-white/15 text-xs text-zinc-100 focus:outline-none"
              />
            )}

            <button
              onClick={deleteSelection}
              className="p-1 rounded hover:bg-rose-500/20 text-rose-400 hover:text-rose-200 cursor-pointer"
              title="Delete (Del)"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
        )}

        <div className="pointer-events-none absolute bottom-3 right-3 text-[10px] font-mono text-zinc-500 tabular-nums">
          {doc.nodes.length} cards / {doc.edges.length} edges
        </div>
      </div>

      {/* Create New Canvas Modal */}
      {newCanvasModalEl}

      {/* Pick Vault File Modal */}
      {filePickerModal && (
        <div
          onClick={() => setFilePickerModal(false)}
          className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-24 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-[#11141b] border border-white/15 overflow-hidden shadow-2xl"
          >
            <div className="px-3.5 py-2.5 border-b border-white/[0.08]">
              <input
                autoFocus
                value={filePickerQuery}
                onChange={(e) => setFilePickerQuery(e.target.value)}
                placeholder="Search vault note to embed as File card..."
                className="w-full bg-transparent text-xs text-zinc-100 focus:outline-none"
              />
            </div>
            <div className="max-h-72 overflow-y-auto p-1.5 space-y-0.5">
              {filteredVaultFiles.map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    addNode({
                      type: 'file',
                      width: 340,
                      height: 150,
                      file: n.path,
                    });
                    setFilePickerModal(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-white/[0.08] cursor-pointer"
                >
                  <div className="text-xs font-medium text-zinc-100 truncate">{n.title}</div>
                  <div className="text-[10px] font-mono text-zinc-500 truncate">{n.path}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

function renderCanvasMarkdown(
  text: string,
  onNavigateWikilink: (target: string) => void
): React.ReactNode[] {
  return text.split('\n').map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="text-xs font-semibold text-zinc-100 pt-0.5">
          {renderInline(line.slice(4), onNavigateWikilink)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="text-sm font-semibold text-zinc-100 pt-0.5">
          {renderInline(line.slice(3), onNavigateWikilink)}
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={i} className="text-base font-bold text-zinc-50">
          {renderInline(line.slice(2), onNavigateWikilink)}
        </h1>
      );
    }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      return (
        <div key={i} className="pl-2 flex gap-1.5 text-zinc-300">
          <span className="text-zinc-500">-</span>
          <span>{renderInline(line.slice(2), onNavigateWikilink)}</span>
        </div>
      );
    }
    if (line.trim() === '') return <div key={i} className="h-1.5" />;
    return (
      <p key={i} className="text-zinc-300">
        {renderInline(line, onNavigateWikilink)}
      </p>
    );
  });
}

function renderInline(
  line: string,
  onNavigateWikilink: (target: string) => void
): React.ReactNode[] {
  const parts = line.split(/(\[\[[^\]]+\]\]|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, idx) => {
    if (p.startsWith('[[') && p.endsWith(']]')) {
      const inner = p.slice(2, -2);
      const [target, alias] = inner.split('|');
      return (
        <button
          key={idx}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onNavigateWikilink(target.trim())}
          className="text-sky-300 hover:underline font-medium cursor-pointer"
        >
          {alias || target}
        </button>
      );
    }
    if (p.startsWith('**') && p.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-zinc-100">
          {p.slice(2, -2)}
        </strong>
      );
    }
    if (p.startsWith('`') && p.endsWith('`')) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-zinc-900 text-zinc-200 font-mono text-[11px]">
          {p.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{p}</React.Fragment>;
  });
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function buildCanvasExportSVG(doc: CanvasDoc): string {
  if (doc.nodes.length === 0) {
    return '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="#08090d"/></svg>';
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const n of doc.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y - (n.type === 'group' ? 28 : 0));
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  const pad = 48;
  const vx = Math.floor(minX - pad);
  const vy = Math.floor(minY - pad);
  const vw = Math.max(400, Math.ceil(maxX - minX + pad * 2));
  const vh = Math.max(300, Math.ceil(maxY - minY + pad * 2));

  const nodeMap = new Map<string, CanvasNode>();
  for (const n of doc.nodes) nodeMap.set(n.id, n);

  const parts: string[] = [];
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}">`
  );
  parts.push(`<defs>`);
  parts.push(
    `<marker id="exp-arr" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M 0 1 L 8 5 L 0 9 z" fill="#9ca3af"/></marker>`
  );
  parts.push(`</defs>`);
  parts.push(`<rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="#08090d"/>`);

  // Groups first
  for (const n of doc.nodes.filter((x) => x.type === 'group')) {
    const col = resolveColor(n.color);
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" fill="${col.bg}" stroke="${col.border}" stroke-width="1.5" stroke-dasharray="6 4"/>`
    );
    if (n.label) {
      parts.push(
        `<text x="${n.x + 10}" y="${n.y - 10}" fill="#e4e4e7" font-family="-apple-system, sans-serif" font-size="13" font-weight="600">${escapeXml(n.label)}</text>`
      );
    }
  }

  // Edges
  for (const e of doc.edges) {
    const a = nodeMap.get(e.fromNode);
    const b = nodeMap.get(e.toNode);
    if (!a || !b) continue;
    const inf = inferSides(a, b);
    const s1 = e.fromSide || inf.fromSide;
    const s2 = e.toSide || inf.toSide;
    const { d, midX, midY } = buildEdgePath(getSideAnchor(a, s1), s1, getSideAnchor(b, s2), s2);
    const col = resolveColor(e.color);
    parts.push(
      `<path d="${d}" fill="none" stroke="${col.stroke}" stroke-width="1.8" marker-end="url(#exp-arr)"/>`
    );
    if (e.label) {
      const pw = Math.max(44, Math.min(220, e.label.length * 6.8 + 18));
      parts.push(
        `<rect x="${midX - pw / 2}" y="${midY - 11}" width="${pw}" height="22" rx="11" fill="#0e1016" stroke="rgba(255,255,255,0.18)"/>`
      );
      parts.push(
        `<text x="${midX}" y="${midY + 3.5}" text-anchor="middle" fill="#e4e4e7" font-family="-apple-system, sans-serif" font-size="11">${escapeXml(e.label)}</text>`
      );
    }
  }

  // Non-group cards
  for (const n of doc.nodes.filter((x) => x.type !== 'group')) {
    const col = resolveColor(n.color);
    const fill = n.color ? col.bg : '#11141b';
    parts.push(
      `<rect x="${n.x}" y="${n.y}" width="${n.width}" height="${n.height}" rx="12" fill="${fill}" stroke="${col.border}" stroke-width="1.5"/>`
    );
    const rawText =
      n.type === 'text'
        ? n.text || ''
        : n.type === 'file'
          ? `FILE: ${n.file || ''}`
          : `LINK: ${n.url || ''}`;
    const maxChars = Math.max(18, Math.floor((n.width - 28) / 6.8));
    const lines = rawText
      .split('\n')
      .slice(0, Math.max(2, Math.floor((n.height - 28) / 18)));
    lines.forEach((ln, idx) => {
      const clean = ln.replace(/^#+\s*/, '').slice(0, maxChars);
      const isHeading = ln.startsWith('#');
      parts.push(
        `<text x="${n.x + 14}" y="${n.y + 24 + idx * 18}" fill="${isHeading ? '#f4f4f5' : '#d4d4d8'}" font-family="-apple-system, sans-serif" font-size="${isHeading ? 13 : 11.5}" font-weight="${isHeading ? 600 : 400}">${escapeXml(clean)}</text>`
      );
    });
  }

  parts.push(`</svg>`);
  return parts.join('\n');
}

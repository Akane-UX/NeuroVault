import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Crosshair,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { NODE_TYPE_COLORS, type MemoryEdge, type MemoryNode } from '../types';

interface Graph2DViewProps {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onOpenEditor: (node: MemoryNode) => void;
  leftHudOffset?: number;
  rightHudOffset?: string;
}

interface Graph2DSettings {
  search: string;
  showOrphans: boolean;
  showCanvas: boolean;
  localDepth: 0 | 1 | 2;
  arrows: boolean;
  textFadeThreshold: number; // zoom scale threshold where labels fade in (0.3 - 2.0)
  nodeSize: number; // multiplier (0.5 - 2.2)
  linkThickness: number; // px (0.4 - 3.5)
  linkOpacity: number; // 0.05 - 0.9
  colorMode: 'stellar' | 'type';
  centerForce: number; // 0.0 - 1.0
  repelForce: number; // 0.2 - 2.5
  linkForce: number; // 0.1 - 2.0
  linkDistance: number; // 30 - 180
}

const DEFAULT_SETTINGS: Graph2DSettings = {
  search: '',
  showOrphans: true,
  showCanvas: true,
  localDepth: 0,
  arrows: false,
  textFadeThreshold: 0.95,
  nodeSize: 0.9,
  linkThickness: 0.9,
  linkOpacity: 0.24,
  colorMode: 'stellar',
  centerForce: 0.14,
  repelForce: 1.85,
  linkForce: 0.55,
  linkDistance: 128,
};

const STORAGE_KEY = 'nv_graph2d_settings_v2';

interface SimNode {
  id: string;
  node: MemoryNode;
  deg: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  pinned: boolean;
}

interface SimEdge {
  source: number;
  target: number;
  edge: MemoryEdge;
}

const STELLAR_RGB: Array<{ t: number; r: number; g: number; b: number }> = [
  { t: 0.0, r: 232, g: 106, b: 76 },
  { t: 0.28, r: 245, g: 158, b: 86 },
  { t: 0.54, r: 253, g: 230, b: 138 },
  { t: 0.8, r: 147, g: 197, b: 253 },
  { t: 1.0, r: 248, g: 250, b: 252 },
];

function stellarHex(deg: number, maxDeg: number): string {
  const t = Math.min(1, Math.log1p(Math.max(0, deg)) / Math.log1p(Math.max(8, maxDeg)));
  for (let i = 0; i < STELLAR_RGB.length - 1; i++) {
    const a = STELLAR_RGB[i];
    const b = STELLAR_RGB[i + 1];
    if (t <= b.t) {
      const f = (t - a.t) / Math.max(0.0001, b.t - a.t);
      const r = Math.round(a.r + (b.r - a.r) * f);
      const g = Math.round(a.g + (b.g - a.g) * f);
      const bl = Math.round(a.b + (b.b - a.b) * f);
      return `rgb(${r},${g},${bl})`;
    }
  }
  return 'rgb(248,250,252)';
}

function hashSeed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export const Graph2DView: React.FC<Graph2DViewProps> = ({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
  onOpenEditor,
  leftHudOffset = 0,
  rightHudOffset = '0px',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [settings, setSettings] = useState<Graph2DSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<Graph2DSettings>;
        return { ...DEFAULT_SETTINGS, ...parsed, search: '' };
      }
    } catch {
      // ignore storage errors
    }
    return DEFAULT_SETTINGS;
  });

  const [settingsOpen, setSettingsOpen] = useState(true);
  const [secFilters, setSecFilters] = useState(true);
  const [secDisplay, setSecDisplay] = useState(true);
  const [secForces, setSecForces] = useState(true);

  useEffect(() => {
    try {
      const { search: _omit, ...persistable } = settings;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persistable));
    } catch {
      // ignore storage errors
    }
  }, [settings]);

  // Filter nodes & edges according to Obsidian-style Filter settings
  const filteredGraph = useMemo(() => {
    const q = settings.search.trim().toLowerCase();
    let baseNodes = nodes.filter((n) => {
      if (!settings.showCanvas && (n.isCanvas || n.path.endsWith('.canvas'))) return false;
      if (!settings.showOrphans && n.inDegree + n.outDegree === 0) return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.path.toLowerCase().includes(q) ||
          (n.project || '').toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });

    // Local Graph Depth filter around selected node
    if (settings.localDepth > 0 && selectedNodeId) {
      const adj = new Map<string, string[]>();
      for (const e of edges) {
        const a = adj.get(e.source) || [];
        a.push(e.target);
        adj.set(e.source, a);
        const b = adj.get(e.target) || [];
        b.push(e.source);
        adj.set(e.target, b);
      }
      const allowed = new Set<string>([selectedNodeId]);
      let frontier = [selectedNodeId];
      for (let hop = 0; hop < settings.localDepth; hop++) {
        const next: string[] = [];
        for (const id of frontier) {
          for (const nb of adj.get(id) || []) {
            if (!allowed.has(nb)) {
              allowed.add(nb);
              next.push(nb);
            }
          }
        }
        frontier = next;
      }
      baseNodes = baseNodes.filter((n) => allowed.has(n.id));
    }

    const idSet = new Set(baseNodes.map((n) => n.id));
    const baseEdges = edges.filter((e) => idSet.has(e.source) && idSet.has(e.target) && e.source !== e.target);
    return { nodes: baseNodes, edges: baseEdges };
  }, [nodes, edges, settings.search, settings.showOrphans, settings.showCanvas, settings.localDepth, selectedNodeId]);

  // Persistent refs for physics & viewport so 60 FPS canvas loop never triggers React re-renders
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const selectedIdRef = useRef(selectedNodeId);
  selectedIdRef.current = selectedNodeId;
  const callbacksRef = useRef({ onSelectNode, onOpenEditor });
  callbacksRef.current = { onSelectNode, onOpenEditor };

  const simRef = useRef<{
    nodes: SimNode[];
    edges: SimEdge[];
    adj: Map<number, Set<number>>;
    posCache: Map<string, { x: number; y: number; pinned: boolean }>;
    cam: { x: number; y: number; zoom: number };
    hoveredIdx: number;
    dragIdx: number;
    alpha: number;
  }>({
    nodes: [],
    edges: [],
    adj: new Map(),
    posCache: new Map(),
    cam: { x: 0, y: 0, zoom: 0.72 },
    hoveredIdx: -1,
    dragIdx: -1,
    alpha: 1.0,
  });

  // Sync filtered nodes/edges into physics simulation while preserving existing node positions
  useEffect(() => {
    const sim = simRef.current;
    let maxDeg = 8;
    for (const n of filteredGraph.nodes) {
      const d = n.inDegree + n.outDegree;
      if (d > maxDeg) maxDeg = d;
    }

    const idxMap = new Map<string, number>();
    const nextNodes: SimNode[] = filteredGraph.nodes.map((n, i) => {
      idxMap.set(n.id, i);
      const deg = n.inDegree + n.outDegree;
      const cached = sim.posCache.get(n.id);
      const angle = hashSeed(n.id + ':a') * Math.PI * 2;
      const dist = 70 + hashSeed(n.id + ':r') * Math.min(620, Math.sqrt(filteredGraph.nodes.length + 1) * 48);
      const radius = 2.6 + Math.min(6.2, Math.log2(deg + 1) * 1.25);
      const color =
        settingsRef.current.colorMode === 'stellar'
          ? stellarHex(deg, maxDeg)
          : NODE_TYPE_COLORS[n.type] || NODE_TYPE_COLORS.note;

      return {
        id: n.id,
        node: n,
        deg,
        x: cached ? cached.x : Math.cos(angle) * dist,
        y: cached ? cached.y : Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius,
        color,
        pinned: cached ? cached.pinned : false,
      };
    });

    const nextEdges: SimEdge[] = [];
    const adj = new Map<number, Set<number>>();
    for (const e of filteredGraph.edges) {
      const s = idxMap.get(e.source);
      const t = idxMap.get(e.target);
      if (s === undefined || t === undefined) continue;
      nextEdges.push({ source: s, target: t, edge: e });
      if (!adj.has(s)) adj.set(s, new Set());
      if (!adj.has(t)) adj.set(t, new Set());
      adj.get(s)!.add(t);
      adj.get(t)!.add(s);
    }

    sim.nodes = nextNodes;
    sim.edges = nextEdges;
    sim.adj = adj;
    sim.hoveredIdx = -1;
    sim.dragIdx = -1;
    sim.alpha = 1.0;
  }, [filteredGraph]);

  // Re-color nodes when colorMode changes & gently wake physics when force sliders change
  useEffect(() => {
    const sim = simRef.current;
    let maxDeg = 8;
    for (const sn of sim.nodes) {
      if (sn.deg > maxDeg) maxDeg = sn.deg;
    }
    for (const sn of sim.nodes) {
      sn.color =
        settings.colorMode === 'stellar'
          ? stellarHex(sn.deg, maxDeg)
          : NODE_TYPE_COLORS[sn.node.type] || NODE_TYPE_COLORS.note;
    }
  }, [settings.colorMode]);

  useEffect(() => {
    simRef.current.alpha = Math.max(simRef.current.alpha, 0.45);
  }, [settings.centerForce, settings.repelForce, settings.linkForce, settings.linkDistance]);

  const fitView = useCallback(() => {
    const sim = simRef.current;
    const canvas = canvasRef.current;
    if (!canvas || sim.nodes.length === 0) {
      sim.cam = { x: 0, y: 0, zoom: 1 };
      return;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of sim.nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const spanX = Math.max(120, maxX - minX + 120);
    const spanY = Math.max(120, maxY - minY + 120);
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 600;
    const zoom = Math.max(0.18, Math.min(2.2, Math.min(w / spanX, h / spanY) * 0.85));
    sim.cam = { x: cx, y: cy, zoom };
  }, []);

  const zoomBy = useCallback((factor: number) => {
    const cam = simRef.current.cam;
    cam.zoom = Math.max(0.15, Math.min(4.5, cam.zoom * factor));
  }, []);

  // Main 60 FPS Canvas + Force Physics + Pointer Drag/Pan/Zoom loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || 800;
    let height = container.clientHeight || 600;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = Math.max(1, container.clientWidth);
      height = Math.max(1, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    const screenToWorld = (sx: number, sy: number) => {
      const cam = simRef.current.cam;
      return {
        x: (sx - width * 0.5) / cam.zoom + cam.x,
        y: (sy - height * 0.5) / cam.zoom + cam.y,
      };
    };

    const pickNode = (sx: number, sy: number): number => {
      const sim = simRef.current;
      const world = screenToWorld(sx, sy);
      const scale = settingsRef.current.nodeSize;
      const hitPad = 8 / Math.max(0.35, sim.cam.zoom);
      let best = -1;
      let bestDistSq = Infinity;
      for (let i = sim.nodes.length - 1; i >= 0; i--) {
        const n = sim.nodes[i];
        const r = n.radius * scale + hitPad;
        const dx = world.x - n.x;
        const dy = world.y - n.y;
        const dSq = dx * dx + dy * dy;
        if (dSq <= r * r && dSq < bestDistSq) {
          best = i;
          bestDistSq = dSq;
        }
      }
      return best;
    };

    let mode: 'none' | 'pan' | 'drag' = 'none';
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let moved = false;

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      downX = sx;
      downY = sy;
      lastX = sx;
      lastY = sy;
      moved = false;

      const hit = pickNode(sx, sy);
      if (hit >= 0) {
        mode = 'drag';
        simRef.current.dragIdx = hit;
        simRef.current.alpha = Math.max(simRef.current.alpha, 0.55);
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
      } else {
        mode = 'pan';
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (mode === 'drag') {
        if (Math.hypot(sx - downX, sy - downY) > 3) moved = true;
        const sim = simRef.current;
        const idx = sim.dragIdx;
        if (idx >= 0 && idx < sim.nodes.length) {
          const world = screenToWorld(sx, sy);
          const n = sim.nodes[idx];
          n.x = world.x;
          n.y = world.y;
          n.vx = 0;
          n.vy = 0;
          sim.alpha = Math.max(sim.alpha, 0.35);
          sim.posCache.set(n.id, { x: n.x, y: n.y, pinned: n.pinned });
        }
        return;
      }

      if (mode === 'pan') {
        if (Math.hypot(sx - downX, sy - downY) > 3) moved = true;
        const dx = sx - lastX;
        const dy = sy - lastY;
        lastX = sx;
        lastY = sy;
        const cam = simRef.current.cam;
        cam.x -= dx / cam.zoom;
        cam.y -= dy / cam.zoom;
        return;
      }

      // Hover detection
      const hit = pickNode(sx, sy);
      simRef.current.hoveredIdx = hit;
      canvas.style.cursor = hit >= 0 ? 'grab' : 'default';
    };

    const onPointerUp = (e: PointerEvent) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      const sim = simRef.current;
      if (mode === 'drag') {
        const idx = sim.dragIdx;
        if (idx >= 0 && idx < sim.nodes.length) {
          const n = sim.nodes[idx];
          if (e.shiftKey && moved) {
            n.pinned = !n.pinned;
            sim.posCache.set(n.id, { x: n.x, y: n.y, pinned: n.pinned });
          }
          if (!moved) {
            callbacksRef.current.onSelectNode(n.id);
          }
        }
        sim.dragIdx = -1;
      } else if (mode === 'pan' && !moved) {
        callbacksRef.current.onSelectNode(null);
      }
      mode = 'none';
      canvas.style.cursor = sim.hoveredIdx >= 0 ? 'grab' : 'default';
    };

    const onDblClick = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const hit = pickNode(e.clientX - rect.left, e.clientY - rect.top);
      if (hit >= 0) {
        const target = simRef.current.nodes[hit];
        if (target) callbacksRef.current.onOpenEditor(target.node);
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = screenToWorld(sx, sy);
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const cam = simRef.current.cam;
      cam.zoom = Math.max(0.15, Math.min(4.5, cam.zoom * factor));
      const after = screenToWorld(sx, sy);
      cam.x += before.x - after.x;
      cam.y += before.y - after.y;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('dblclick', onDblClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    let animId = 0;
    let lastTime = 0;

    const tick = (now: number) => {
      animId = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (now - lastTime < 15) return; // Cap ~60fps
      lastTime = now;

      const sim = simRef.current;
      const cfg = settingsRef.current;
      const sNodes = sim.nodes;
      const sEdges = sim.edges;
      const nCount = sNodes.length;

      // 1. Live 2D Force-Directed Physics Step
      if (nCount > 0 && (sim.alpha > 0.004 || sim.dragIdx >= 0)) {
        const alpha = sim.dragIdx >= 0 ? Math.max(sim.alpha, 0.25) : sim.alpha;
        const centerK = cfg.centerForce * 0.009 * alpha;
        const repelK = cfg.repelForce * 420 * alpha;
        const linkK = cfg.linkForce * 0.048 * alpha;
        const targetDist = cfg.linkDistance;
        const maxRepelDistSq = 460 * 460;

        // Center gravity
        for (let i = 0; i < nCount; i++) {
          const n = sNodes[i];
          if (i === sim.dragIdx || n.pinned) continue;
          n.vx -= n.x * centerK;
          n.vy -= n.y * centerK;
        }

        // Pairwise repulsion (skip distant pairs for fast O(N^2) under 1,000 nodes)
        for (let i = 0; i < nCount; i++) {
          const a = sNodes[i];
          for (let j = i + 1; j < nCount; j++) {
            const b = sNodes[j];
            let dx = b.x - a.x;
            let dy = b.y - a.y;
            let dSq = dx * dx + dy * dy;
            if (dSq > maxRepelDistSq) continue;
            if (dSq < 1) {
              dx = (Math.random() - 0.5) * 2;
              dy = (Math.random() - 0.5) * 2;
              dSq = 4;
            }
            const force = repelK / dSq;
            const d = Math.sqrt(dSq);
            const fx = (dx / d) * force;
            const fy = (dy / d) * force;
            if (i !== sim.dragIdx && !a.pinned) {
              a.vx -= fx;
              a.vy -= fy;
            }
            if (j !== sim.dragIdx && !b.pinned) {
              b.vx += fx;
              b.vy += fy;
            }
          }
        }

        // Spring link forces
        for (let i = 0; i < sEdges.length; i++) {
          const e = sEdges[i];
          const a = sNodes[e.source];
          const b = sNodes[e.target];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 0.001;
          const delta = (d - targetDist) * linkK;
          const fx = (dx / d) * delta;
          const fy = (dy / d) * delta;
          if (e.source !== sim.dragIdx && !a.pinned) {
            a.vx += fx;
            a.vy += fy;
          }
          if (e.target !== sim.dragIdx && !b.pinned) {
            b.vx -= fx;
            b.vy -= fy;
          }
        }

        // Integrate velocities with smooth damping
        for (let i = 0; i < nCount; i++) {
          const n = sNodes[i];
          if (i === sim.dragIdx || n.pinned) continue;
          n.vx *= 0.82;
          n.vy *= 0.82;
          // Velocity clamp prevents explosive jitter when sliders jump
          const speedSq = n.vx * n.vx + n.vy * n.vy;
          if (speedSq > 400) {
            const s = 20 / Math.sqrt(speedSq);
            n.vx *= s;
            n.vy *= s;
          }
          n.x += n.vx;
          n.y += n.vy;
          sim.posCache.set(n.id, { x: n.x, y: n.y, pinned: n.pinned });
        }

        sim.alpha *= 0.986;
      }

      // 2. Render 2D Obsidian-Style Graph
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#080a0f';
      ctx.fillRect(0, 0, width, height);

      const cam = sim.cam;
      ctx.translate(width * 0.5, height * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // Determine active focus node (hover takes priority, then selected)
      const selectedIdx = selectedIdRef.current
        ? sNodes.findIndex((sn) => sn.id === selectedIdRef.current)
        : -1;
      const focusIdx = sim.hoveredIdx >= 0 ? sim.hoveredIdx : selectedIdx;
      const focusNeighbors = focusIdx >= 0 ? sim.adj.get(focusIdx) || null : null;

      // Map neighbor index -> relation label for the active focus node (hover or selected)
      const neighborRelLabel = new Map<number, string>();
      if (focusIdx >= 0) {
        for (let i = 0; i < sEdges.length; i++) {
          const e = sEdges[i];
          if (e.source === focusIdx && !neighborRelLabel.has(e.target)) {
            neighborRelLabel.set(e.target, e.edge.relationType || 'links_to');
          } else if (e.target === focusIdx && !neighborRelLabel.has(e.source)) {
            neighborRelLabel.set(e.source, e.edge.relationType || 'links_to');
          }
        }
      }

      // Draw Edges
      const baseLineWidth = cfg.linkThickness / Math.max(0.45, cam.zoom * 0.85);
      for (let i = 0; i < sEdges.length; i++) {
        const e = sEdges[i];
        const a = sNodes[e.source];
        const b = sNodes[e.target];
        const isFocusEdge = focusIdx >= 0 && (e.source === focusIdx || e.target === focusIdx);

        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        if (isFocusEdge) {
          ctx.strokeStyle = 'rgba(228, 228, 231, 0.65)';
          ctx.lineWidth = Math.max(baseLineWidth * 1.35, 1.05 / cam.zoom);
        } else if (focusIdx >= 0) {
          ctx.strokeStyle = `rgba(161, 161, 170, ${Math.min(0.07, cfg.linkOpacity * 0.22)})`;
          ctx.lineWidth = baseLineWidth;
        } else {
          ctx.strokeStyle = `rgba(161, 161, 170, ${cfg.linkOpacity})`;
          ctx.lineWidth = baseLineWidth;
        }
        ctx.stroke();

        // Optional Directional Arrows
        if (cfg.arrows && (isFocusEdge || focusIdx < 0)) {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy);
          const targetR = b.radius * cfg.nodeSize + 3;
          if (dist > targetR + 8) {
            const ux = dx / dist;
            const uy = dy / dist;
            const tipX = b.x - ux * targetR;
            const tipY = b.y - uy * targetR;
            const arrowLen = 5.5 / Math.max(0.5, cam.zoom * 0.85);
            const arrowW = 2.6 / Math.max(0.5, cam.zoom * 0.85);
            ctx.beginPath();
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(tipX - ux * arrowLen - uy * arrowW, tipY - uy * arrowLen + ux * arrowW);
            ctx.lineTo(tipX - ux * arrowLen + uy * arrowW, tipY - uy * arrowLen - ux * arrowW);
            ctx.closePath();
            ctx.fillStyle = isFocusEdge
              ? 'rgba(244, 244, 245, 0.82)'
              : `rgba(161, 161, 170, ${Math.min(0.75, cfg.linkOpacity + 0.15)})`;
            ctx.fill();
          }
        }
      }

      // Draw Nodes
      for (let i = 0; i < nCount; i++) {
        const n = sNodes[i];
        const isFocused = i === focusIdx;
        const isNeighbor = Boolean(focusNeighbors?.has(i));
        const dimmed = focusIdx >= 0 && !isFocused && !isNeighbor;
        const r = n.radius * cfg.nodeSize * (isFocused ? 1.28 : 1.0);

        ctx.beginPath();
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
        ctx.globalAlpha = dimmed ? 0.16 : 1.0;
        ctx.fillStyle = n.color;
        ctx.fill();

        if (isFocused || i === selectedIdx) {
          ctx.lineWidth = 1.4 / cam.zoom;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();
        } else if (n.pinned) {
          ctx.lineWidth = 1.0 / cam.zoom;
          ctx.strokeStyle = 'rgba(250, 204, 21, 0.8)';
          ctx.stroke();
        }
      }

      // Draw Compact Node Labels + Relation Details for Hovered / Selected Neighbors
      const labelAlpha =
        cam.zoom >= cfg.textFadeThreshold
          ? Math.min(1, (cam.zoom - cfg.textFadeThreshold) / 0.45 + 0.2)
          : 0;

      const baseFontSize = Math.max(7.5, Math.min(11, 9.2 / Math.pow(cam.zoom, 0.55)));
      const subFontSize = Math.max(6.5, baseFontSize * 0.82);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.lineJoin = 'round';

      for (let i = 0; i < nCount; i++) {
        const n = sNodes[i];
        const isFocused = i === focusIdx;
        const isNeighbor = Boolean(focusNeighbors?.has(i));
        const showLabel = isFocused || isNeighbor || labelAlpha > 0.04;
        if (!showLabel) continue;

        const dimmed = focusIdx >= 0 && !isFocused && !isNeighbor;
        const alpha = isFocused ? 1.0 : isNeighbor ? 0.92 : dimmed ? labelAlpha * 0.14 : labelAlpha * 0.72;
        if (alpha < 0.04) continue;

        const r = n.radius * cfg.nodeSize;
        const maxChars = isFocused ? 30 : 22;
        const text = n.node.title.length > maxChars ? `${n.node.title.slice(0, maxChars - 2)}..` : n.node.title;
        const labelY = n.y + r + 3.5 / cam.zoom;

        ctx.font = `${isFocused ? '600' : '500'} ${isFocused ? baseFontSize * 1.08 : baseFontSize}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.6 / cam.zoom;
        ctx.strokeStyle = 'rgba(8, 10, 15, 0.88)';
        ctx.strokeText(text, n.x, labelY);
        ctx.fillStyle = isFocused ? '#ffffff' : isNeighbor ? '#e4e4e7' : '#a1a1aa';
        ctx.fillText(text, n.x, labelY);

        // Show subtle relation type detail under each connected neighbor node (and type/degree under focused node)
        if (isNeighbor) {
          const rel = neighborRelLabel.get(i);
          if (rel) {
            ctx.font = `400 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            ctx.globalAlpha = 0.78;
            ctx.strokeText(rel, n.x, labelY + (baseFontSize + 2) / Math.max(0.75, cam.zoom * 0.9));
            ctx.fillStyle = '#a1a1aa';
            ctx.fillText(rel, n.x, labelY + (baseFontSize + 2) / Math.max(0.75, cam.zoom * 0.9));
          }
        } else if (isFocused) {
          const meta = `${n.node.type} · ${n.deg} links`;
          ctx.font = `400 ${subFontSize}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.globalAlpha = 0.82;
          ctx.strokeText(meta, n.x, labelY + (baseFontSize * 1.08 + 2) / Math.max(0.75, cam.zoom * 0.9));
          ctx.fillStyle = '#a1a1aa';
          ctx.fillText(meta, n.x, labelY + (baseFontSize * 1.08 + 2) / Math.max(0.75, cam.zoom * 0.9));
        }
      }

      ctx.globalAlpha = 1.0;
      ctx.restore();
    };

    animId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('dblclick', onDblClick);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, []);

  return (
    <div ref={containerRef} className="relative w-full h-full overflow-hidden bg-[#080a0f] select-none">
      <canvas ref={canvasRef} className="w-full h-full block" />

      {/* Top-Left HUD Badge + Zoom Controls */}
      <div
        style={{ left: `${leftHudOffset + 12}px` }}
        className="absolute top-3 z-20 flex items-center gap-1.5 transition-[left] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div className="nv-panel px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-zinc-200 flex items-center gap-2">
          <span>2D Graph</span>
          <span className="text-zinc-500">
            {filteredGraph.nodes.length} nodes · {filteredGraph.edges.length} links
          </span>
        </div>

        <div className="nv-panel rounded-lg flex items-center overflow-hidden">
          <button
            onClick={() => zoomBy(1.22)}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            title="Zoom In"
          >
            <ZoomIn className="size-3.5" />
          </button>
          <button
            onClick={() => zoomBy(1 / 1.22)}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            title="Zoom Out"
          >
            <ZoomOut className="size-3.5" />
          </button>
          <button
            onClick={fitView}
            className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] transition cursor-pointer"
            title="Fit Graph to View"
          >
            <Crosshair className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Top-Right Obsidian-Style Graph Settings Toggle & Collapsible Panel */}
      <div
        style={{ right: `calc(${rightHudOffset} + 12px)` }}
        className="absolute top-3 z-20 flex flex-col items-end gap-2 transition-[right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <button
          onClick={() => setSettingsOpen((v) => !v)}
          className={`nv-panel px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition cursor-pointer ${
            settingsOpen ? 'bg-white/[0.12] text-zinc-100 border-white/20' : 'text-zinc-400 hover:text-zinc-100'
          }`}
          title="Graph Settings"
        >
          <SlidersHorizontal className="size-3.5" />
          <span>Settings</span>
        </button>

        {settingsOpen && (
          <div className="nv-panel w-68 max-h-[calc(100dvh-8.5rem)] overflow-y-auto rounded-xl border border-white/[0.12] shadow-2xl p-3 space-y-3 text-xs">
            <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.07]">
              <span className="font-semibold text-zinc-200">Graph Settings</span>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setSettings(DEFAULT_SETTINGS)}
                  className="p-1 rounded hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
                  title="Reset Defaults"
                >
                  <RotateCcw className="size-3.5" />
                </button>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="p-1 rounded hover:bg-white/[0.08] text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
                  title="Close Settings"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>

            {/* Section 1: Filters */}
            <SettingsSection title="Filters" open={secFilters} onToggle={() => setSecFilters((v) => !v)}>
              <div className="relative">
                <Search className="size-3 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={settings.search}
                  onChange={(e) => setSettings((s) => ({ ...s, search: e.target.value }))}
                  placeholder="Search files, tags, projects..."
                  className="w-full rounded-lg bg-[#0a0b0f] border border-white/[0.1] pl-7 pr-2.5 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              </div>

              <ToggleRow
                label="Orphans"
                checked={settings.showOrphans}
                onChange={(v) => setSettings((s) => ({ ...s, showOrphans: v }))}
              />
              <ToggleRow
                label="Canvas files"
                checked={settings.showCanvas}
                onChange={(v) => setSettings((s) => ({ ...s, showCanvas: v }))}
              />

              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[11px] text-zinc-400">Local Depth</span>
                <div className="flex items-center rounded-md bg-[#0a0b0f] border border-white/[0.08] p-0.5 text-[10.5px]">
                  {([0, 1, 2] as const).map((d) => (
                    <button
                      key={d}
                      onClick={() => setSettings((s) => ({ ...s, localDepth: d }))}
                      className={`px-2 py-0.5 rounded transition cursor-pointer ${
                        settings.localDepth === d
                          ? 'bg-zinc-100 text-zinc-950 font-medium'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {d === 0 ? 'All' : `${d}-Hop`}
                    </button>
                  ))}
                </div>
              </div>
            </SettingsSection>

            {/* Section 2: Display */}
            <SettingsSection title="Display" open={secDisplay} onToggle={() => setSecDisplay((v) => !v)}>
              <ToggleRow
                label="Arrows"
                checked={settings.arrows}
                onChange={(v) => setSettings((s) => ({ ...s, arrows: v }))}
              />

              <div className="flex items-center justify-between">
                <span className="text-[11px] text-zinc-400">Node Color</span>
                <div className="flex items-center rounded-md bg-[#0a0b0f] border border-white/[0.08] p-0.5 text-[10.5px]">
                  <button
                    onClick={() => setSettings((s) => ({ ...s, colorMode: 'stellar' }))}
                    className={`px-2 py-0.5 rounded transition cursor-pointer ${
                      settings.colorMode === 'stellar'
                        ? 'bg-zinc-100 text-zinc-950 font-medium'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Stellar
                  </button>
                  <button
                    onClick={() => setSettings((s) => ({ ...s, colorMode: 'type' }))}
                    className={`px-2 py-0.5 rounded transition cursor-pointer ${
                      settings.colorMode === 'type'
                        ? 'bg-zinc-100 text-zinc-950 font-medium'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    Type
                  </button>
                </div>
              </div>

              <SliderRow
                label="Text fade threshold"
                value={settings.textFadeThreshold}
                display={`${settings.textFadeThreshold.toFixed(2)}x`}
                min={0.2}
                max={2.0}
                step={0.05}
                onChange={(v) => setSettings((s) => ({ ...s, textFadeThreshold: v }))}
              />
              <SliderRow
                label="Node size"
                value={settings.nodeSize}
                display={`${settings.nodeSize.toFixed(1)}x`}
                min={0.5}
                max={2.2}
                step={0.1}
                onChange={(v) => setSettings((s) => ({ ...s, nodeSize: v }))}
              />
              <SliderRow
                label="Link thickness"
                value={settings.linkThickness}
                display={`${settings.linkThickness.toFixed(1)}px`}
                min={0.4}
                max={3.5}
                step={0.1}
                onChange={(v) => setSettings((s) => ({ ...s, linkThickness: v }))}
              />
              <SliderRow
                label="Link intensity"
                value={settings.linkOpacity}
                display={`${Math.round(settings.linkOpacity * 100)}%`}
                min={0.05}
                max={0.9}
                step={0.02}
                onChange={(v) => setSettings((s) => ({ ...s, linkOpacity: v }))}
              />
            </SettingsSection>

            {/* Section 3: Forces */}
            <SettingsSection title="Forces" open={secForces} onToggle={() => setSecForces((v) => !v)}>
              <SliderRow
                label="Center force"
                value={settings.centerForce}
                display={settings.centerForce.toFixed(2)}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setSettings((s) => ({ ...s, centerForce: v }))}
              />
              <SliderRow
                label="Repel force"
                value={settings.repelForce}
                display={settings.repelForce.toFixed(2)}
                min={0.3}
                max={3.5}
                step={0.05}
                onChange={(v) => setSettings((s) => ({ ...s, repelForce: v }))}
              />
              <SliderRow
                label="Link force"
                value={settings.linkForce}
                display={settings.linkForce.toFixed(2)}
                min={0.1}
                max={2.0}
                step={0.05}
                onChange={(v) => setSettings((s) => ({ ...s, linkForce: v }))}
              />
              <SliderRow
                label="Link distance"
                value={settings.linkDistance}
                display={`${Math.round(settings.linkDistance)}`}
                min={50}
                max={260}
                step={4}
                onChange={(v) => setSettings((s) => ({ ...s, linkDistance: v }))}
              />
            </SettingsSection>

            <div className="pt-1 border-t border-white/[0.06] text-[10px] font-mono text-zinc-500">
              Drag node to move · Shift+Drag to pin · Double-click to open
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const SettingsSection: React.FC<{
  title: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ title, open, onToggle, children }) => (
  <div className="space-y-2 pb-2 border-b border-white/[0.06] last:border-b-0 last:pb-0">
    <button
      onClick={onToggle}
      className="w-full flex items-center justify-between text-[11px] font-semibold text-zinc-300 hover:text-zinc-100 cursor-pointer"
    >
      <span>{title}</span>
      {open ? <ChevronDown className="size-3.5 text-zinc-500" /> : <ChevronRight className="size-3.5 text-zinc-500" />}
    </button>
    {open && <div className="space-y-2.5 pt-0.5">{children}</div>}
  </div>
);

const ToggleRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <label className="flex items-center justify-between cursor-pointer">
    <span className="text-[11px] text-zinc-400">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-8 h-4.5 rounded-full transition-colors relative cursor-pointer ${
        checked ? 'bg-zinc-200' : 'bg-white/[0.12]'
      }`}
    >
      <span
        className={`block size-3.5 rounded-full transition-transform absolute top-0.5 ${
          checked ? 'translate-x-4 bg-zinc-950' : 'translate-x-0.5 bg-zinc-400'
        }`}
      />
    </button>
  </label>
);

const SliderRow: React.FC<{
  label: string;
  value: number;
  display: string;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ label, value, display, min, max, step, onChange }) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-zinc-400">{label}</span>
      <span className="font-mono tabular-nums text-zinc-300">{display}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="w-full accent-zinc-200 cursor-pointer h-1.5 bg-white/10 rounded-lg"
    />
  </div>
);

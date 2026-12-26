import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Atom,
  Bookmark,
  Box,
  Brain,
  Compass,
  Dna,
  Flame,
  Focus,
  GitFork,
  Globe,
  Grid3x3,
  Network,
  Orbit,
  Pause,
  Play,
  Radio,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Torus,
  Video,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { computeLayoutPositions } from '../engine/layouts3d';
import {
  NODE_TYPE_COLORS,
  RELATION_COLORS,
  type CameraBookmark,
  type GraphStyle,
  type MemoryEdge,
  type MemoryNode,
} from '../types';

interface Universe3DProps {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  style: GraphStyle;
  onStyleChange: (s: GraphStyle) => void;
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (edge: MemoryEdge | null) => void;
  onBackgroundClick: () => void;
  focusRequest: { nodeId: string; nonce: number } | null;
  highlightedPath: string[];
  pulseNodeIds: string[];
  bookmarks: CameraBookmark[];
  onSaveBookmarks: (bms: CameraBookmark[]) => void;
  leftHudOffset?: number;
  rightHudOffset?: string;
  clearMode?: boolean;
  onExitClearMode?: () => void;
  localDepth?: 0 | 1 | 2;
  onLocalDepthChange?: (d: 0 | 1 | 2) => void;
}

type LabelMode = 'off' | 'core' | 'subnodes';
type NodeColorMode = 'stellar' | 'type';

const STELLAR_STOPS: Array<{ t: number; color: THREE.Color }> = [
  { t: 0.0, color: new THREE.Color('#e86a4c') },  // Protostar (0 links)
  { t: 0.28, color: new THREE.Color('#f59e56') }, // Young Star (few links)
  { t: 0.54, color: new THREE.Color('#fde68a') }, // Normal Main-Sequence Star
  { t: 0.8, color: new THREE.Color('#93c5fd') },  // Mature Blue-White Giant
  { t: 1.0, color: new THREE.Color('#f8fafc') },  // White Dwarf Core (top hubs)
];

function applyStellarColor(out: THREE.Color, deg: number, maxDeg: number) {
  const t = Math.min(1, Math.log1p(Math.max(0, deg)) / Math.log1p(Math.max(8, maxDeg)));
  for (let i = 0; i < STELLAR_STOPS.length - 1; i++) {
    const a = STELLAR_STOPS[i];
    const b = STELLAR_STOPS[i + 1];
    if (t <= b.t) {
      const localT = (t - a.t) / Math.max(0.0001, b.t - a.t);
      out.lerpColors(a.color, b.color, localT);
      return;
    }
  }
  out.copy(STELLAR_STOPS[STELLAR_STOPS.length - 1].color);
}

function getStellarStage(deg: number, maxDeg: number): { label: string; hex: string } {
  const t = Math.min(1, Math.log1p(Math.max(0, deg)) / Math.log1p(Math.max(8, maxDeg)));
  if (t >= 0.88) return { label: 'White Dwarf', hex: '#f8fafc' };
  if (t >= 0.66) return { label: 'Blue Giant', hex: '#93c5fd' };
  if (t >= 0.4) return { label: 'Main Sequence', hex: '#fde68a' };
  if (t >= 0.16) return { label: 'Young Star', hex: '#f59e56' };
  return { label: 'Protostar', hex: '#e86a4c' };
}
type StyleCategory = 'cosmic' | 'geometric';

interface StyleOption {
  id: GraphStyle;
  label: string;
  hudTag: string;
  category: StyleCategory;
  camPos: [number, number, number];
  icon: React.ReactNode;
}

const STYLE_OPTIONS: StyleOption[] = [
  // Cosmic / Space Phenomena
  { id: 'galaxy', label: 'Galaxy', hudTag: 'Spiral Galaxy', category: 'cosmic', camPos: [0, 78, 118], icon: <Sparkles className="size-3.5" /> },
  { id: 'orrery', label: 'Orrery', hudTag: 'Planetary System', category: 'cosmic', camPos: [0, 76, 138], icon: <Atom className="size-3.5" /> },
  { id: 'pulsar', label: 'Pulsar', hudTag: 'Bipolar Pulsar', category: 'cosmic', camPos: [62, 24, 132], icon: <Radio className="size-3.5" /> },
  { id: 'cosmicweb', label: 'Cosmic Web', hudTag: 'Cosmic Filaments', category: 'cosmic', camPos: [28, 42, 152], icon: <Network className="size-3.5" /> },
  { id: 'supernova', label: 'Supernova', hudTag: 'Shockwave Shells', category: 'cosmic', camPos: [0, 32, 148], icon: <Flame className="size-3.5" /> },
  { id: 'binary', label: 'Binary', hudTag: 'Binary Star', category: 'cosmic', camPos: [0, 34, 152], icon: <Orbit className="size-3.5" /> },
  { id: 'space', label: 'Space', hudTag: 'Constellations', category: 'cosmic', camPos: [20, 44, 158], icon: <Sparkles className="size-3.5" /> },
  // Geometric & Organic Structures
  { id: 'normal', label: 'Normal', hudTag: 'Force 3D', category: 'geometric', camPos: [0, 38, 138], icon: <Compass className="size-3.5" /> },
  { id: 'sphere', label: 'Sphere', hudTag: 'Fibonacci Globe', category: 'geometric', camPos: [0, 26, 152], icon: <Globe className="size-3.5" /> },
  { id: 'brain', label: 'Brain', hudTag: 'Neural Cortex', category: 'geometric', camPos: [84, 34, 114], icon: <Brain className="size-3.5" /> },
  { id: 'helix', label: 'Helix', hudTag: 'DNA Timeline', category: 'geometric', camPos: [0, 12, 136], icon: <Dna className="size-3.5" /> },
  { id: 'tree', label: 'Tree', hudTag: 'Hierarchy Pyramid', category: 'geometric', camPos: [0, 34, 146], icon: <GitFork className="size-3.5" /> },
  { id: 'torus', label: 'Torus', hudTag: 'Magnetic Torus', category: 'geometric', camPos: [0, 56, 136], icon: <Torus className="size-3.5" /> },
  { id: 'lattice', label: 'Lattice', hudTag: 'Quantum Lattice', category: 'geometric', camPos: [76, 62, 118], icon: <Grid3x3 className="size-3.5" /> },
];

const COSMIC_STYLES = STYLE_OPTIONS.filter((s) => s.category === 'cosmic');
const GEOMETRIC_STYLES = STYLE_OPTIONS.filter((s) => s.category === 'geometric');

// Optimized Digital Indicator Star Node Shader:
// - Culls points behind or too close to camera (prevents close-zoom fill-rate freeze)
// - Caps gl_PointSize to 44px max (4x lower GPU overdraw on WebKitGTK)
// - Computes atan/sin only on the thin reticle ring band
const STAR_VERTEX_SHADER = `
  attribute float aSize;
  attribute float aState;
  varying vec3 vColor;
  varying float vState;
  uniform float uPixelRatio;
  uniform float uTime;

  void main() {
    vColor = color;
    vState = aState;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = -mvPosition.z;
    if (depth < 2.0) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float pulse = aState > 1.5 ? (1.0 + 0.12 * sin(uTime * 4.5)) : 1.0;
    float distScale = 230.0 / max(18.0, depth);
    gl_PointSize = clamp(aSize * pulse * distScale * uPixelRatio, 4.0, 44.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vState;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv) * 4.0;
    if (rSq > 1.0) discard;
    float r = sqrt(rSq);

    float core = exp(-rSq * 26.0);
    float halo = exp(-r * 4.0) * 0.54;

    float ax = abs(uv.x) * 2.0;
    float ay = abs(uv.y) * 2.0;
    float spikes = (exp(-ay * 20.0) * exp(-ax * 3.4) + exp(-ax * 20.0) * exp(-ay * 3.4)) * (vState > 0.5 ? 0.72 : 0.48);

    float ring = 0.0;
    if (vState > 0.5) {
      float ringRadius = vState > 1.5 ? 0.78 : 0.68;
      float ringWidth = vState > 1.5 ? 0.055 : 0.038;
      float dr = abs(r - ringRadius);
      if (dr < ringWidth) {
        float angle = atan(uv.y, uv.x);
        float dash = step(0.15, abs(sin(angle * 2.0)));
        ring = (1.0 - dr / ringWidth) * (vState > 1.5 ? 0.92 : 0.55) * mix(0.45, 1.0, dash);
      }
    }

    float intensity = core * 1.4 + halo + spikes + ring;
    if (intensity < 0.03) discard;
    vec3 finalColor = mix(vColor, vec3(1.0), clamp(core * 0.9, 0.0, 1.0));
    gl_FragColor = vec4(finalColor * (1.0 + core * 0.4), clamp(intensity, 0.0, 1.0));
  }
`;

// Round Neon Orb Shader for relation pulses along edges (with near-plane culling & size cap)
const PULSE_VERTEX_SHADER = `
  uniform float uPixelRatio;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = -mvPosition.z;
    if (depth < 2.0) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    float distScale = 200.0 / max(18.0, depth);
    gl_PointSize = clamp(3.0 * distScale * uPixelRatio, 3.5, 16.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const PULSE_FRAGMENT_SHADER = `
  uniform vec3 uColor;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv) * 4.0;
    if (rSq > 1.0) discard;
    float core = exp(-rSq * 14.0);
    float halo = exp(-sqrt(rSq) * 3.5) * 0.68;
    float alpha = clamp(core * 1.35 + halo, 0.0, 1.0);
    if (alpha < 0.03) discard;
    vec3 col = mix(uColor, vec3(1.0), clamp(core * 0.85, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.2, alpha);
  }
`;

// GPU Screen-Space Relation Line Ribbon Shader (supports true arbitrary pixel thickness & intensity)
const EDGE_RIBBON_VERTEX_SHADER = `
  attribute vec3 aEnd;
  attribute vec2 aCorner;
  attribute vec3 color;
  attribute float aHighlight;
  uniform vec2 uResolution;
  uniform float uLineWidth;
  uniform float uPixelRatio;
  varying vec3 vColor;
  varying float vSide;
  varying float vHighlight;

  void main() {
    vColor = color;
    vSide = aCorner.y;
    vHighlight = aHighlight;

    vec4 clipStart = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    vec4 clipEnd = projectionMatrix * modelViewMatrix * vec4(aEnd, 1.0);

    if (clipStart.w <= 0.05 && clipEnd.w <= 0.05) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    if (clipStart.w <= 0.05) {
      float t = (0.05 - clipStart.w) / (clipEnd.w - clipStart.w);
      clipStart = mix(clipStart, clipEnd, t);
    } else if (clipEnd.w <= 0.05) {
      float t = (0.05 - clipEnd.w) / (clipStart.w - clipEnd.w);
      clipEnd = mix(clipEnd, clipStart, t);
    }

    vec2 ndcStart = clipStart.xy / clipStart.w;
    vec2 ndcEnd = clipEnd.xy / clipEnd.w;

    vec2 screenStart = ndcStart * uResolution * 0.5;
    vec2 screenEnd = ndcEnd * uResolution * 0.5;
    vec2 dir = screenEnd - screenStart;
    float len = length(dir);
    vec2 normal = len > 0.0001 ? vec2(-dir.y, dir.x) / len : vec2(0.0, 1.0);

    vec4 clipPos = mix(clipStart, clipEnd, aCorner.x);
    float effectiveWidth = aHighlight > 0.5 ? 1.1 : uLineWidth;
    float halfPx = (effectiveWidth * 0.5 + 0.65) * uPixelRatio;
    vec2 offsetNdc = (normal * aCorner.y * halfPx) / (uResolution * 0.5);
    clipPos.xy += offsetNdc * clipPos.w;

    gl_Position = clipPos;
  }
`;

const EDGE_RIBBON_FRAGMENT_SHADER = `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vSide;
  varying float vHighlight;

  void main() {
    float d = abs(vSide);
    float effectiveOpacity = vHighlight > 0.5 ? 0.28 : uOpacity;
    float alpha = (1.0 - smoothstep(0.38, 1.0, d)) * effectiveOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

// Soft glowing micro-orb shader for background & foreground space stars
const BG_STAR_VERTEX_SHADER = `
  attribute float aSize;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vTwinkle;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uMaxSize;

  void main() {
    vColor = color;
    vTwinkle = 0.72 + 0.28 * sin(uTime * 1.35 + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = -mvPosition.z;
    if (depth < 4.0) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    gl_PointSize = clamp(aSize * (280.0 / max(40.0, depth)) * uPixelRatio, 1.8, uMaxSize);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const BG_STAR_FRAGMENT_SHADER = `
  varying vec3 vColor;
  varying float vTwinkle;
  uniform float uOpacity;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv) * 4.0;
    if (rSq > 1.0) discard;
    float core = exp(-rSq * 16.0);
    float halo = exp(-rSq * 3.2) * 0.55;
    float alpha = clamp((core + halo) * vTwinkle * uOpacity, 0.0, 1.0);
    if (alpha < 0.015) discard;
    vec3 col = mix(vColor, vec3(1.0), clamp(core * 0.82, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

// Soft out-of-focus atmospheric nebula cloud shader (deep contrasting hues behind graph)
const NEBULA_VERTEX_SHADER = `
  attribute float aSize;
  varying vec3 vColor;
  uniform float uPixelRatio;

  void main() {
    vColor = color;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float depth = -mvPosition.z;
    if (depth < 20.0) {
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    gl_PointSize = clamp(aSize * (360.0 / max(120.0, depth)) * uPixelRatio, 64.0, 220.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const NEBULA_FRAGMENT_SHADER = `
  varying vec3 vColor;
  uniform float uOpacity;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float rSq = dot(uv, uv) * 4.0;
    if (rSq > 1.0) discard;
    float cloud = exp(-rSq * 3.4) * (1.0 - rSq);
    float alpha = cloud * uOpacity;
    if (alpha < 0.004) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`;

export const Universe3D: React.FC<Universe3DProps> = React.memo(({
  nodes,
  edges,
  style,
  onStyleChange,
  selectedNodeId,
  selectedEdgeId,
  onSelectNode,
  onSelectEdge,
  onBackgroundClick,
  focusRequest,
  highlightedPath,
  pulseNodeIds,
  bookmarks,
  onSaveBookmarks,
  leftHudOffset = 0,
  rightHudOffset = '0px',
  clearMode = false,
  onExitClearMode,
  localDepth: localDepthProp,
  onLocalDepthChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const [autoRotate, setAutoRotate] = useState(true);
  const [labelMode, setLabelMode] = useState<LabelMode>('off');
  const [localDepthInternal, setLocalDepthInternal] = useState<0 | 1 | 2>(0);
  const localDepth = localDepthProp ?? localDepthInternal;
  const setLocalDepth = (d: 0 | 1 | 2) => {
    setLocalDepthInternal(d);
    onLocalDepthChange?.(d);
  };
  const [nodeScale, setNodeScale] = useState(1.0);
  const [edgeIntensity, setEdgeIntensity] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('nv_edge_intensity'));
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved;
    } catch {
      // ignore storage errors
    }
    return 0.35;
  });
  const [edgeThickness, setEdgeThickness] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('nv_edge_thickness'));
      if (Number.isFinite(saved) && saved >= 0.5 && saved <= 4.5) return saved;
    } catch {
      // ignore storage errors
    }
    return 1.2;
  });
  const [lineSettingsOpen, setLineSettingsOpen] = useState(false);
  const [nodeColorMode, setNodeColorMode] = useState<NodeColorMode>(() => {
    try {
      const saved = localStorage.getItem('nv_node_color_mode');
      if (saved === 'stellar' || saved === 'type') return saved;
    } catch {
      // ignore storage errors
    }
    return 'stellar';
  });
  const [tourActive, setTourActive] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<MemoryNode | null>(null);
  const [hoverFlipLeft, setHoverFlipLeft] = useState(false);
  const [showBookmarksMenu, setShowBookmarksMenu] = useState(false);
  const [openCategory, setOpenCategory] = useState<StyleCategory | null>('cosmic');

  const [timeProgress, setTimeProgress] = useState(100);
  const [timePlaying, setTimePlaying] = useState(false);

  const sortedTimestamps = useMemo(() => {
    const ts = nodes.map((n) => new Date(n.createdAt).getTime()).filter((t) => !Number.isNaN(t));
    if (ts.length === 0) return { min: Date.now(), max: Date.now() };
    return { min: Math.min(...ts), max: Math.max(...ts) };
  }, [nodes]);

  const cutoffTime = useMemo(() => {
    if (timeProgress >= 100) return Infinity;
    const span = Math.max(1, sortedTimestamps.max - sortedTimestamps.min);
    return sortedTimestamps.min + (span * timeProgress) / 100;
  }, [timeProgress, sortedTimestamps]);

  const localNeighborhoodSet = useMemo(() => {
    if (localDepth === 0 || !selectedNodeId) return null;
    const visited = new Set<string>([selectedNodeId]);
    let frontier = [selectedNodeId];
    for (let hop = 0; hop < localDepth && frontier.length > 0; hop++) {
      const next: string[] = [];
      const frontierSet = new Set(frontier);
      for (const e of edges) {
        if (frontierSet.has(e.source) && !visited.has(e.target)) {
          visited.add(e.target);
          next.push(e.target);
        } else if (frontierSet.has(e.target) && !visited.has(e.source)) {
          visited.add(e.source);
          next.push(e.source);
        }
      }
      frontier = next;
    }
    return visited;
  }, [localDepth, selectedNodeId, edges]);

  const visibleNodes = useMemo(() => {
    let base = nodes;
    if (timeProgress < 100) {
      base = base.filter((n) => new Date(n.createdAt).getTime() <= cutoffTime);
    }
    if (localNeighborhoodSet) {
      base = base.filter((n) => localNeighborhoodSet.has(n.id));
    }
    return base;
  }, [nodes, timeProgress, cutoffTime, localNeighborhoodSet]);

  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const visibleEdges = useMemo(
    () => edges.filter((e) => visibleNodeSet.has(e.source) && visibleNodeSet.has(e.target)),
    [edges, visibleNodeSet]
  );

  // Precompute flat integer edge indices & node adjacency list for cascading multi-hop branch pulses
  const indexedGraph = useMemo(() => {
    const idToIdx = new Map<string, number>();
    const adj: number[][] = Array.from({ length: visibleNodes.length }, () => []);
    for (let i = 0; i < visibleNodes.length; i++) {
      idToIdx.set(visibleNodes[i].id, i);
    }
    const edgeSrc = new Int32Array(visibleEdges.length);
    const edgeDst = new Int32Array(visibleEdges.length);
    for (let i = 0; i < visibleEdges.length; i++) {
      const s = idToIdx.get(visibleEdges[i].source) ?? -1;
      const d = idToIdx.get(visibleEdges[i].target) ?? -1;
      edgeSrc[i] = s;
      edgeDst[i] = d;
      if (s >= 0 && d >= 0 && s !== d) {
        adj[s].push(d);
        adj[d].push(s);
      }
    }
    return { idToIdx, edgeSrc, edgeDst, adj };
  }, [visibleNodes, visibleEdges]);

  const activeNeighborSet = useMemo(() => {
    const s = new Set<string>();
    if (!selectedNodeId) return s;
    s.add(selectedNodeId);
    for (const e of visibleEdges) {
      if (e.source === selectedNodeId) s.add(e.target);
      if (e.target === selectedNodeId) s.add(e.source);
    }
    return s;
  }, [selectedNodeId, visibleEdges]);

  const pathSet = useMemo(() => new Set(highlightedPath), [highlightedPath]);

  // Map each direct relation neighbor of the selected node -> its relation type label
  const selectedNeighborRelMap = useMemo(() => {
    const map = new Map<string, string>();
    if (!selectedNodeId) return map;
    for (const e of visibleEdges) {
      if (e.source === selectedNodeId && e.target !== selectedNodeId && !map.has(e.target)) {
        map.set(e.target, e.relationType || 'links_to');
      } else if (e.target === selectedNodeId && e.source !== selectedNodeId && !map.has(e.source)) {
        map.set(e.source, e.relationType || 'links_to');
      }
    }
    return map;
  }, [selectedNodeId, visibleEdges]);

  // Precompute static list of labeled nodes ONLY when labelMode/selection/nodes change (zero React re-renders in RAF!)
  const labeledNodes = useMemo(() => {
    if (visibleNodes.length === 0) return [];
    const selectedOrPath = new Set<string>(highlightedPath);
    if (selectedNodeId) selectedOrPath.add(selectedNodeId);

    // Include up to 24 direct relation neighbors of the selected/clicked node so their relation details are visible in 3D
    const neighborIds = new Set<string>();
    if (selectedNodeId && selectedNeighborRelMap.size > 0) {
      const neighbors = visibleNodes
        .filter((n) => selectedNeighborRelMap.has(n.id))
        .sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree))
        .slice(0, 24);
      for (const nb of neighbors) neighborIds.add(nb.id);
    }

    if (labelMode === 'off') {
      if (selectedOrPath.size === 0 && neighborIds.size === 0) return [];
      return visibleNodes.filter((n) => selectedOrPath.has(n.id) || neighborIds.has(n.id));
    }

    const byDeg = [...visibleNodes].sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));
    const coreIds = new Set(byDeg.slice(0, 8).map((n) => n.id));

    if (labelMode === 'core') {
      return visibleNodes.filter((n) => selectedOrPath.has(n.id) || neighborIds.has(n.id) || coreIds.has(n.id));
    }

    // 'subnodes': core + parent subnodes that themselves own smaller child nodes (excluding leaf nodes)
    const childCount = new Map<string, number>();
    for (const n of visibleNodes) {
      if (n.type === 'log' && n.project) {
        childCount.set(`Projects/${n.project}`, (childCount.get(`Projects/${n.project}`) || 0) + 1);
      }
    }
    const out: MemoryNode[] = [];
    for (const n of visibleNodes) {
      if (selectedOrPath.has(n.id) || neighborIds.has(n.id) || coreIds.has(n.id)) {
        out.push(n);
        continue;
      }
      if (out.length >= 34) continue;
      const deg = n.inDegree + n.outDegree;
      const hasChildren =
        (childCount.get(n.id) || 0) > 0 ||
        (n.type === 'project' && deg >= 2) ||
        ((n.type === 'prd' || n.type === 'concept') && n.inDegree >= 1 && n.outDegree >= 2);
      if (hasChildren) out.push(n);
    }
    return out;
  }, [visibleNodes, labelMode, selectedNodeId, highlightedPath, selectedNeighborRelMap]);

  useEffect(() => {
    if (!timePlaying) return;
    const id = window.setInterval(() => {
      setTimeProgress((prev) => {
        if (prev >= 100) {
          setTimePlaying(false);
          return 100;
        }
        return Math.min(100, prev + 1.5);
      });
    }, 80);
    return () => window.clearInterval(id);
  }, [timePlaying]);

  const stateRef = useRef({
    nodes: visibleNodes,
    edges: visibleEdges,
    idToIdx: indexedGraph.idToIdx,
    edgeSrc: indexedGraph.edgeSrc,
    edgeDst: indexedGraph.edgeDst,
    adj: indexedGraph.adj,
    activeSet: activeNeighborSet,
    pathSet,
    labeledNodes,
    style,
    selectedNodeId,
    selectedEdgeId,
    autoRotate,
    nodeScale,
    nodeColorMode,
    edgeIntensity,
    edgeThickness,
    tourActive,
    pulseNodeIds,
    pulseUntil: 0,
    colorsDirty: true,
    morphing: true,
    burstNodeIdx: -1,
  });

  stateRef.current.nodes = visibleNodes;
  stateRef.current.edges = visibleEdges;
  stateRef.current.idToIdx = indexedGraph.idToIdx;
  stateRef.current.edgeSrc = indexedGraph.edgeSrc;
  stateRef.current.edgeDst = indexedGraph.edgeDst;
  stateRef.current.adj = indexedGraph.adj;
  stateRef.current.activeSet = activeNeighborSet;
  stateRef.current.pathSet = pathSet;
  stateRef.current.labeledNodes = labeledNodes;
  stateRef.current.style = style;
  stateRef.current.selectedNodeId = selectedNodeId;
  stateRef.current.selectedEdgeId = selectedEdgeId;
  stateRef.current.autoRotate = autoRotate;
  stateRef.current.nodeScale = nodeScale;
  stateRef.current.nodeColorMode = nodeColorMode;
  stateRef.current.edgeIntensity = edgeIntensity;
  stateRef.current.edgeThickness = edgeThickness;
  stateRef.current.tourActive = tourActive;

  useEffect(() => {
    try {
      localStorage.setItem('nv_edge_intensity', String(edgeIntensity));
      localStorage.setItem('nv_edge_thickness', String(edgeThickness));
      localStorage.setItem('nv_node_color_mode', nodeColorMode);
    } catch {
      // ignore storage errors
    }
    stateRef.current.colorsDirty = true;
  }, [edgeIntensity, edgeThickness, nodeColorMode]);

  useEffect(() => {
    stateRef.current.colorsDirty = true;
    if (selectedNodeId) {
      const idx = indexedGraph.idToIdx.get(selectedNodeId);
      if (idx !== undefined) {
        stateRef.current.burstNodeIdx = idx;
      }
    }
  }, [selectedNodeId, selectedEdgeId, highlightedPath, nodeScale, visibleNodes, visibleEdges, indexedGraph]);

  useEffect(() => {
    if (pulseNodeIds.length > 0) {
      stateRef.current.pulseNodeIds = pulseNodeIds;
      stateRef.current.pulseUntil = performance.now() + 4500;
      stateRef.current.colorsDirty = true;
    }
  }, [pulseNodeIds]);

  const threeRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    currentPos: Map<string, THREE.Vector3>;
    targetPos: Map<string, THREE.Vector3>;
    flyTarget: { cam: THREE.Vector3; look: THREE.Vector3 } | null;
    preFocusCam: { cam: THREE.Vector3; look: THREE.Vector3 } | null;
    ambientProps: Record<string, THREE.Object3D>;
    ensureMeshCapacity: (nodeCount: number, edgeCount: number) => void;
    zoomBy: (factor: number) => void;
    prevStyle: GraphStyle;
    prevSelectedNodeId: string | null;
  } | null>(null);

  useEffect(() => {
    const inst = threeRef.current;
    if (!inst) return;
    const nextTargets = computeLayoutPositions(style, visibleNodes, visibleEdges);
    inst.targetPos = nextTargets;
    for (const [id, vec] of nextTargets) {
      const existing = inst.currentPos.get(id);
      if (!existing || !Number.isFinite(existing.x) || !Number.isFinite(existing.y) || !Number.isFinite(existing.z)) {
        inst.currentPos.set(id, vec.clone().multiplyScalar(0.25));
      }
    }
    stateRef.current.morphing = true;
    stateRef.current.colorsDirty = true;

    Object.entries(inst.ambientProps).forEach(([key, obj]) => {
      obj.visible = key === style;
    });

    if (inst.prevStyle !== style) {
      inst.prevStyle = style;
      inst.preFocusCam = null;
      const preset = STYLE_OPTIONS.find((s) => s.id === style);
      if (preset) {
        inst.flyTarget = {
          cam: new THREE.Vector3(...preset.camPos),
          look: new THREE.Vector3(0, 0, 0),
        };
      }
    }
    inst.ensureMeshCapacity(visibleNodes.length, visibleEdges.length);
  }, [style, visibleNodes, visibleEdges]);

  // Smoothly zoom-in to selected node and smoothly zoom-out back to overview when cleared
  useEffect(() => {
    const inst = threeRef.current;
    if (!inst) return;
    const prevId = inst.prevSelectedNodeId;
    inst.prevSelectedNodeId = selectedNodeId;
    if (prevId === selectedNodeId) return;

    if (selectedNodeId) {
      if (!prevId && !inst.preFocusCam) {
        inst.preFocusCam = {
          cam: inst.camera.position.clone(),
          look: inst.controls.target.clone(),
        };
      }
      const pos = inst.currentPos.get(selectedNodeId) || inst.targetPos.get(selectedNodeId);
      if (!pos || !Number.isFinite(pos.x)) return;

      // Approach along current camera viewing vector for calm, non-disorienting zoom-in
      const approach = inst.camera.position.clone().sub(pos);
      if (approach.lengthSq() < 1) {
        approach.set(16, 10, 24);
      } else {
        approach.normalize().multiplyScalar(28);
        approach.y += 5;
      }
      inst.flyTarget = {
        cam: pos.clone().add(approach),
        look: pos.clone(),
      };
    } else if (prevId) {
      const preset = STYLE_OPTIONS.find((s) => s.id === style) || STYLE_OPTIONS[0];
      const restore = inst.preFocusCam || {
        cam: new THREE.Vector3(...preset.camPos),
        look: new THREE.Vector3(0, 0, 0),
      };
      inst.preFocusCam = null;
      inst.flyTarget = {
        cam: restore.cam.clone(),
        look: restore.look.clone(),
      };
    }
  }, [selectedNodeId, style]);

  useEffect(() => {
    if (!focusRequest || !threeRef.current) return;
    const inst = threeRef.current;
    const pos = inst.currentPos.get(focusRequest.nodeId) || inst.targetPos.get(focusRequest.nodeId);
    if (!pos || !Number.isFinite(pos.x)) return;
    const approach = inst.camera.position.clone().sub(pos);
    if (approach.lengthSq() < 1) {
      approach.set(16, 10, 24);
    } else {
      approach.normalize().multiplyScalar(28);
      approach.y += 5;
    }
    inst.flyTarget = {
      cam: pos.clone().add(approach),
      look: pos.clone(),
    };
  }, [focusRequest]);

  // Main Three.js Scene
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x06080e, 0.0018);

    const camera = new THREE.PerspectiveCamera(
      52,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.5,
      1600
    );
    const initPreset = STYLE_OPTIONS.find((s) => s.id === stateRef.current.style) || STYLE_OPTIONS[1];
    camera.position.set(...initPreset.camPos);

    const renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: true, // Prevents WebKitGTK Wayland SHM flicker when skipping frames
      powerPreference: 'default',
    });
    // Keep DPR=1 for fast WebKitGTK Wayland SHM compositing without frame queue stalls
    const dpr = 1;
    renderer.setPixelRatio(dpr);
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setClearColor(0x06080e, 1);
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.rotateSpeed = 0.72;
    controls.enableZoom = true;
    controls.zoomSpeed = 1.1;
    controls.minDistance = 12;
    controls.maxDistance = 420;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    const zoomBy = (factor: number) => {
      if (threeRef.current) threeRef.current.flyTarget = null;
      const offset = camera.position.clone().sub(controls.target);
      const curDist = offset.length();
      const nextDist = THREE.MathUtils.clamp(curDist * factor, controls.minDistance, controls.maxDistance);
      offset.setLength(nextDist);
      camera.position.copy(controls.target).add(offset);
    };

    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      const delta = ev.deltaY;
      if (delta === 0) return;
      const sensitivity = ev.ctrlKey ? 0.0085 : 0.0018;
      const step = Math.min(0.24, Math.max(0.035, Math.abs(delta) * sensitivity));
      zoomBy(delta > 0 ? 1 + step : 1 / (1 + step));
    };
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false, capture: true });

    // 1. Deep Background Glowing Micro-Orb Starfield
    const makeStarLayer = (
      count: number,
      rMin: number,
      rMax: number,
      sizeMin: number,
      sizeMax: number,
      opacity: number,
      maxPx: number,
      paletteHex: string[]
    ) => {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const col = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      const palette = paletteHex.map((h) => new THREE.Color(h));
      for (let i = 0; i < count; i++) {
        const r = rMin + Math.random() * (rMax - rMin);
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
        pos[i * 3 + 1] = r * Math.cos(ph);
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
        const c = palette[i % palette.length];
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
        sizes[i] = sizeMin + Math.pow(Math.random(), 2.2) * (sizeMax - sizeMin);
        phases[i] = Math.random() * Math.PI * 2;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uPixelRatio: { value: dpr },
          uTime: { value: 0 },
          uOpacity: { value: opacity },
          uMaxSize: { value: maxPx },
        },
        vertexShader: BG_STAR_VERTEX_SHADER,
        fragmentShader: BG_STAR_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexColors: true,
      });
      return { points: new THREE.Points(geo, mat), geo, mat };
    };

    const bgStars = makeStarLayer(
      1050,
      230,
      620,
      2.4,
      6.8,
      0.56,
      7.0,
      ['#e2e8f0', '#bfdbfe', '#ddd6fe', '#94a3b8', '#fde68a']
    );
    scene.add(bgStars.points);

    // 2. Foreground Parallax Micro-Orb Stardust (subtle glowing motes around the graph)
    const fgStars = makeStarLayer(
      140,
      88,
      195,
      1.6,
      4.0,
      0.26,
      5.2,
      ['#e0f2fe', '#c7d2fe', '#e2e8f0']
    );
    scene.add(fgStars.points);

    // 3. Soft Blurred Deep-Space Nebula Clouds (deep contrasting tones behind all nodes/relations)
    const nebulaCount = 16;
    const nebGeo = new THREE.BufferGeometry();
    const nebPos = new Float32Array(nebulaCount * 3);
    const nebCol = new Float32Array(nebulaCount * 3);
    const nebSizes = new Float32Array(nebulaCount);
    const nebulaPalette = [
      new THREE.Color('#312e81'), // deep indigo
      new THREE.Color('#4c1d95'), // muted cosmic violet
      new THREE.Color('#134e4a'), // midnight teal
      new THREE.Color('#1e3a8a'), // deep sapphire
      new THREE.Color('#581c87'), // dark plum
    ];
    for (let i = 0; i < nebulaCount; i++) {
      const r = 300 + (i % 4) * 38;
      const th = (i / nebulaCount) * Math.PI * 2 + 0.35;
      const ph = 0.45 + ((i * 0.618) % 1) * (Math.PI - 0.9);
      nebPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      nebPos[i * 3 + 1] = r * Math.cos(ph) * 0.72;
      nebPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const c = nebulaPalette[i % nebulaPalette.length];
      nebCol[i * 3] = c.r;
      nebCol[i * 3 + 1] = c.g;
      nebCol[i * 3 + 2] = c.b;
      nebSizes[i] = 115 + (i % 3) * 42;
    }
    nebGeo.setAttribute('position', new THREE.BufferAttribute(nebPos, 3));
    nebGeo.setAttribute('color', new THREE.BufferAttribute(nebCol, 3));
    nebGeo.setAttribute('aSize', new THREE.BufferAttribute(nebSizes, 1));
    const nebMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: dpr },
        uOpacity: { value: 0.14 },
      },
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    const nebulaClouds = new THREE.Points(nebGeo, nebMat);
    scene.add(nebulaClouds);

    // 4. Distant Subtle Comets (3 slow drifting comets with tapered luminous tails)
    const COMET_SEGMENTS = 18;
    const cometGroup = new THREE.Group();
    interface CometObj {
      line: THREE.Line;
      head: THREE.Points;
      origin: THREE.Vector3;
      dir: THREE.Vector3;
      phase: number;
      speed: number;
      span: number;
      tailLen: number;
    }
    const comets: CometObj[] = [];
    const cometHeadMat = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: dpr },
        uTime: { value: 0 },
        uOpacity: { value: 0.85 },
        uMaxSize: { value: 8.5 },
      },
      vertexShader: BG_STAR_VERTEX_SHADER,
      fragmentShader: BG_STAR_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });
    const cometConfigs = [
      { origin: new THREE.Vector3(-280, 145, -240), dir: new THREE.Vector3(0.86, -0.34, 0.38).normalize(), speed: 0.028, phase: 0.15, span: 560, tailLen: 46, tint: '#bae6fd' },
      { origin: new THREE.Vector3(260, 120, -290), dir: new THREE.Vector3(-0.78, -0.45, 0.43).normalize(), speed: 0.022, phase: 0.58, span: 580, tailLen: 52, tint: '#ddd6fe' },
      { origin: new THREE.Vector3(-160, -170, -310), dir: new THREE.Vector3(0.74, 0.56, 0.37).normalize(), speed: 0.019, phase: 0.82, span: 600, tailLen: 42, tint: '#fef3c7' },
    ];
    for (const cfg of cometConfigs) {
      const tailGeo = new THREE.BufferGeometry();
      const tailPos = new Float32Array(COMET_SEGMENTS * 3);
      const tailCol = new Float32Array(COMET_SEGMENTS * 3);
      const baseCol = new THREE.Color(cfg.tint);
      for (let s = 0; s < COMET_SEGMENTS; s++) {
        const fade = Math.pow(1 - s / (COMET_SEGMENTS - 1), 1.9) * 0.52;
        tailCol[s * 3] = baseCol.r * fade;
        tailCol[s * 3 + 1] = baseCol.g * fade;
        tailCol[s * 3 + 2] = baseCol.b * fade;
      }
      tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
      tailGeo.setAttribute('color', new THREE.BufferAttribute(tailCol, 3));
      const tailMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(tailGeo, tailMat);

      const headGeo = new THREE.BufferGeometry();
      headGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3));
      headGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array([baseCol.r, baseCol.g, baseCol.b]), 3));
      headGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array([7.5]), 1));
      headGeo.setAttribute('aPhase', new THREE.BufferAttribute(new Float32Array([cfg.phase * 6]), 1));
      const head = new THREE.Points(headGeo, cometHeadMat);

      cometGroup.add(line, head);
      comets.push({ line, head, ...cfg });
    }
    scene.add(cometGroup);

    // Style-specific ambient geometry
    const ambientProps: Record<string, THREE.Object3D> = {};

    const sphereGrid = new THREE.Mesh(
      new THREE.SphereGeometry(48, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.05 })
    );
    sphereGrid.visible = false;
    scene.add(sphereGrid);
    ambientProps.sphere = sphereGrid;

    const brainGroup = new THREE.Group();
    // Sculpted dual-hemisphere neural cortex silhouette (subtle cortical gyri wireframe)
    const buildHemisphereShell = (hemi: number) => {
      const geo = new THREE.SphereGeometry(1, 26, 20);
      const pos = geo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const vz = pos.getZ(i);
        // Flatten medial wall near longitudinal fissure, expand lateral cortex
        const medial = vx * hemi < 0 ? 0.22 : 1.0;
        let x = vx * 24 * medial + hemi * 20;
        let y = vy * 30;
        let z = vz * 50;
        if (z > 8) {
          const ft = Math.min(1, (z - 8) / 42);
          x -= hemi * 4.5 * ft;
          y *= 1 - 0.1 * ft;
        }
        if (y < -12) {
          y = -12 + (y + 12) * 0.68;
        }
        const gyri = 1 + 0.05 * Math.sin(z * 0.18 + y * 0.15) * Math.cos(x * 0.2);
        pos.setXYZ(i, x * gyri, y * gyri + 4, z);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const hemiMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      wireframe: true,
      transparent: true,
      opacity: 0.042,
    });
    const leftHemi = new THREE.Mesh(buildHemisphereShell(-1), hemiMat);
    const rightHemi = new THREE.Mesh(buildHemisphereShell(1), hemiMat);
    brainGroup.add(leftHemi, rightHemi);
    brainGroup.visible = false;
    scene.add(brainGroup);
    ambientProps.brain = brainGroup;

    const starNodeMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: dpr },
        uTime: { value: 0 },
      },
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });

    const pulseOrbMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uPixelRatio: { value: dpr },
        uColor: { value: new THREE.Color('#22d3ee') },
      },
      vertexShader: PULSE_VERTEX_SHADER,
      fragmentShader: PULSE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const edgeRibbonMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uResolution: { value: new THREE.Vector2(Math.max(1, container.clientWidth * dpr), Math.max(1, container.clientHeight * dpr)) },
        uLineWidth: { value: stateRef.current.edgeThickness },
        uPixelRatio: { value: dpr },
        uOpacity: { value: stateRef.current.edgeIntensity },
      },
      vertexShader: EDGE_RIBBON_VERTEX_SHADER,
      fragmentShader: EDGE_RIBBON_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });

    let nodePoints: THREE.Points | null = null;
    let edgeLines: THREE.Mesh | null = null;
    let pulsePoints: THREE.Points | null = null;
    let pulseSeeds: { fromIdx: number; toIdx: number; prevIdx: number; t: number; speed: number }[] = [];
    let allocNodes = -1;
    let allocEdges = -1;

    const currentPos = new Map<string, THREE.Vector3>();
    const targetPos = new Map<string, THREE.Vector3>();
    const tmpColor = new THREE.Color();

    const ensureMeshCapacity = (nodeCount: number, edgeCount: number) => {
      if (nodeCount === allocNodes && edgeCount === allocEdges) return;
      allocNodes = nodeCount;
      allocEdges = edgeCount;

      if (nodePoints) {
        scene.remove(nodePoints);
        nodePoints.geometry.dispose();
        nodePoints = null;
      }
      if (edgeLines) {
        scene.remove(edgeLines);
        edgeLines.geometry.dispose();
        edgeLines = null;
      }
      if (pulsePoints) {
        scene.remove(pulsePoints);
        pulsePoints.geometry.dispose();
        pulsePoints = null;
      }

      if (nodeCount === 0) return;

      const nGeo = new THREE.BufferGeometry();
      nGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nodeCount * 3), 3));
      nGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nodeCount * 3), 3));
      nGeo.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(nodeCount), 1));
      nGeo.setAttribute('aState', new THREE.BufferAttribute(new Float32Array(nodeCount), 1));
      nodePoints = new THREE.Points(nGeo, starNodeMaterial);
      nodePoints.frustumCulled = false;
      scene.add(nodePoints);

      const eGeo = new THREE.BufferGeometry();
      const vertCount = edgeCount * 4;
      const startArr = new Float32Array(vertCount * 3);
      const endArr = new Float32Array(vertCount * 3);
      const cornerArr = new Float32Array(vertCount * 2);
      const colArr = new Float32Array(vertCount * 3);
      const highlightArr = new Float32Array(vertCount);
      const indexArr = vertCount > 65535 ? new Uint32Array(edgeCount * 6) : new Uint16Array(edgeCount * 6);
      for (let i = 0; i < edgeCount; i++) {
        const cOff = i * 8;
        cornerArr[cOff] = 0;
        cornerArr[cOff + 1] = -1;
        cornerArr[cOff + 2] = 0;
        cornerArr[cOff + 3] = 1;
        cornerArr[cOff + 4] = 1;
        cornerArr[cOff + 5] = -1;
        cornerArr[cOff + 6] = 1;
        cornerArr[cOff + 7] = 1;

        const base = i * 4;
        const iOff = i * 6;
        indexArr[iOff] = base;
        indexArr[iOff + 1] = base + 1;
        indexArr[iOff + 2] = base + 2;
        indexArr[iOff + 3] = base + 2;
        indexArr[iOff + 4] = base + 1;
        indexArr[iOff + 5] = base + 3;
      }
      eGeo.setAttribute('position', new THREE.BufferAttribute(startArr, 3));
      eGeo.setAttribute('aEnd', new THREE.BufferAttribute(endArr, 3));
      eGeo.setAttribute('aCorner', new THREE.BufferAttribute(cornerArr, 2));
      eGeo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
      eGeo.setAttribute('aHighlight', new THREE.BufferAttribute(highlightArr, 1));
      eGeo.setIndex(new THREE.BufferAttribute(indexArr, 1));
      edgeLines = new THREE.Mesh(eGeo, edgeRibbonMaterial);
      edgeLines.frustumCulled = false;
      scene.add(edgeLines);

      const pulseCount = Math.min(120, Math.max(24, edgeCount));
      pulseSeeds = [];
      for (let i = 0; i < pulseCount && edgeCount > 0; i++) {
        const eIdx = i % edgeCount;
        const sIdx = stateRef.current.edgeSrc[eIdx];
        const dIdx = stateRef.current.edgeDst[eIdx];
        pulseSeeds.push({
          fromIdx: sIdx >= 0 ? sIdx : 0,
          toIdx: dIdx >= 0 ? dIdx : 0,
          prevIdx: -1,
          t: Math.random(),
          speed: 0.009 + Math.random() * 0.014,
        });
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pulseSeeds.length * 3), 3));
      pulsePoints = new THREE.Points(pGeo, pulseOrbMaterial);
      pulsePoints.frustumCulled = false;
      scene.add(pulsePoints);

      stateRef.current.morphing = true;
      stateRef.current.colorsDirty = true;
    };

    threeRef.current = {
      scene,
      camera,
      controls,
      currentPos,
      targetPos,
      flyTarget: null,
      preFocusCam: null,
      ambientProps,
      ensureMeshCapacity,
      zoomBy,
      prevStyle: stateRef.current.style,
      prevSelectedNodeId: stateRef.current.selectedNodeId,
    };

    const initTargets = computeLayoutPositions(
      stateRef.current.style,
      stateRef.current.nodes,
      stateRef.current.edges
    );
    threeRef.current.targetPos = initTargets;
    initTargets.forEach((v, k) => currentPos.set(k, v.clone()));
    Object.entries(ambientProps).forEach(([k, obj]) => {
      obj.visible = k === stateRef.current.style;
    });
    ensureMeshCapacity(stateRef.current.nodes.length, stateRef.current.edges.length);

    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverId: string | null = null;
    let lastPickTime = 0;
    const pickVec = new THREE.Vector3();

    const findClosestNode = (clientX: number, clientY: number, rect: DOMRect, maxPx: number): MemoryNode | null => {
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      let best: MemoryNode | null = null;
      let bestDist = maxPx;
      const curNodes = stateRef.current.nodes;
      for (let i = 0; i < curNodes.length; i++) {
        const n = curNodes[i];
        const p = currentPos.get(n.id);
        if (!p || !Number.isFinite(p.x)) continue;
        pickVec.copy(p).project(camera);
        if (pickVec.z > 1 || pickVec.z < -1) continue;
        const sx = ((pickVec.x + 1) / 2) * rect.width;
        const sy = ((-pickVec.y + 1) / 2) * rect.height;
        const d = Math.hypot(mx - sx, my - sy);
        if (d < bestDist) {
          bestDist = d;
          best = n;
        }
      }
      return best;
    };

    const onPointerDown = (ev: MouseEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
      if (threeRef.current) threeRef.current.flyTarget = null;
    };

    // Throttled hover picking + direct DOM callout anchor (ZERO React re-renders while moving over a node!)
    let lastFlipLeft = false;
    const positionHoverCallout = (nodeId: string, w: number, h: number) => {
      if (!tooltipRef.current) return;
      const p = currentPos.get(nodeId);
      if (!p || !Number.isFinite(p.x)) return;
      pickVec.copy(p).project(camera);
      if (pickVec.z > 1 || pickVec.z < -1) return;
      const sx = ((pickVec.x + 1) / 2) * w;
      const sy = ((-pickVec.y + 1) / 2) * h;
      const flipLeft = sx > w - 310;
      if (flipLeft !== lastFlipLeft) {
        lastFlipLeft = flipLeft;
        setHoverFlipLeft(flipLeft);
      }
      tooltipRef.current.style.transform = `translate3d(${sx}px, ${sy}px, 0)`;
    };

    const onPointerMove = (ev: MouseEvent) => {
      const now = performance.now();
      if (now - lastPickTime < 32) return; // ~30Hz hover hit-test
      lastPickTime = now;

      const rect = renderer.domElement.getBoundingClientRect();
      const hit = findClosestNode(ev.clientX, ev.clientY, rect, 16);
      const hitId = hit ? hit.id : null;
      if (hitId !== lastHoverId) {
        lastHoverId = hitId;
        renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
        setHoveredNode(hit);
        if (hit) {
          positionHoverCallout(hit.id, rect.width, rect.height);
        }
      }
    };

    const onClick = (ev: MouseEvent) => {
      if (Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();

      const hitNode = findClosestNode(ev.clientX, ev.clientY, rect, 18);
      if (hitNode) {
        onSelectEdge(null);
        onSelectNode(hitNode.id);
        return;
      }

      const clickX = ev.clientX - rect.left;
      const clickY = ev.clientY - rect.top;
      let bestEdge: MemoryEdge | null = null;
      let bestDist = 10;
      const vA = new THREE.Vector3();
      const vB = new THREE.Vector3();

      for (const e of stateRef.current.edges) {
        const pA = currentPos.get(e.source);
        const pB = currentPos.get(e.target);
        if (!pA || !pB) continue;
        vA.copy(pA).project(camera);
        vB.copy(pB).project(camera);
        if (vA.z > 1 || vB.z > 1) continue;
        const ax = ((vA.x + 1) / 2) * rect.width;
        const ay = ((-vA.y + 1) / 2) * rect.height;
        const bx = ((vB.x + 1) / 2) * rect.width;
        const by = ((-vB.y + 1) / 2) * rect.height;
        const d = pointToSegmentDist(clickX, clickY, ax, ay, bx, by);
        if (d < bestDist) {
          bestDist = d;
          bestEdge = e;
        }
      }
      if (bestEdge) {
        onSelectNode(null);
        onSelectEdge(bestEdge);
        return;
      }

      // Clicked empty 3D background: clear focus and exit split editor
      onBackgroundClick();
    };

    const onDblClick = (ev: MouseEvent) => {
      if (!threeRef.current) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const hitNode = findClosestNode(ev.clientX, ev.clientY, rect, 20);
      if (!hitNode) return;
      const pos = currentPos.get(hitNode.id);
      if (pos && Number.isFinite(pos.x)) {
        threeRef.current.flyTarget = {
          cam: pos.clone().add(new THREE.Vector3(16, 10, 26)),
          look: pos.clone(),
        };
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('click', onClick);
    renderer.domElement.addEventListener('dblclick', onDblClick);

    let resizeTimer = 0;
    const ro = new ResizeObserver(() => {
      if (!container) return;
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        edgeRibbonMaterial.uniforms.uResolution.value.set(w * dpr, h * dpr);
      }, 60);
    });
    ro.observe(container);

    let animId = 0;
    let frame = 0;
    let lastRenderTime = 0;
    const MIN_FRAME_MS = 1000 / 60; // Cap at 60 FPS on 144Hz monitors to prevent compositor queue saturation
    const projVec = new THREE.Vector3();

    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (document.hidden) return;
      const now = performance.now();
      const activeTag = document.activeElement?.tagName;
      const isTyping = activeTag === 'TEXTAREA' || activeTag === 'INPUT';
      const frameBudget = isTyping ? 120 : MIN_FRAME_MS;
      if (now - lastRenderTime < frameBudget) return;
      lastRenderTime = now;
      frame++;
      const st = stateRef.current;
      const sec = now * 0.001;
      starNodeMaterial.uniforms.uTime.value = sec;
      bgStars.mat.uniforms.uTime.value = sec;
      fgStars.mat.uniforms.uTime.value = sec;
      edgeRibbonMaterial.uniforms.uOpacity.value = st.edgeIntensity;
      edgeRibbonMaterial.uniforms.uLineWidth.value = st.edgeThickness;
      cometHeadMat.uniforms.uTime.value = sec;

      controls.autoRotate = st.autoRotate || st.tourActive;
      controls.autoRotateSpeed = st.tourActive ? 1.4 : st.style === 'galaxy' ? 0.5 : 0.28;

      if (threeRef.current?.flyTarget) {
        camera.position.lerp(threeRef.current.flyTarget.cam, 0.085);
        controls.target.lerp(threeRef.current.flyTarget.look, 0.095);
        if (
          camera.position.distanceTo(threeRef.current.flyTarget.cam) < 0.35 &&
          controls.target.distanceTo(threeRef.current.flyTarget.look) < 0.35
        ) {
          camera.position.copy(threeRef.current.flyTarget.cam);
          controls.target.copy(threeRef.current.flyTarget.look);
          threeRef.current.flyTarget = null;
        }
      }

      bgStars.points.rotation.y += 0.00014;
      fgStars.points.rotation.y -= 0.00022;
      nebulaClouds.rotation.y += 0.00007;

      // Update distant drifting comets
      for (let c = 0; c < comets.length; c++) {
        const cm = comets[c];
        const t = (sec * cm.speed + cm.phase) % 1.0;
        const dist = t * cm.span;
        const hx = cm.origin.x + cm.dir.x * dist;
        const hy = cm.origin.y + cm.dir.y * dist;
        const hz = cm.origin.z + cm.dir.z * dist;

        const hPos = cm.head.geometry.getAttribute('position') as THREE.BufferAttribute;
        const hArr = hPos.array as Float32Array;
        hArr[0] = hx;
        hArr[1] = hy;
        hArr[2] = hz;
        hPos.needsUpdate = true;

        const tPos = cm.line.geometry.getAttribute('position') as THREE.BufferAttribute;
        const tArr = tPos.array as Float32Array;
        for (let s = 0; s < COMET_SEGMENTS; s++) {
          const back = (s / (COMET_SEGMENTS - 1)) * cm.tailLen;
          tArr[s * 3] = hx - cm.dir.x * back;
          tArr[s * 3 + 1] = hy - cm.dir.y * back;
          tArr[s * 3 + 2] = hz - cm.dir.z * back;
        }
        tPos.needsUpdate = true;
      }

      const curNodes = st.nodes;
      const pulseActive = now < st.pulseUntil;
      const needColorUpdate = st.colorsDirty || pulseActive;

      // 1. Update Node Positions (only while morphing) & Colors (only when dirty/pulsing)
      let stillMorphing = false;
      if (nodePoints && curNodes.length > 0) {
        const posAttr = nodePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        const pArr = posAttr.array as Float32Array;

        if (st.morphing && posAttr.count === curNodes.length) {
          for (let i = 0; i < curNodes.length; i++) {
            const n = curNodes[i];
            const target = threeRef.current?.targetPos.get(n.id);
            let cur = currentPos.get(n.id);
            if (!cur) {
              cur = target ? target.clone() : new THREE.Vector3();
              currentPos.set(n.id, cur);
            } else if (target) {
              if (!Number.isFinite(cur.x) || !Number.isFinite(cur.y) || !Number.isFinite(cur.z)) {
                cur.copy(target);
              } else {
                const dx = target.x - cur.x;
                const dy = target.y - cur.y;
                const dz = target.z - cur.z;
                if (dx * dx + dy * dy + dz * dz > 0.002) {
                  cur.x += dx * 0.1;
                  cur.y += dy * 0.1;
                  cur.z += dz * 0.1;
                  stillMorphing = true;
                } else {
                  cur.copy(target);
                }
              }
            }
            pArr[i * 3] = cur.x;
            pArr[i * 3 + 1] = cur.y;
            pArr[i * 3 + 2] = cur.z;
          }
          posAttr.needsUpdate = true;
        }

        if (needColorUpdate && posAttr.count === curNodes.length) {
          const colAttr = nodePoints.geometry.getAttribute('color') as THREE.BufferAttribute;
          const sizeAttr = nodePoints.geometry.getAttribute('aSize') as THREE.BufferAttribute;
          const stateAttr = nodePoints.geometry.getAttribute('aState') as THREE.BufferAttribute;
          const cArr = colAttr.array as Float32Array;
          const sArr = sizeAttr.array as Float32Array;
          const stArr = stateAttr.array as Float32Array;
          const pulseSet = pulseActive ? new Set(st.pulseNodeIds) : null;
          let maxDeg = 8;
          for (let i = 0; i < curNodes.length; i++) {
            const d = curNodes[i].inDegree + curNodes[i].outDegree;
            if (d > maxDeg) maxDeg = d;
          }

          for (let i = 0; i < curNodes.length; i++) {
            const n = curNodes[i];
            const deg = n.inDegree + n.outDegree;
            let sz = (4.6 + Math.min(7.0, Math.log2(deg + 1) * 1.35)) * st.nodeScale;
            let nState = 0.0;

            if (n.type === 'moc') {
              sz *= 1.48;
              nState = 1.0;
            } else if (n.type === 'project') {
              sz *= 1.28;
              nState = 1.0;
            }

            const isHighlighted = n.id === st.selectedNodeId || st.pathSet.has(n.id) || Boolean(pulseSet?.has(n.id));
            if (isHighlighted) {
              sz *= 1.45;
              nState = 2.0;
            }
            sArr[i] = sz;
            stArr[i] = nState;

            if (st.nodeColorMode === 'stellar') {
              applyStellarColor(tmpColor, deg, maxDeg);
            } else {
              tmpColor.set(NODE_TYPE_COLORS[n.type] || NODE_TYPE_COLORS.note);
            }
            if (st.pathSet.has(n.id)) {
              tmpColor.set('#facc15');
            } else if (pulseSet?.has(n.id)) {
              tmpColor.set('#22d3ee');
            } else if (st.selectedNodeId && !st.activeSet.has(n.id)) {
              tmpColor.multiplyScalar(0.22);
            }
            cArr[i * 3] = tmpColor.r;
            cArr[i * 3 + 1] = tmpColor.g;
            cArr[i * 3 + 2] = tmpColor.b;
          }
          colAttr.needsUpdate = true;
          sizeAttr.needsUpdate = true;
          stateAttr.needsUpdate = true;
        }
      }

      // 2. Update Edges using flat integer index arrays (skip completely when static!)
      if (edgeLines && nodePoints && st.edges.length > 0 && (st.morphing || needColorUpdate)) {
        const nodePosArr = (nodePoints.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const posAttr = edgeLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const endAttr = edgeLines.geometry.getAttribute('aEnd') as THREE.BufferAttribute;
        const colAttr = edgeLines.geometry.getAttribute('color') as THREE.BufferAttribute;
        const hlAttr = edgeLines.geometry.getAttribute('aHighlight') as THREE.BufferAttribute;

        if (posAttr.count === st.edges.length * 4) {
          if (st.morphing) {
            const posArr = posAttr.array as Float32Array;
            const endArr = endAttr.array as Float32Array;
            for (let i = 0; i < st.edges.length; i++) {
              const sIdx = st.edgeSrc[i];
              const dIdx = st.edgeDst[i];
              if (sIdx < 0 || dIdx < 0) continue;
              const sx = nodePosArr[sIdx * 3];
              const sy = nodePosArr[sIdx * 3 + 1];
              const sz = nodePosArr[sIdx * 3 + 2];
              const dx = nodePosArr[dIdx * 3];
              const dy = nodePosArr[dIdx * 3 + 1];
              const dz = nodePosArr[dIdx * 3 + 2];
              const base = i * 12;
              for (let v = 0; v < 4; v++) {
                const o = base + v * 3;
                posArr[o] = sx;
                posArr[o + 1] = sy;
                posArr[o + 2] = sz;
                endArr[o] = dx;
                endArr[o + 1] = dy;
                endArr[o + 2] = dz;
              }
            }
            posAttr.needsUpdate = true;
            endAttr.needsUpdate = true;
          }

          if (needColorUpdate) {
            const colArr = colAttr.array as Float32Array;
            const hlArr = hlAttr.array as Float32Array;
            for (let i = 0; i < st.edges.length; i++) {
              const e = st.edges[i];
              const isPath = st.pathSet.has(e.source) && st.pathSet.has(e.target);
              const isSelectedEdge = e.id === st.selectedEdgeId;
              const isConnected = Boolean(
                st.selectedNodeId && (e.source === st.selectedNodeId || e.target === st.selectedNodeId)
              );
              const isHighlightedEdge = isPath || isSelectedEdge || isConnected;

              if (isPath || isSelectedEdge) {
                tmpColor.set('#facc15');
              } else if (isConnected) {
                tmpColor.set(RELATION_COLORS[e.relationType] || '#22d3ee');
              } else if (e.custom) {
                tmpColor.set(RELATION_COLORS[e.relationType] || '#38bdf8').multiplyScalar(0.8);
              } else if (st.selectedNodeId) {
                tmpColor.set('#0f172a').multiplyScalar(0.25);
              } else {
                const isIndexEdge = e.relationType === 'indexes';
                tmpColor.set(RELATION_COLORS[e.relationType] || '#334155').multiplyScalar(isIndexEdge ? 0.28 : 0.55);
              }

              const base = i * 12;
              const hBase = i * 4;
              const hlVal = isHighlightedEdge ? 1.0 : 0.0;
              for (let v = 0; v < 4; v++) {
                const o = base + v * 3;
                colArr[o] = tmpColor.r;
                colArr[o + 1] = tmpColor.g;
                colArr[o + 2] = tmpColor.b;
                hlArr[hBase + v] = hlVal;
              }
            }
            colAttr.needsUpdate = true;
            hlAttr.needsUpdate = true;
          }
        }
      }

      st.morphing = stillMorphing;
      if (!pulseActive) st.colorsDirty = false;

      // 3. Cascading Multi-Hop Branch Propagation (Node -> Branch -> Next Connected Branch)
      if (pulsePoints && nodePoints && st.edges.length > 0 && st.adj.length > 0) {
        const nodePosArr = (nodePoints.geometry.getAttribute('position') as THREE.BufferAttribute).array as Float32Array;
        const pAttr = pulsePoints.geometry.getAttribute('position') as THREE.BufferAttribute;
        const pArr = pAttr.array as Float32Array;
        const speedBoost = st.style === 'brain' ? 1.65 : 1.0;

        // If user clicked a node, launch a cascade burst outward along its branches
        if (st.burstNodeIdx >= 0 && st.burstNodeIdx < st.adj.length) {
          const nbs = st.adj[st.burstNodeIdx];
          if (nbs && nbs.length > 0) {
            const burstCount = Math.min(16, pulseSeeds.length);
            for (let b = 0; b < burstCount; b++) {
              pulseSeeds[b].prevIdx = -1;
              pulseSeeds[b].fromIdx = st.burstNodeIdx;
              pulseSeeds[b].toIdx = nbs[b % nbs.length];
              pulseSeeds[b].t = (b % 4) * 0.08;
            }
          }
          st.burstNodeIdx = -1;
        }

        for (let i = 0; i < pulseSeeds.length; i++) {
          const seed = pulseSeeds[i];
          seed.t += seed.speed * speedBoost;
          if (seed.t >= 1) {
            seed.t = 0;
            const curNode = seed.toIdx;
            const neighbors = st.adj[curNode];
            if (neighbors && neighbors.length > 0) {
              // Prefer continuing to a new branch instead of immediately backtracking
              let nextIdx = neighbors[(i + frame) % neighbors.length];
              if (neighbors.length > 1 && nextIdx === seed.prevIdx) {
                nextIdx = neighbors[(i + frame + 1) % neighbors.length];
              }
              seed.prevIdx = seed.fromIdx;
              seed.fromIdx = curNode;
              seed.toIdx = nextIdx;
            } else {
              const fallbackEdge = (i + frame) % st.edges.length;
              seed.prevIdx = -1;
              seed.fromIdx = Math.max(0, st.edgeSrc[fallbackEdge]);
              seed.toIdx = Math.max(0, st.edgeDst[fallbackEdge]);
            }
          }

          const sIdx = seed.fromIdx;
          const dIdx = seed.toIdx;
          if (sIdx < 0 || dIdx < 0 || sIdx * 3 + 2 >= nodePosArr.length || dIdx * 3 + 2 >= nodePosArr.length) continue;
          const ax = nodePosArr[sIdx * 3];
          const ay = nodePosArr[sIdx * 3 + 1];
          const az = nodePosArr[sIdx * 3 + 2];
          pArr[i * 3] = ax + (nodePosArr[dIdx * 3] - ax) * seed.t;
          pArr[i * 3 + 1] = ay + (nodePosArr[dIdx * 3 + 1] - ay) * seed.t;
          pArr[i * 3 + 2] = az + (nodePosArr[dIdx * 3 + 2] - az) * seed.t;
        }
        pAttr.needsUpdate = true;
      }

      controls.update();
      renderer.render(scene, camera);

      // Keep hover callout leader-line anchored directly to the hovered node in 3D space
      if (lastHoverId && tooltipRef.current) {
        positionHoverCallout(lastHoverId, container.clientWidth, container.clientHeight);
      }

      // 4. Direct DOM transform for projected labels (ZERO React re-renders!)
      if (frame % 2 === 0 && st.labeledNodes.length > 0) {
        const w = container.clientWidth;
        const h = container.clientHeight;
        for (let i = 0; i < st.labeledNodes.length; i++) {
          const n = st.labeledNodes[i];
          const el = labelElsRef.current.get(n.id);
          if (!el) continue;
          const p = currentPos.get(n.id);
          if (!p || !Number.isFinite(p.x)) {
            el.style.opacity = '0';
            continue;
          }
          projVec.copy(p).project(camera);
          if (projVec.z > 1 || projVec.z < -1) {
            el.style.opacity = '0';
            continue;
          }
          const sx = ((projVec.x + 1) / 2) * w;
          const sy = ((-projVec.y + 1) / 2) * h;
          if (sx < 24 || sx > w - 24 || sy < 24 || sy > h - 24) {
            el.style.opacity = '0';
            continue;
          }
          el.style.opacity = '1';
          el.style.transform = `translate3d(${sx}px, ${sy - 18}px, 0) translate(-50%, -100%)`;
        }
      }
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      window.clearTimeout(resizeTimer);
      ro.disconnect();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('wheel', onWheel, { capture: true });
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('click', onClick);
      renderer.domElement.removeEventListener('dblclick', onDblClick);
      controls.dispose();
      bgStars.geo.dispose();
      bgStars.mat.dispose();
      fgStars.geo.dispose();
      fgStars.mat.dispose();
      nebGeo.dispose();
      nebMat.dispose();
      cometHeadMat.dispose();
      comets.forEach((cm) => {
        cm.line.geometry.dispose();
        (cm.line.material as THREE.Material).dispose();
        cm.head.geometry.dispose();
      });
      starNodeMaterial.dispose();
      pulseOrbMaterial.dispose();
      edgeRibbonMaterial.dispose();
      renderer.dispose();
      if (renderer.domElement.parentElement === container) {
        container.removeChild(renderer.domElement);
      }
      threeRef.current = null;
    };
  }, []);

  const handleResetCamera = () => {
    if (!threeRef.current) return;
    const preset = STYLE_OPTIONS.find((s) => s.id === style) || STYLE_OPTIONS[1];
    threeRef.current.flyTarget = {
      cam: new THREE.Vector3(...preset.camPos),
      look: new THREE.Vector3(0, 0, 0),
    };
  };

  const handleSaveBookmark = () => {
    if (!threeRef.current) return;
    const cam = threeRef.current.camera.position;
    const tgt = threeRef.current.controls.target;
    const bm: CameraBookmark = {
      id: `bm-${Date.now()}`,
      name: `${style.toUpperCase()} View #${bookmarks.length + 1}`,
      style,
      position: [Number(cam.x.toFixed(1)), Number(cam.y.toFixed(1)), Number(cam.z.toFixed(1))],
      target: [Number(tgt.x.toFixed(1)), Number(tgt.y.toFixed(1)), Number(tgt.z.toFixed(1))],
    };
    onSaveBookmarks([...bookmarks, bm]);
  };

  const handleApplyBookmark = (bm: CameraBookmark) => {
    onStyleChange(bm.style);
    if (threeRef.current) {
      threeRef.current.flyTarget = {
        cam: new THREE.Vector3(...bm.position),
        look: new THREE.Vector3(...bm.target),
      };
    }
    setShowBookmarksMenu(false);
  };

  const activePreset = STYLE_OPTIONS.find((s) => s.id === style) || STYLE_OPTIONS[1];
  const cutoffLabel = timeProgress >= 100 ? 'Live' : new Date(cutoffTime).toISOString().slice(0, 10);
  const maxVisibleDeg = useMemo(() => {
    let m = 8;
    for (let i = 0; i < visibleNodes.length; i++) {
      const d = visibleNodes[i].inDegree + visibleNodes[i].outDegree;
      if (d > m) m = d;
    }
    return m;
  }, [visibleNodes]);

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#06080e]">
      <div
        ref={containerRef}
        onPointerDown={() => {
          if (lineSettingsOpen) setLineSettingsOpen(false);
        }}
        className="w-full h-full"
      />

      {/* Direct-DOM Projected Labels (Zero React re-renders during animation) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labeledNodes.map((n) => {
          const highlight = n.id === selectedNodeId || pathSet.has(n.id);
          const relLabel = selectedNeighborRelMap.get(n.id);
          return (
            <div
              key={n.id}
              ref={(el) => {
                if (el) labelElsRef.current.set(n.id, el);
                else labelElsRef.current.delete(n.id);
              }}
              style={{ opacity: 0 }}
              className={`absolute top-0 left-0 px-1.5 py-0.5 rounded whitespace-nowrap flex items-center gap-1.5 ${
                highlight
                  ? 'bg-[#0d1016]/90 border border-white/30 text-zinc-100 text-[10px] font-medium'
                  : relLabel
                    ? 'bg-[#090b10]/85 border border-white/[0.12] text-zinc-200 text-[9px]'
                    : 'bg-zinc-950/75 text-zinc-300 border border-zinc-800 text-[9.5px] font-mono'
              }`}
            >
              <span>{n.title.length > 22 ? n.title.slice(0, 20) + '..' : n.title}</span>
              {relLabel && !highlight && (
                <span className="text-[8px] font-mono text-zinc-400 border-l border-white/[0.12] pl-1">
                  {relLabel}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Technical Leader-Line Hover Callout (anchored to exact 3D node center, auto-flips left near right edge) */}
      <div
        ref={tooltipRef}
        className={`pointer-events-none absolute top-0 left-0 z-30 w-0 h-0 ${
          !clearMode && hoveredNode ? 'block' : 'hidden'
        }`}
      >
        {hoveredNode && (
          <div className="relative w-0 h-0">
            {/* Leader line anchored at exact (0,0) node center: short horizontal stub -> diagonal -> horizontal rule */}
            <svg
              width="1"
              height="1"
              viewBox="0 0 1 1"
              className="overflow-visible absolute top-0 left-0 pointer-events-none"
            >
              {hoverFlipLeft ? (
                <>
                  <polyline
                    points="-3,0 -15,0 -32,-18 -290,-18"
                    fill="none"
                    stroke="rgba(228,228,231,0.55)"
                    strokeWidth="1"
                    strokeLinejoin="miter"
                  />
                  <circle cx="-290" cy="-18" r="1.4" fill="rgba(228,228,231,0.55)" />
                </>
              ) : (
                <>
                  <polyline
                    points="3,0 15,0 32,-18 290,-18"
                    fill="none"
                    stroke="rgba(228,228,231,0.55)"
                    strokeWidth="1"
                    strokeLinejoin="miter"
                  />
                  <circle cx="290" cy="-18" r="1.4" fill="rgba(228,228,231,0.55)" />
                </>
              )}
            </svg>

            {/* Detail Column directly underneath the horizontal rule (zero margin collapse) */}
            <div
              className={`absolute -top-[17px] w-[258px] bg-[#090b10]/88 px-2.5 py-2 rounded-b-md ${
                hoverFlipLeft
                  ? 'right-[32px] border-r border-white/[0.08]'
                  : 'left-[32px] border-l border-white/[0.08]'
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[12px] font-medium text-zinc-100 tracking-tight truncate">
                  {hoveredNode.title}
                </span>
                <span className="text-[9.5px] uppercase tracking-wider font-mono text-zinc-500 shrink-0">
                  {hoveredNode.type}
                </span>
              </div>

              {hoveredNode.description && (
                <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed line-clamp-3 text-pretty">
                  {hoveredNode.description}
                </p>
              )}

              <div className="mt-2 pt-1.5 border-t border-white/[0.06] flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] font-mono tabular-nums text-zinc-500">
                <span>
                  IN <span className="text-zinc-300">{hoveredNode.inDegree}</span>
                </span>
                <span>
                  OUT <span className="text-zinc-300">{hoveredNode.outDegree}</span>
                </span>
                {nodeColorMode === 'stellar' && (() => {
                  const stage = getStellarStage(hoveredNode.inDegree + hoveredNode.outDegree, maxVisibleDeg);
                  return (
                    <span className="flex items-center gap-1 text-zinc-300">
                      <span className="size-1.5 rounded-full shrink-0" style={{ backgroundColor: stage.hex }} />
                      <span>{stage.label}</span>
                    </span>
                  );
                })()}
                {hoveredNode.project && (
                  <span className="text-zinc-400 truncate max-w-[110px]">{hoveredNode.project}</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Clear Mode Subtle Exit Hint */}
      {clearMode && (
        <button
          onClick={onExitClearMode}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-black/45 hover:bg-black/70 border border-white/[0.1] text-[10.5px] font-mono text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
        >
          Clear Mode · Press Esc or C to show UI
        </button>
      )}

      {/* Unified Non-Overlapping Top HUD Bar (tracks overlay offsets without resizing WebGL!) */}
      {!clearMode && (
      <>
      <div
        style={{ left: `${leftHudOffset + 12}px`, right: `calc(${rightHudOffset} + 12px)` }}
        className="pointer-events-none absolute top-3 z-20 flex flex-wrap items-center justify-between gap-2 transition-[left,right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap">
          <div className="nv-panel px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-zinc-200">
            {activePreset.hudTag}
          </div>

          <button
            onClick={() => setAutoRotate((v) => !v)}
            className={`nv-panel px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer ${
              autoRotate ? 'bg-white/[0.12] text-zinc-100 border-white/20' : 'text-zinc-400 hover:text-zinc-100'
            }`}
            title="Toggle Auto-Rotate"
          >
            <Orbit className="size-3.5" />
            <span>Orbit</span>
          </button>

          {/* 3-Mode Node Label Selector */}
          <div className="nv-panel rounded-lg p-0.5 flex items-center text-[11px]" role="group" aria-label="Node label display mode">
            <span className="px-1.5 text-zinc-500 flex items-center" title="Node Labels">
              <Tag className="size-3" />
            </span>
            {(
              [
                { id: 'off', label: 'Off' },
                { id: 'core', label: 'Core' },
                { id: 'subnodes', label: 'Subnodes' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setLabelMode(m.id)}
                className={`px-2 py-1 rounded-md transition duration-100 ease-out cursor-pointer ${
                  labelMode === m.id
                    ? 'bg-white/[0.12] text-zinc-100 border border-white/15'
                    : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
                }`}
                title={
                  m.id === 'off'
                    ? 'Show node names on hover only'
                    : m.id === 'core'
                      ? 'Show names of primary core hub nodes'
                      : 'Show core and parent subnodes (excluding leaf nodes)'
                }
              >
                {m.label}
              </button>
            ))}
          </div>

          {/* Local Graph Neighborhood Filter (All / 1-Hop / 2-Hop) */}
          <div className="nv-panel rounded-lg p-0.5 flex items-center text-[11px]" role="group" aria-label="Local graph depth">
            <span className="px-1.5 text-zinc-500 flex items-center" title="Local Graph (select a node to isolate neighbors)">
              <Focus className="size-3" />
            </span>
            {(
              [
                { d: 0 as const, label: 'All' },
                { d: 1 as const, label: '1-Hop' },
                { d: 2 as const, label: '2-Hop' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.d}
                onClick={() => setLocalDepth(opt.d)}
                className={`px-2 py-1 rounded-md transition duration-100 ease-out cursor-pointer ${
                  localDepth === opt.d
                    ? 'bg-white/[0.12] text-zinc-100 border border-white/15'
                    : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
                }`}
                title={
                  opt.d === 0
                    ? 'Show entire vault graph'
                    : `Isolate selected node and its ${opt.d}-hop neighbors`
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Visual Settings: Stellar Node Color & Relation Line Controls */}
          <div className="relative">
            <button
              onClick={() => setLineSettingsOpen((v) => !v)}
              className={`nv-panel px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer ${
                lineSettingsOpen ? 'bg-white/[0.12] text-zinc-100 border-white/20' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              title="Node star colors & relation line settings"
            >
              <SlidersHorizontal className="size-3.5" />
              <span>Visual</span>
            </button>

            {lineSettingsOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="nv-panel absolute left-0 top-full mt-1.5 w-64 rounded-xl p-3 space-y-3 border border-white/15 shadow-2xl z-30"
              >
                {/* Node Color Mode */}
                <div className="space-y-1.5 pb-2.5 border-b border-white/[0.08]">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-zinc-200">Node Color</span>
                    <div className="flex items-center rounded-md bg-black/40 border border-white/[0.08] p-0.5 text-[10.5px]">
                      <button
                        onClick={() => setNodeColorMode('stellar')}
                        className={`px-2 py-0.5 rounded transition cursor-pointer ${
                          nodeColorMode === 'stellar'
                            ? 'bg-zinc-100 text-zinc-950 font-medium'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Stellar
                      </button>
                      <button
                        onClick={() => setNodeColorMode('type')}
                        className={`px-2 py-0.5 rounded transition cursor-pointer ${
                          nodeColorMode === 'type'
                            ? 'bg-zinc-100 text-zinc-950 font-medium'
                            : 'text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        Type
                      </button>
                    </div>
                  </div>
                  {nodeColorMode === 'stellar' && (
                    <div className="space-y-1">
                      <div
                        className="h-1.5 w-full rounded-full"
                        style={{
                          background:
                            'linear-gradient(90deg, #e86a4c 0%, #f59e56 28%, #fde68a 54%, #93c5fd 80%, #f8fafc 100%)',
                        }}
                      />
                      <div className="flex items-center justify-between text-[9.5px] font-mono text-zinc-500">
                        <span>Young</span>
                        <span>Normal</span>
                        <span>White Dwarf</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-200">Relation Lines</span>
                  <button
                    onClick={() => {
                      setEdgeIntensity(0.35);
                      setEdgeThickness(1.2);
                    }}
                    className="text-[10px] font-mono text-zinc-400 hover:text-zinc-100 transition cursor-pointer"
                  >
                    Reset
                  </button>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Intensity</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {Math.round(edgeIntensity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={edgeIntensity}
                    onChange={(e) => setEdgeIntensity(parseFloat(e.target.value))}
                    className="w-full accent-zinc-200 cursor-pointer h-1.5 bg-white/10 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-zinc-400">Thickness</span>
                    <span className="font-mono tabular-nums text-zinc-200">
                      {edgeThickness.toFixed(1)}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={4.5}
                    step={0.1}
                    value={edgeThickness}
                    onChange={(e) => setEdgeThickness(parseFloat(e.target.value))}
                    className="w-full accent-zinc-200 cursor-pointer h-1.5 bg-white/10 rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          <button
            onClick={() => setTourActive((v) => !v)}
            className={`nv-panel px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] cursor-pointer ${
              tourActive ? 'bg-white/[0.12] text-zinc-100 border-white/20' : 'text-zinc-400 hover:text-zinc-100'
            }`}
            title="Cinematic Tour"
          >
            <Video className="size-3.5" />
            <span>Tour</span>
          </button>

          <div className="nv-panel rounded-lg flex items-center overflow-hidden">
            <button
              onClick={() => threeRef.current?.zoomBy(0.78)}
              aria-label="Zoom in 3D graph"
              className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] transition duration-100 active:scale-[0.96] cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              onClick={() => threeRef.current?.zoomBy(1.28)}
              aria-label="Zoom out 3D graph"
              className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] border-l border-white/[0.08] transition duration-100 active:scale-[0.96] cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              onClick={handleResetCamera}
              aria-label="Reset camera"
              className="p-1.5 text-zinc-300 hover:text-white hover:bg-white/[0.08] border-l border-white/[0.08] transition duration-100 active:scale-[0.96] cursor-pointer"
              title="Reset Camera"
            >
              <RotateCcw className="size-3.5" />
            </button>
          </div>

          <div className="relative">
            <button
              onClick={() => setShowBookmarksMenu((v) => !v)}
              className="nv-panel px-2.5 py-1.5 rounded-lg text-xs text-zinc-300 hover:text-white flex items-center gap-1.5 tabular-nums transition duration-100 active:scale-[0.97] cursor-pointer"
            >
              <Bookmark className="size-3.5" />
              <span>Views ({bookmarks.length})</span>
            </button>
            {showBookmarksMenu && (
              <div className="absolute left-0 mt-1.5 w-56 nv-panel rounded-lg p-2 shadow-xl z-30">
                <button
                  onClick={handleSaveBookmark}
                  className="w-full text-left px-2.5 py-1.5 rounded-md text-xs bg-white/[0.08] text-zinc-100 hover:bg-white/[0.14] mb-1.5 cursor-pointer"
                >
                  + Save Camera View
                </button>
                {bookmarks.length === 0 ? (
                  <div className="text-[11px] text-zinc-500 px-2 py-1">No saved views yet.</div>
                ) : (
                  <div className="space-y-1 max-h-44 overflow-y-auto">
                    {bookmarks.map((bm) => (
                      <button
                        key={bm.id}
                        onClick={() => handleApplyBookmark(bm)}
                        className="w-full text-left px-2 py-1.5 rounded text-xs text-zinc-300 hover:bg-white/[0.08] flex justify-between items-center cursor-pointer"
                      >
                        <span className="truncate">{bm.name}</span>
                        <span className="text-[10px] text-zinc-400 uppercase font-mono">{bm.style}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="nv-panel px-2.5 py-1 rounded-lg flex items-center gap-2 text-[11px] text-zinc-400 shrink-0">
            <span>Size</span>
            <input
              type="range"
              aria-label="Node star size"
              min={0.6}
              max={1.8}
              step={0.1}
              value={nodeScale}
              onChange={(e) => setNodeScale(Number(e.target.value))}
              className="w-16 accent-zinc-200"
            />
          </div>
        </div>

        {/* Time-Travel Playback (in same flex flow so it NEVER overlaps Left HUD in Split Editor) */}
        <div className="pointer-events-auto nv-panel rounded-lg px-2.5 py-1.5 flex items-center gap-2 shrink-0">
          <button
            onClick={() => {
              if (timeProgress >= 100) setTimeProgress(10);
              setTimePlaying((v) => !v);
            }}
            aria-label={timePlaying ? 'Pause timeline playback' : 'Play timeline playback'}
            className="text-zinc-200 hover:text-white cursor-pointer"
            title="Time-Travel Playback"
          >
            {timePlaying ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
          </button>
          <input
            type="range"
            aria-label="Memory timeline position"
            min={5}
            max={100}
            value={timeProgress}
            onChange={(e) => {
              setTimePlaying(false);
              setTimeProgress(Number(e.target.value));
            }}
            className="w-24 accent-zinc-200"
          />
          <span className="text-[11px] font-mono tabular-nums text-zinc-300 w-16 text-right">{cutoffLabel}</span>
        </div>
      </div>

      {/* Bottom-Left Unified Seamless Pill Category Buttons (No Scrollbar, Smooth Expand Right) */}
      <div
        style={{ left: `${leftHudOffset + 12}px`, right: `calc(${rightHudOffset} + 12px)` }}
        className="pointer-events-none absolute bottom-3 z-20 flex flex-col items-start gap-2 overflow-hidden transition-[left,right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {(
          [
            {
              id: 'cosmic' as const,
              title: 'Antariksa (Space Phenomena)',
              aria: 'Cosmic and space topologies',
              icon: <Orbit className="size-4" />,
              items: COSMIC_STYLES,
            },
            {
              id: 'geometric' as const,
              title: 'Geometri & Organik',
              aria: 'Geometric and organic topologies',
              icon: <Box className="size-4" />,
              items: GEOMETRIC_STYLES,
            },
          ] as const
        ).map((cat) => {
          const isOpen = openCategory === cat.id;
          const isCatActive = activePreset.category === cat.id;
          return (
            <div
              key={cat.id}
              className={`pointer-events-auto nv-panel rounded-full h-9 inline-flex items-center transition-[background-color,border-color] duration-200 ease-out ${
                isOpen || isCatActive ? 'border-white/20' : 'border-white/10'
              }`}
            >
              <button
                onClick={() => setOpenCategory((cur) => (cur === cat.id ? null : cat.id))}
                aria-label={cat.aria}
                aria-expanded={isOpen}
                title={cat.title}
                className={`size-9 rounded-full shrink-0 flex items-center justify-center transition duration-100 ease-out active:scale-[0.94] cursor-pointer ${
                  isOpen || isCatActive ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {cat.icon}
              </button>

              <div
                className={`grid transition-[grid-template-columns,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  isOpen ? 'grid-cols-[1fr] opacity-100' : 'grid-cols-[0fr] opacity-0 pointer-events-none'
                }`}
              >
                <div className="overflow-hidden flex items-center">
                  <div
                    className={`flex items-center gap-0.5 pr-1.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                      isOpen ? 'translate-x-0' : '-translate-x-2'
                    }`}
                  >
                    {cat.items.map((opt) => {
                      const active = style === opt.id;
                      return (
                        <button
                          key={opt.id}
                          onClick={() => onStyleChange(opt.id)}
                          tabIndex={isOpen ? 0 : -1}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium flex items-center gap-1.5 transition duration-100 ease-out active:scale-[0.97] whitespace-nowrap cursor-pointer ${
                            active
                              ? 'bg-white/[0.14] text-zinc-100'
                              : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
                          }`}
                        >
                          {opt.icon}
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div
        style={{ right: `calc(${rightHudOffset} + 12px)` }}
        className="pointer-events-none absolute bottom-3 z-10 text-[10px] font-mono tabular-nums text-zinc-500 transition-[right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
      >
        {visibleNodes.length} nodes / {visibleEdges.length} relations
      </div>
      </>
      )}
    </div>
  );
});

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

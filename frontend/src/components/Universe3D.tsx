import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Atom,
  Bookmark,
  Brain,
  Compass,
  Dna,
  Flame,
  GitFork,
  Globe,
  Grid3x3,
  Network,
  Orbit,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Sparkles,
  Torus,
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
  cinemaMode?: boolean;
  tourActiveExternal?: boolean;
  onTourChange?: (active: boolean) => void;
}

type LabelMode = 'off' | 'core' | 'subnodes';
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
  // Primary Reference Modes + Cosmic / Space Phenomena
  { id: 'blackhole', label: 'Black Hole', hudTag: 'Gargantua Singularity', category: 'cosmic', camPos: [0, 12, 134], icon: <Orbit className="size-3.5" /> },
  { id: 'galaxy', label: 'Galaxy', hudTag: 'Spiral Galaxy', category: 'cosmic', camPos: [0, 62, 118], icon: <Sparkles className="size-3.5" /> },
  { id: 'nebula', label: 'Nebula Brain', hudTag: 'Nebula Clusters', category: 'cosmic', camPos: [0, 26, 136], icon: <Flame className="size-3.5" /> },
  { id: 'aicore', label: 'AI Core', hudTag: 'Neural Core', category: 'geometric', camPos: [0, 10, 116], icon: <Globe className="size-3.5" /> },
  { id: 'anatomy', label: 'Anatomy', hudTag: 'Cortical Anatomy', category: 'geometric', camPos: [44, 6, 112], icon: <Brain className="size-3.5" /> },
  { id: 'matrix', label: 'Matrix', hudTag: 'Structured Matrix', category: 'geometric', camPos: [0, 0, 150], icon: <Grid3x3 className="size-3.5" /> },
  { id: 'orrery', label: 'Orrery', hudTag: 'Planetary System', category: 'cosmic', camPos: [0, 76, 138], icon: <Atom className="size-3.5" /> },
  { id: 'pulsar', label: 'Pulsar', hudTag: 'Bipolar Pulsar', category: 'cosmic', camPos: [62, 24, 132], icon: <Radio className="size-3.5" /> },
  { id: 'cosmicweb', label: 'Cosmic Web', hudTag: 'Cosmic Filaments', category: 'cosmic', camPos: [28, 42, 152], icon: <Network className="size-3.5" /> },
  { id: 'supernova', label: 'Supernova', hudTag: 'Shockwave Shells', category: 'cosmic', camPos: [0, 32, 148], icon: <Flame className="size-3.5" /> },
  { id: 'binary', label: 'Binary', hudTag: 'Binary Star', category: 'cosmic', camPos: [0, 34, 152], icon: <Orbit className="size-3.5" /> },
  { id: 'space', label: 'Space', hudTag: 'Constellations', category: 'cosmic', camPos: [20, 44, 158], icon: <Sparkles className="size-3.5" /> },
  // Geometric & Organic Structures
  { id: 'normal', label: 'Normal', hudTag: 'Force 3D', category: 'geometric', camPos: [0, 38, 138], icon: <Compass className="size-3.5" /> },
  { id: 'sphere', label: 'Sphere', hudTag: 'Fibonacci Globe', category: 'geometric', camPos: [0, 26, 152], icon: <Globe className="size-3.5" /> },
  { id: 'brain', label: 'Brain', hudTag: 'Neural Cortex', category: 'geometric', camPos: [68, 26, 92], icon: <Brain className="size-3.5" /> },
  { id: 'helix', label: 'Helix', hudTag: 'DNA Timeline', category: 'geometric', camPos: [0, 12, 136], icon: <Dna className="size-3.5" /> },
  { id: 'tree', label: 'Tree', hudTag: 'Hierarchy Pyramid', category: 'geometric', camPos: [0, 34, 146], icon: <GitFork className="size-3.5" /> },
  { id: 'torus', label: 'Torus', hudTag: 'Magnetic Torus', category: 'geometric', camPos: [0, 56, 136], icon: <Torus className="size-3.5" /> },
  { id: 'lattice', label: 'Lattice', hudTag: 'Quantum Lattice', category: 'geometric', camPos: [76, 62, 118], icon: <Grid3x3 className="size-3.5" /> },
];

const NEBULA_PALETTE = [
  '#6ee7b7',
  '#67e8f9',
  '#f9a8d4',
  '#c4b5fd',
  '#fde047',
  '#93c5fd',
  '#fda4af',
  '#86efac',
  '#fdba74',
  '#a5b4fc',
];

function hashFolderIndex(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) {
    h ^= name.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % NEBULA_PALETTE.length;
}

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
  cinemaMode = false,
  tourActiveExternal,
  onTourChange,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const labelElsRef = useRef<Map<string, HTMLDivElement>>(new Map());

  const [autoRotate, setAutoRotate] = useState(true);
  const [labelMode, setLabelMode] = useState<LabelMode>('off');
  const nodeScale = 1.0;
  const tourActive = tourActiveExternal ?? false;
  void onTourChange;
  const [hoveredNode, setHoveredNode] = useState<MemoryNode | null>(null);
  const [showBookmarksMenu, setShowBookmarksMenu] = useState(false);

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

  const visibleNodes = useMemo(() => {
    if (timeProgress >= 100) return nodes;
    return nodes.filter((n) => new Date(n.createdAt).getTime() <= cutoffTime);
  }, [nodes, timeProgress, cutoffTime]);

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

  // Precompute static list of labeled nodes ONLY when labelMode/selection/nodes change (zero React re-renders in RAF!)
  const labeledNodes = useMemo(() => {
    if (visibleNodes.length === 0) return [];
    const selectedOrPath = new Set<string>(highlightedPath);
    if (selectedNodeId) selectedOrPath.add(selectedNodeId);

    if (labelMode === 'off') {
      if (selectedOrPath.size === 0) return [];
      return visibleNodes.filter((n) => selectedOrPath.has(n.id));
    }

    const byDeg = [...visibleNodes].sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));
    const coreIds = new Set(byDeg.slice(0, 8).map((n) => n.id));

    if (labelMode === 'core') {
      return visibleNodes.filter((n) => selectedOrPath.has(n.id) || coreIds.has(n.id));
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
      if (selectedOrPath.has(n.id) || coreIds.has(n.id)) {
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
  }, [visibleNodes, labelMode, selectedNodeId, highlightedPath]);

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
  stateRef.current.tourActive = tourActive;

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
    renderer.setClearColor(0x020204, 1);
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

    // Background Starfield
    const starCount = 900;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    const starCol = new Float32Array(starCount * 3);
    const bgPalette = [
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#cbd5e1'),
      new THREE.Color('#38bdf8'),
      new THREE.Color('#94a3b8'),
    ];
    for (let i = 0; i < starCount; i++) {
      const r = 210 + Math.random() * 500;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = r * Math.cos(ph);
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
      const c = bgPalette[i % bgPalette.length];
      starCol[i * 3] = c.r;
      starCol[i * 3 + 1] = c.g;
      starCol[i * 3 + 2] = c.b;
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
    const stars = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ size: 1.15, vertexColors: true, transparent: true, opacity: 0.55 })
    );
    scene.add(stars);

    // Style-specific ambient geometry
    const ambientProps: Record<string, THREE.Object3D> = {};

    // 1. Gargantua Black Hole (Event Horizon + Golden-White Photon Halo + Accretion Beam + Orbit Rings)
    const bhGroup = new THREE.Group();
    const horizonSphere = new THREE.Mesh(
      new THREE.SphereGeometry(14.2, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    const photonRing = new THREE.Mesh(
      new THREE.RingGeometry(14.3, 21.5, 64),
      new THREE.MeshBasicMaterial({
        color: 0xffdf9a,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const outerHalo = new THREE.Mesh(
      new THREE.RingGeometry(19.5, 31.0, 64),
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    const accretionDisk = new THREE.Mesh(
      new THREE.RingGeometry(14.4, 98, 72),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    accretionDisk.rotation.x = Math.PI / 2;
    const innerDisk = new THREE.Mesh(
      new THREE.RingGeometry(14.3, 44, 64),
      new THREE.MeshBasicMaterial({
        color: 0xfffbeb,
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    innerDisk.rotation.x = Math.PI / 2;
    const orbitArc1 = new THREE.Mesh(
      new THREE.TorusGeometry(58, 0.14, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.16 })
    );
    orbitArc1.rotation.set(1.15, 0.4, 0.2);
    const orbitArc2 = new THREE.Mesh(
      new THREE.TorusGeometry(76, 0.12, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xfef3c7, transparent: true, opacity: 0.11 })
    );
    orbitArc2.rotation.set(0.65, -0.55, 0.4);
    bhGroup.add(horizonSphere, photonRing, outerHalo, accretionDisk, innerDisk, orbitArc1, orbitArc2);
    bhGroup.visible = style === 'blackhole';
    scene.add(bhGroup);
    ambientProps.blackhole = bhGroup;

    // 2. Galaxy Luminous Core & Concentric Ring Guides
    const galaxyGroup = new THREE.Group();
    const galCore = new THREE.Mesh(
      new THREE.SphereGeometry(4.2, 20, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    const galGlow = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 13.5, 48),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    galGlow.rotation.x = Math.PI / 2;
    galaxyGroup.add(galCore, galGlow);
    for (const r of [24, 44, 66, 90]) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.12, 6, 96),
        new THREE.MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.13 })
      );
      ring.rotation.x = Math.PI / 2;
      galaxyGroup.add(ring);
    }
    galaxyGroup.visible = style === 'galaxy';
    scene.add(galaxyGroup);
    ambientProps.galaxy = galaxyGroup;

    // 3. AI Core Geodesic Sphere Shell + Concentric Floor Rings
    const aiCoreGroup = new THREE.Group();
    const coreWire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(36.5, 3),
      new THREE.MeshBasicMaterial({ color: 0xe4e4e7, wireframe: true, transparent: true, opacity: 0.08 })
    );
    const coreEquat = new THREE.Mesh(
      new THREE.TorusGeometry(37.2, 0.14, 8, 96),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 })
    );
    coreEquat.rotation.x = Math.PI / 2;
    aiCoreGroup.add(coreWire, coreEquat);
    for (const r of [16, 26, 36, 46]) {
      const floorRing = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.1, 6, 80),
        new THREE.MeshBasicMaterial({ color: 0xa1a1aa, transparent: true, opacity: 0.14 })
      );
      floorRing.rotation.x = Math.PI / 2;
      floorRing.position.y = -40;
      aiCoreGroup.add(floorRing);
    }
    aiCoreGroup.visible = style === 'aicore';
    scene.add(aiCoreGroup);
    ambientProps.aicore = aiCoreGroup;

    const sphereGrid = new THREE.Mesh(
      new THREE.SphereGeometry(48, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee, wireframe: true, transparent: true, opacity: 0.05 })
    );
    sphereGrid.visible = false;
    scene.add(sphereGrid);
    ambientProps.sphere = sphereGrid;

    const brainGroup = new THREE.Group();
    const hemiGeo = new THREE.SphereGeometry(28, 20, 16);
    const hemiMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0.055 });
    const leftHemi = new THREE.Mesh(hemiGeo, hemiMat);
    leftHemi.scale.set(0.85, 0.92, 1.45);
    leftHemi.position.set(-16, 2, 0);
    const rightHemi = new THREE.Mesh(hemiGeo, hemiMat);
    rightHemi.scale.set(0.85, 0.92, 1.45);
    rightHemi.position.set(16, 2, 0);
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

    let nodePoints: THREE.Points | null = null;
    let edgeLines: THREE.LineSegments | null = null;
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
        (edgeLines.material as THREE.Material).dispose();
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
      eGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(edgeCount * 2 * 3), 3));
      eGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(edgeCount * 2 * 3), 3));
      edgeLines = new THREE.LineSegments(
        eGeo,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.2,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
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

    // Throttled hover picking + direct DOM tooltip transform (ZERO React re-renders while moving over a node!)
    const onPointerMove = (ev: MouseEvent) => {
      const now = performance.now();
      if (tooltipRef.current && lastHoverId) {
        const rect = renderer.domElement.getBoundingClientRect();
        const tx = Math.min(ev.clientX - rect.left + 16, rect.width - 300);
        const ty = Math.max(12, ev.clientY - rect.top - 12);
        tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
      }
      if (now - lastPickTime < 32) return; // ~30Hz hover hit-test
      lastPickTime = now;

      const rect = renderer.domElement.getBoundingClientRect();
      const hit = findClosestNode(ev.clientX, ev.clientY, rect, 16);
      const hitId = hit ? hit.id : null;
      if (hitId !== lastHoverId) {
        lastHoverId = hitId;
        renderer.domElement.style.cursor = hit ? 'pointer' : 'grab';
        setHoveredNode(hit);
        if (hit && tooltipRef.current) {
          const tx = Math.min(ev.clientX - rect.left + 16, rect.width - 300);
          const ty = Math.max(12, ev.clientY - rect.top - 12);
          tooltipRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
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
      starNodeMaterial.uniforms.uTime.value = now * 0.001;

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

      // Keep Black Hole photon ring facing the camera (gravitational lensing effect)
      if (ambientProps.blackhole && ambientProps.blackhole.visible) {
        const bhChildren = ambientProps.blackhole.children;
        if (bhChildren[1]) bhChildren[1].lookAt(camera.position);
        if (bhChildren[2]) bhChildren[2].lookAt(camera.position);
      }
      if (ambientProps.galaxy && ambientProps.galaxy.visible) {
        ambientProps.galaxy.rotation.y += 0.0008;
      }

      stars.rotation.y += 0.00018;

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

            if (st.style === 'blackhole') {
              tmpColor.set(deg > 6 ? '#fffbeb' : deg > 2 ? '#fde68a' : '#fed7aa');
            } else if (st.style === 'galaxy') {
              tmpColor.set(deg > 6 ? '#ffffff' : deg > 2 ? '#e2e8f0' : '#cbd5e1');
            } else if (st.style === 'nebula') {
              const folder = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
              tmpColor.set(NEBULA_PALETTE[hashFolderIndex(folder)]);
            } else if (st.style === 'anatomy') {
              tmpColor.set(deg > 5 ? '#e0f2fe' : deg > 2 ? '#67e8f9' : '#38bdf8');
            } else if (st.style === 'aicore') {
              tmpColor.set(deg > 6 ? '#fef08a' : '#e4e4e7');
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
        const colAttr = edgeLines.geometry.getAttribute('color') as THREE.BufferAttribute;

        if (posAttr.count === st.edges.length * 2) {
          if (st.morphing) {
            const posArr = posAttr.array as Float32Array;
            for (let i = 0; i < st.edges.length; i++) {
              const sIdx = st.edgeSrc[i];
              const dIdx = st.edgeDst[i];
              if (sIdx < 0 || dIdx < 0) continue;
              const off = i * 6;
              posArr[off] = nodePosArr[sIdx * 3];
              posArr[off + 1] = nodePosArr[sIdx * 3 + 1];
              posArr[off + 2] = nodePosArr[sIdx * 3 + 2];
              posArr[off + 3] = nodePosArr[dIdx * 3];
              posArr[off + 4] = nodePosArr[dIdx * 3 + 1];
              posArr[off + 5] = nodePosArr[dIdx * 3 + 2];
            }
            posAttr.needsUpdate = true;
          }

          if (needColorUpdate) {
            const colArr = colAttr.array as Float32Array;
            for (let i = 0; i < st.edges.length; i++) {
              const e = st.edges[i];
              const off = i * 6;
              const isPath = st.pathSet.has(e.source) && st.pathSet.has(e.target);
              const isSelectedEdge = e.id === st.selectedEdgeId;
              const isConnected = st.selectedNodeId && (e.source === st.selectedNodeId || e.target === st.selectedNodeId);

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
                tmpColor.set(RELATION_COLORS[e.relationType] || '#334155').multiplyScalar(isIndexEdge ? 0.16 : 0.36);
              }

              colArr[off] = tmpColor.r;
              colArr[off + 1] = tmpColor.g;
              colArr[off + 2] = tmpColor.b;
              colArr[off + 3] = tmpColor.r;
              colArr[off + 4] = tmpColor.g;
              colArr[off + 5] = tmpColor.b;
            }
            colAttr.needsUpdate = true;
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
      starNodeMaterial.dispose();
      pulseOrbMaterial.dispose();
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

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#020204]">
      <div ref={containerRef} className="w-full h-full" />

      {/* Direct-DOM Projected Labels (Zero React re-renders during animation) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {labeledNodes.map((n) => {
          const highlight = n.id === selectedNodeId || pathSet.has(n.id);
          return (
            <div
              key={n.id}
              ref={(el) => {
                if (el) labelElsRef.current.set(n.id, el);
                else labelElsRef.current.delete(n.id);
              }}
              style={{ opacity: 0 }}
              className={`absolute top-0 left-0 px-1.5 py-0.5 rounded text-[10px] font-mono whitespace-nowrap ${
                highlight
                  ? 'bg-cyan-500/20 border border-cyan-400/70 text-cyan-100'
                  : 'bg-zinc-950/75 text-zinc-300 border border-zinc-800'
              }`}
            >
              {n.title.length > 24 ? n.title.slice(0, 22) + '...' : n.title}
            </div>
          );
        })}
      </div>

      {/* Hover Tooltip (positioned via direct DOM ref transform) */}
      <div
        ref={tooltipRef}
        className={`pointer-events-none absolute top-0 left-0 z-30 w-72 nv-panel rounded-lg p-3 shadow-xl border-white/15 ${
          hoveredNode ? 'block' : 'hidden'
        }`}
      >
        {hoveredNode && (
          <>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-semibold text-zinc-100 truncate">{hoveredNode.title}</span>
              <span
                className="text-[10px] uppercase px-1.5 py-0.5 rounded font-mono font-medium shrink-0"
                style={{
                  backgroundColor: `${NODE_TYPE_COLORS[hoveredNode.type] || '#94a3b8'}22`,
                  color: NODE_TYPE_COLORS[hoveredNode.type] || '#cbd5e1',
                }}
              >
                {hoveredNode.type}
              </span>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed line-clamp-3 text-pretty">
              {hoveredNode.description}
            </p>
            <div className="mt-2 flex items-center gap-3 text-[10px] font-mono tabular-nums text-zinc-400">
              <span>IN {hoveredNode.inDegree}</span>
              <span>OUT {hoveredNode.outDegree}</span>
              {hoveredNode.project && <span className="text-zinc-300 truncate">#{hoveredNode.project}</span>}
            </div>
          </>
        )}
      </div>

      {/* Cinema Mode Hint (matches reference frame) */}
      {cinemaMode && (
        <div className="pointer-events-none absolute bottom-5 left-1/2 -translate-x-1/2 z-20 text-[11px] font-mono text-zinc-400/80 tracking-wide">
          Cinema Mode — press C or Esc to show UI
        </div>
      )}

      {/* Cortical Regions Legend (Anatomy mode, matches reference) */}
      {!cinemaMode && style === 'anatomy' && (
        <div
          style={{ left: `${leftHudOffset + 16}px` }}
          className="pointer-events-none absolute bottom-4 z-20 text-[10px] font-mono space-y-0.5 text-zinc-400 transition-[left] duration-200"
        >
          <div className="text-[9px] tracking-widest uppercase text-zinc-500 mb-1">CORTICAL REGIONS</div>
          <div><span className="text-cyan-300">·</span> Frontal · AI &amp; Concepts</div>
          <div><span className="text-sky-300">·</span> Parietal · Architecture &amp; Specs</div>
          <div><span className="text-teal-300">·</span> Temporal · Session Logs</div>
          <div><span className="text-indigo-300">·</span> Occipital · Projects</div>
          <div><span className="text-blue-300">·</span> Cerebellum · Knowledge Index</div>
          <div><span className="text-emerald-300">·</span> Brainstem · Memory Core</div>
        </div>
      )}

      {/* Minimal Floating Bottom Dock Controls (Hidden in Cinema & AI Core modes) */}
      {!cinemaMode && style !== 'aicore' && (
        <div
          style={{ left: `${leftHudOffset + 12}px`, right: `calc(${rightHudOffset} + 12px)` }}
          className="pointer-events-none absolute bottom-3.5 z-20 flex flex-wrap items-center justify-center gap-2 transition-[left,right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
        >
          <div className="pointer-events-auto flex items-center gap-1 px-2 py-1 rounded-full bg-[#090a0e]/95 border border-white/[0.1] shadow-2xl text-[11px]">
            <span className="px-2 py-0.5 rounded-full bg-white/[0.08] font-mono text-[10px] text-zinc-200">
              {activePreset.label}
            </span>

            <button
              onClick={() => setAutoRotate((v) => !v)}
              className={`px-2 py-0.5 rounded-full text-[11px] flex items-center gap-1 transition cursor-pointer ${
                autoRotate ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'
              }`}
              title="Toggle Auto-Rotate"
            >
              <Orbit className="size-3" />
              <span className="hidden sm:inline">Orbit</span>
            </button>

            <div className="h-3.5 w-px bg-white/[0.08] mx-0.5" />

            {(
              [
                { id: 'off', label: 'Off' },
                { id: 'core', label: 'Core' },
                { id: 'subnodes', label: 'Sub' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                onClick={() => setLabelMode(m.id)}
                className={`px-2 py-0.5 rounded-full text-[10.5px] transition cursor-pointer ${
                  labelMode === m.id
                    ? 'bg-zinc-100 text-zinc-950 font-medium'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
                title={`Labels: ${m.label}`}
              >
                {m.label}
              </button>
            ))}

            <div className="h-3.5 w-px bg-white/[0.08] mx-0.5" />

            <button
              onClick={() => threeRef.current?.zoomBy(0.78)}
              aria-label="Zoom in 3D graph"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="size-3.5" />
            </button>
            <button
              onClick={() => threeRef.current?.zoomBy(1.28)}
              aria-label="Zoom out 3D graph"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="size-3.5" />
            </button>
            <button
              onClick={handleResetCamera}
              aria-label="Reset camera"
              className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              title="Reset Camera"
            >
              <RotateCcw className="size-3.5" />
            </button>

            <div className="h-3.5 w-px bg-white/[0.08] mx-0.5" />

            <div className="relative">
              <button
                onClick={() => setShowBookmarksMenu((v) => !v)}
                className="px-2 py-0.5 rounded-full text-[10.5px] text-zinc-400 hover:text-white flex items-center gap-1 tabular-nums cursor-pointer"
              >
                <Bookmark className="size-3" />
                <span>{bookmarks.length}</span>
              </button>
              {showBookmarksMenu && (
                <div className="absolute bottom-8 left-0 w-52 rounded-xl bg-[#0a0b0f] border border-white/[0.12] p-2 shadow-2xl z-30">
                  <button
                    onClick={handleSaveBookmark}
                    className="w-full text-left px-2.5 py-1.5 rounded-md text-xs bg-white/[0.08] text-zinc-100 hover:bg-white/[0.14] mb-1.5 cursor-pointer"
                  >
                    + Save Camera View
                  </button>
                  {bookmarks.length === 0 ? (
                    <div className="text-[11px] text-zinc-500 px-2 py-1">No saved views yet.</div>
                  ) : (
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {bookmarks.map((bm) => (
                        <button
                          key={bm.id}
                          onClick={() => handleApplyBookmark(bm)}
                          className="w-full text-left px-2 py-1 rounded text-xs text-zinc-300 hover:bg-white/[0.08] flex justify-between items-center cursor-pointer"
                        >
                          <span className="truncate">{bm.name}</span>
                          <span className="text-[9px] text-zinc-500 uppercase font-mono">{bm.style}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="h-3.5 w-px bg-white/[0.08] mx-0.5" />

            <button
              onClick={() => {
                if (timeProgress >= 100) setTimeProgress(10);
                setTimePlaying((v) => !v);
              }}
              aria-label={timePlaying ? 'Pause timeline playback' : 'Play timeline playback'}
              className="p-1 text-zinc-300 hover:text-white cursor-pointer"
              title="Time-Travel Playback"
            >
              {timePlaying ? <Pause className="size-3" /> : <Play className="size-3" />}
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
              className="w-16 accent-zinc-200"
            />
            <span className="text-[10px] font-mono tabular-nums text-zinc-400 pr-1.5">{cutoffLabel}</span>
          </div>
        </div>
      )}

      {!cinemaMode && style !== 'aicore' && (
        <div
          style={{ right: `calc(${rightHudOffset} + 16px)` }}
          className="pointer-events-none absolute bottom-3.5 z-10 text-[10px] font-mono tabular-nums text-zinc-500 transition-[right] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hidden lg:block"
        >
          {visibleNodes.length.toLocaleString()} nodes · {visibleEdges.length.toLocaleString()} links
        </div>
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

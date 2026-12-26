import * as THREE from 'three';
import type { GraphStyle, MemoryEdge, MemoryNode } from '../types';
import { initLayoutWasm, solveForce3DWasm } from './wasmLayout';

// Kick off background WASM instantiation on module load
initLayoutWasm();

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

function seededUnitVec(seed: string): THREE.Vector3 {
  const u = hashString(seed + ':u');
  const v = hashString(seed + ':v');
  const theta = u * Math.PI * 2;
  const phi = Math.acos(Math.max(-1, Math.min(1, 2 * v - 1)));
  return new THREE.Vector3(
    Math.sin(phi) * Math.cos(theta),
    Math.cos(phi),
    Math.sin(phi) * Math.sin(theta)
  );
}

function sanitizePositions(
  pos: Map<string, THREE.Vector3>,
  nodes: MemoryNode[]
): Map<string, THREE.Vector3> {
  const bound = 160;
  for (const n of nodes) {
    const v = pos.get(n.id);
    if (!v || !Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.z)) {
      pos.set(n.id, seededUnitVec(n.id).multiplyScalar(32));
    } else {
      v.x = Math.max(-bound, Math.min(bound, v.x));
      v.y = Math.max(-bound, Math.min(bound, v.y));
      v.z = Math.max(-bound, Math.min(bound, v.z));
    }
  }
  return pos;
}

export function computeLayoutPositions(
  style: GraphStyle,
  nodes: MemoryNode[],
  edges: MemoryEdge[]
): Map<string, THREE.Vector3> {
  const pos = new Map<string, THREE.Vector3>();
  if (nodes.length === 0) return pos;

  let raw: Map<string, THREE.Vector3>;
  switch (style) {
    case 'normal':
      raw = layoutForce3D(nodes, edges);
      break;
    case 'galaxy':
      raw = layoutGalaxy(nodes);
      break;
    case 'sphere':
      raw = layoutSphere(nodes);
      break;
    case 'space':
      raw = layoutSpaceConstellations(nodes);
      break;
    case 'brain':
      raw = layoutBrainCortex(nodes, edges);
      break;
    case 'helix':
      raw = layoutDNAHelix(nodes);
      break;
    case 'tree':
      raw = layoutHierarchyTree(nodes);
      break;
    case 'orrery':
      raw = layoutOrrery(nodes);
      break;
    case 'pulsar':
      raw = layoutPulsar(nodes);
      break;
    case 'cosmicweb':
      raw = layoutCosmicWeb(nodes, edges);
      break;
    case 'supernova':
      raw = layoutSupernova(nodes);
      break;
    case 'binary':
      raw = layoutBinaryStar(nodes);
      break;
    case 'torus':
      raw = layoutMagneticTorus(nodes);
      break;
    case 'lattice':
      raw = layoutQuantumLattice(nodes);
      break;
    default:
      raw = layoutForce3D(nodes, edges);
  }
  return sanitizePositions(raw, nodes);
}

/** 1. Normal: Stable, Clamped 3D Force-Directed Physics (NaN-proof for high-degree hubs) */
function layoutForce3D(nodes: MemoryNode[], edges: MemoryEdge[]): Map<string, THREE.Vector3> {
  const n = nodes.length;
  const idxMap = new Map<string, number>();
  const px = new Float32Array(n);
  const py = new Float32Array(n);
  const pz = new Float32Array(n);
  const fx = new Float32Array(n);
  const fy = new Float32Array(n);
  const fz = new Float32Array(n);
  const degree = new Float32Array(n);

  const spread = Math.max(24, Math.cbrt(n) * 11);
  for (let i = 0; i < n; i++) {
    idxMap.set(nodes[i].id, i);
    const dir = seededUnitVec(nodes[i].id);
    const r = (0.25 + 0.75 * hashString(nodes[i].id + ':r')) * spread;
    px[i] = dir.x * r;
    py[i] = dir.y * r;
    pz[i] = dir.z * r;
    degree[i] = Math.max(1, nodes[i].inDegree + nodes[i].outDegree);
  }

  const edgePairs: [number, number][] = [];
  for (const e of edges) {
    const a = idxMap.get(e.source);
    const b = idxMap.get(e.target);
    if (a !== undefined && b !== undefined && a !== b) {
      edgePairs.push([a, b]);
    }
  }

  const iterations = n > 300 ? 60 : 90;

  // Fast path: execute in compiled Rust WASM (linear memory Float32Array, zero GC pause)
  const packedPos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    packedPos[i * 3] = px[i];
    packedPos[i * 3 + 1] = py[i];
    packedPos[i * 3 + 2] = pz[i];
  }
  const packedEdges = new Uint32Array(edgePairs.length * 2);
  for (let i = 0; i < edgePairs.length; i++) {
    packedEdges[i * 2] = edgePairs[i][0];
    packedEdges[i * 2 + 1] = edgePairs[i][1];
  }
  if (solveForce3DWasm(packedPos, degree, packedEdges, iterations)) {
    const out = new Map<string, THREE.Vector3>();
    for (let i = 0; i < n; i++) {
      out.set(nodes[i].id, new THREE.Vector3(packedPos[i * 3], packedPos[i * 3 + 1], packedPos[i * 3 + 2]));
    }
    return out;
  }

  const repulsion = 140;
  const springLen = 16;
  const springK = 0.018;

  for (let iter = 0; iter < iterations; iter++) {
    fx.fill(0);
    fy.fill(0);
    fz.fill(0);

    // Simulated annealing step cap: shrinks smoothly as layout cools
    const temp = 4.2 * (1 - iter / iterations) + 0.35;

    // Repulsion
    const step = n > 400 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j += step) {
        const dx = px[i] - px[j];
        const dy = py[i] - py[j];
        const dz = pz[i] - pz[j];
        const distSq = dx * dx + dy * dy + dz * dz + 4.0;
        if (distSq > 5500) continue;
        const dist = Math.sqrt(distSq);
        const f = Math.min(8.0, (repulsion * step) / distSq);
        const ux = (dx / dist) * f;
        const uy = (dy / dist) * f;
        const uz = (dz / dist) * f;
        fx[i] += ux;
        fy[i] += uy;
        fz[i] += uz;
        fx[j] -= ux;
        fy[j] -= uy;
        fz[j] -= uz;
      }
    }

    // Spring attraction (degree-normalized so super-hubs like 00_Memory_Index never diverge)
    for (const [a, b] of edgePairs) {
      const dx = px[b] - px[a];
      const dy = py[b] - py[a];
      const dz = pz[b] - pz[a];
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.01;
      const pull = Math.max(-4.0, Math.min(4.0, (d - springLen) * springK));
      const ux = (dx / d) * pull;
      const uy = (dy / d) * pull;
      const uz = (dz / d) * pull;
      const wA = 1 / Math.sqrt(degree[a]);
      const wB = 1 / Math.sqrt(degree[b]);
      fx[a] += ux * wA;
      fy[a] += uy * wA;
      fz[a] += uz * wA;
      fx[b] -= ux * wB;
      fy[b] -= uy * wB;
      fz[b] -= uz * wB;
    }

    // Center gravity + clamped displacement
    for (let i = 0; i < n; i++) {
      fx[i] -= px[i] * 0.012;
      fy[i] -= py[i] * 0.012;
      fz[i] -= pz[i] * 0.012;

      const mag = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i] + fz[i] * fz[i]);
      if (mag > 0.0001) {
        const clamped = Math.min(mag, temp);
        const scale = clamped / mag;
        px[i] += fx[i] * scale;
        py[i] += fy[i] * scale;
        pz[i] += fz[i] * scale;
      }
    }
  }

  const out = new Map<string, THREE.Vector3>();
  for (let i = 0; i < n; i++) {
    out.set(nodes[i].id, new THREE.Vector3(px[i], py[i], pz[i]));
  }
  return out;
}

/** 2. Galaxy: 4-Arm Logarithmic Spiral Galaxy */
function layoutGalaxy(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const arms = 4;
  const sorted = [...nodes].sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));

  sorted.forEach((node, idx) => {
    const t = idx / Math.max(1, sorted.length - 1);
    const projectHash = hashString(node.project || node.type || node.id);
    const arm = Math.floor(projectHash * arms) % arms;
    const armOffset = (arm / arms) * Math.PI * 2;

    if (node.type === 'moc') {
      const r = 4 + t * 9;
      const angle = idx * 2.39996;
      out.set(node.id, new THREE.Vector3(Math.cos(angle) * r, (hashString(node.id) - 0.5) * 3.5, Math.sin(angle) * r));
      return;
    }

    const radius = 11 + Math.pow(t, 0.72) * 76;
    const spiralTwist = radius * 0.088;
    const jitterAngle = (hashString(node.id + ':a') - 0.5) * (0.42 + t * 0.4);
    const angle = armOffset + spiralTwist + jitterAngle;
    const diskThickness = Math.max(1.5, 10 * (1 - t * 0.75));
    const y = (hashString(node.id + ':y') - 0.5) * diskThickness;

    out.set(node.id, new THREE.Vector3(Math.cos(angle) * radius, y, Math.sin(angle) * radius));
  });
  return out;
}

/** 3. Sphere: Fibonacci Celestial Globe */
function layoutSphere(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort((a, b) => (a.project + a.type).localeCompare(b.project + b.type));
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const radius = Math.max(38, Math.min(62, Math.sqrt(nodes.length) * 3.1));

  sorted.forEach((node, i) => {
    const y = 1 - (i / Math.max(1, sorted.length - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i;
    const layerBoost = node.type === 'moc' || node.type === 'project' ? 1.07 : 1.0;
    out.set(
      node.id,
      new THREE.Vector3(
        Math.cos(theta) * r * radius * layerBoost,
        y * radius * layerBoost,
        Math.sin(theta) * r * radius * layerBoost
      )
    );
  });
  return out;
}

/** 5. Space: Deep Cosmos Constellation Clusters */
function layoutSpaceConstellations(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const groups = new Map<string, MemoryNode[]>();
  for (const n of nodes) {
    const key = n.project || n.type || 'general';
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(n);
  }
  const keys = Array.from(groups.keys()).sort();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  keys.forEach((key, gIdx) => {
    const t = (gIdx + 0.5) / Math.max(1, keys.length);
    const y = 1 - 2 * t;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * gIdx;
    const dist = 48 + (gIdx % 3) * 20;
    const center = new THREE.Vector3(Math.cos(theta) * r * dist, y * dist * 0.72, Math.sin(theta) * r * dist);

    const list = groups.get(key)!;
    list.forEach((node, i) => {
      if (node.type === 'project' || i === 0) {
        out.set(node.id, center.clone());
        return;
      }
      const dir = seededUnitVec(node.id + ':const');
      const localR = 6 + hashString(node.id + ':cr') * 13;
      out.set(node.id, center.clone().addScaledVector(dir, localR));
    });
  });
  return out;
}

/** 6. Brain: Dual-Hemisphere 3D Neural Cortex */
/** 6. Brain: Anatomically sculpted 3D Neural Cortex & Synaptic Network */
function brainSurfacePoint(hemi: number, u: number, v: number, depth: number): THREE.Vector3 {
  // u in [0, 1] maps azimuth around hemisphere; v in [0, 1] maps polar angle
  // Map uniformly onto a hemisphere shell facing outward (+X for right, -X for left)
  const phi = Math.acos(Math.max(-0.96, Math.min(0.96, 1 - 2 * v))); // 0 (top) .. PI (bottom)
  const theta = (u - 0.5) * Math.PI * 1.06; // -PI/2 (back/occipital) .. +PI/2 (front/frontal)

  const sinP = Math.sin(phi);
  const cosP = Math.cos(phi);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Base cerebral hemisphere proportions (wider laterally, elongated front-to-back)
  let x = (Math.abs(sinP * cosT) * 34 + 4.8) * depth;
  let y = cosP * 30 * depth;
  let z = sinP * sinT * 50 * depth;

  // Frontal lobe gentle taper (+Z) & occipital rounding (-Z)
  if (z > 8) {
    const frontT = Math.min(1, (z - 8) / 42);
    x *= 1 - 0.18 * frontT;
    y *= 1 - 0.1 * frontT;
  }

  // Temporal lobe lateral bulge (lower-mid sides) & slight Sylvian fissure crease
  if (y < 2 && y > -20 && z > -24 && z < 20) {
    const tempEnv = Math.exp(-Math.pow((y + 9) / 10, 2)) * Math.exp(-Math.pow((z + 2) / 18, 2));
    x += 7.5 * tempEnv * depth;
  }

  // Flatten inferior base slightly and add subtle cerebellum tuck at lower back
  if (y < -12) {
    y = -12 + (y + 12) * 0.68;
    if (z < -12) {
      y -= 4.5 * depth;
      x *= 0.84;
    }
  }

  // Organic cortical gyri/sulci folding ridges
  const gyri =
    1 +
    0.075 * Math.sin(z * 0.19 + y * 0.15) * Math.cos(x * 0.22) +
    0.04 * Math.cos(z * 0.34 - y * 0.28);
  x *= gyri;
  y *= gyri;

  return new THREE.Vector3(x * hemi, y + 4, z);
}

function layoutBrainCortex(nodes: MemoryNode[], edges: MemoryEdge[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  if (nodes.length === 0) return out;

  const deg = (n: MemoryNode) => (n.inDegree || 0) + (n.outDegree || 0);

  // Separate central bridge hubs (MOC / global hubs) from regional cortical nodes
  const bridgeNodes: MemoryNode[] = [];
  const projectGroups = new Map<string, MemoryNode[]>();

  for (const n of nodes) {
    if (n.type === 'moc' || (!n.project && deg(n) >= 6)) {
      bridgeNodes.push(n);
    } else {
      const key = n.project || `cortex:${n.type}`;
      const list = projectGroups.get(key) || [];
      list.push(n);
      projectGroups.set(key, list);
    }
  }

  // 1. Place Corpus Callosum / central bridge hubs along the midline arch connecting both hemispheres
  bridgeNodes.sort((a, b) => deg(b) - deg(a));
  bridgeNodes.forEach((node, idx) => {
    const t = bridgeNodes.length <= 1 ? 0.5 : idx / (bridgeNodes.length - 1);
    const z = (t - 0.5) * 44;
    const archY = 8 + Math.cos((t - 0.5) * Math.PI) * 10;
    const x = ((idx % 2 === 0 ? 1 : -1) * (1.8 + (idx % 3) * 1.4));
    out.set(node.id, new THREE.Vector3(x, archY, z));
  });

  // 2. Distribute project cortical regions evenly across Left & Right hemispheres via golden-ratio sequence
  const groups = Array.from(projectGroups.entries()).sort((a, b) => b[1].length - a[1].length);
  const goldenRatio = (1 + Math.sqrt(5)) / 2;

  groups.forEach(([_groupName, groupNodes], gIdx) => {
    const hemi = gIdx % 2 === 0 ? 1 : -1;
    const hemiRank = Math.floor(gIdx / 2);
    const hemiTotal = Math.max(1, Math.ceil(groups.length / 2));

    // Evenly spaced lobe anchor on the hemisphere surface
    const baseV = (hemiRank + 0.5) / hemiTotal;
    const baseU = ((hemiRank * goldenRatio) % 1);

    // Sort nodes inside each lobe: project hub / high-degree first (inner cortex), logs spreading outward
    const sorted = [...groupNodes].sort((a, b) => {
      const ra = a.type === 'project' ? 0 : a.type === 'prd' ? 1 : 2;
      const rb = b.type === 'project' ? 0 : b.type === 'prd' ? 1 : 2;
      if (ra !== rb) return ra - rb;
      return deg(b) - deg(a);
    });

    // Spread radius adapts so even small node counts fill the cortical network gracefully
    const spreadU = Math.min(0.28, 0.1 + Math.sqrt(sorted.length) * 0.025);
    const spreadV = Math.min(0.26, 0.09 + Math.sqrt(sorted.length) * 0.024);
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    sorted.forEach((node, ni) => {
      if (ni === 0 && (node.type === 'project' || sorted.length > 2)) {
        // Lobe anchor hub slightly inside the cortex (white-matter junction)
        out.set(node.id, brainSurfacePoint(hemi, baseU, baseV, 0.78));
        return;
      }

      // Phyllotaxis dendritic spread around the lobe anchor across cortical surface & sub-cortical depth
      const frac = Math.sqrt((ni + 0.5) / Math.max(1, sorted.length));
      const ang = ni * goldenAngle;
      const u = Math.max(0.03, Math.min(0.97, baseU + Math.cos(ang) * spreadU * frac));
      const v = Math.max(0.05, Math.min(0.95, baseV + Math.sin(ang) * spreadV * frac));

      // Layer depth: mix outer cortex (0.94..1.08) and inner synaptic layer (0.64..0.86) for rich 3D volume
      const layer = ni % 3 === 0 ? 0.68 + hashString(node.id + ':d') * 0.18 : 0.9 + hashString(node.id + ':d') * 0.18;
      out.set(node.id, brainSurfacePoint(hemi, u, v, layer));
    });
  });

  // 3. Light synaptic relaxation pass: gently pull connected neighbors & repel overly close nodes
  // so the network looks organically branched and evenly spaced regardless of node count
  const ids = nodes.map((n) => n.id);
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!out.has(e.source) || !out.has(e.target) || e.source === e.target) continue;
    const a = adj.get(e.source) || [];
    a.push(e.target);
    adj.set(e.source, a);
    const b = adj.get(e.target) || [];
    b.push(e.source);
    adj.set(e.target, b);
  }

  const minDist = nodes.length < 120 ? 11.5 : 8.2;
  const minDistSq = minDist * minDist;

  for (let iter = 0; iter < 6; iter++) {
    // Repulsion between too-close nodes
    for (let i = 0; i < ids.length; i++) {
      const pi = out.get(ids[i])!;
      for (let j = i + 1; j < ids.length; j++) {
        const pj = out.get(ids[j])!;
        const dx = pj.x - pi.x;
        const dy = pj.y - pi.y;
        const dz = pj.z - pi.z;
        const dSq = dx * dx + dy * dy + dz * dz;
        if (dSq > 0.001 && dSq < minDistSq) {
          const d = Math.sqrt(dSq);
          const push = (minDist - d) * 0.24 / d;
          pi.x -= dx * push;
          pi.y -= dy * push;
          pi.z -= dz * push;
          pj.x += dx * push;
          pj.y += dy * push;
          pj.z += dz * push;
        }
      }
    }

    // Gentle synaptic attraction along same-hemisphere edges to form visible neural tracts
    for (const [id, nbs] of adj) {
      const p = out.get(id)!;
      for (let k = 0; k < Math.min(nbs.length, 6); k++) {
        const q = out.get(nbs[k]);
        if (!q) continue;
        // Preserve longitudinal fissure separation for cross-hemisphere links
        if (Math.sign(p.x) !== Math.sign(q.x)) continue;
        p.x += (q.x - p.x) * 0.025;
        p.y += (q.y - p.y) * 0.025;
        p.z += (q.z - p.z) * 0.025;
      }
    }
  }

  return out;
}

/** 7. Helix: Chronological DNA Double Helix */
function layoutDNAHelix(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const totalHeight = Math.min(150, Math.max(70, sorted.length * 0.45));
  const radius = 24;

  sorted.forEach((node, idx) => {
    const t = idx / Math.max(1, sorted.length - 1);
    const strand = idx % 2 === 0 ? 0 : Math.PI;
    const turns = Math.max(3, sorted.length / 32);
    const angle = t * Math.PI * 2 * turns + strand;
    const y = (t - 0.5) * totalHeight;
    const r = node.type === 'moc' || node.type === 'project' ? radius * 0.65 : radius;
    out.set(node.id, new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
  });
  return out;
}

/** 8. Tree: 3D Hierarchy Pyramid */
function layoutHierarchyTree(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const tiers: Record<number, MemoryNode[]> = { 0: [], 1: [], 2: [], 3: [] };
  for (const n of nodes) {
    if (n.type === 'moc') tiers[0].push(n);
    else if (n.type === 'project' || n.type === 'agent') tiers[1].push(n);
    else if (n.type === 'prd' || n.type === 'concept') tiers[2].push(n);
    else tiers[3].push(n);
  }

  const tierCfg = [
    { y: 42, r: 9 },
    { y: 16, r: 28 },
    { y: -12, r: 44 },
    { y: -38, r: 64 },
  ];

  for (let tier = 0; tier < 4; tier++) {
    const list = tiers[tier];
    const cfg = tierCfg[tier];
    list.forEach((node, i) => {
      const ring = Math.floor(i / 48);
      const countInRing = Math.min(48, list.length - ring * 48);
      const posInRing = i % 48;
      const angle = (posInRing / Math.max(1, countInRing)) * Math.PI * 2 + ring * 0.3;
      const r = cfg.r + ring * 13;
      const y = cfg.y - ring * 6;
      out.set(node.id, new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    });
  }
  return out;
}

/** 8. Orrery: Planetary System (MOCs at sun core, Projects on concentric orbits, Logs orbiting their Project planet) */
function layoutOrrery(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const mocs = nodes.filter((n) => n.type === 'moc');
  const projects = nodes
    .filter((n) => n.type === 'project')
    .sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));

  // Sun core: MOCs
  mocs.forEach((n, i) => {
    const a = i * 2.39996;
    const r = i === 0 ? 0 : 4.5 + i * 1.4;
    out.set(n.id, new THREE.Vector3(Math.cos(a) * r, (hashString(n.id) - 0.5) * 3, Math.sin(a) * r));
  });

  // Planets: Projects on concentric tilted orbital rings
  const planetPos = new Map<string, THREE.Vector3>();
  projects.forEach((p, idx) => {
    const ring = Math.floor(idx / 9);
    const orbitR = 24 + ring * 19 + (idx % 3) * 2.8;
    const angle = (idx * 2.39996) % (Math.PI * 2);
    const incl = (hashString(p.id + ':inc') - 0.5) * 0.24;
    const x = Math.cos(angle) * orbitR;
    const z = Math.sin(angle) * orbitR;
    const y = Math.sin(angle) * orbitR * incl;
    const vec = new THREE.Vector3(x, y, z);
    out.set(p.id, vec);
    if (p.project) planetPos.set(p.project, vec);
  });

  // Moons: Logs & PRDs orbit their parent project planet; remaining nodes form outer asteroid belt
  const moonCounts = new Map<string, number>();
  for (const n of nodes) {
    if (out.has(n.id)) continue;
    const parent = n.project ? planetPos.get(n.project) : undefined;
    if (parent) {
      const mIdx = moonCounts.get(n.project) || 0;
      moonCounts.set(n.project, mIdx + 1);
      const moonR = 4.5 + (mIdx % 4) * 1.9 + Math.floor(mIdx / 10) * 2.2;
      const ang = mIdx * 1.61803 * Math.PI * 2;
      const my = (hashString(n.id + ':my') - 0.5) * 3.8;
      out.set(n.id, new THREE.Vector3(parent.x + Math.cos(ang) * moonR, parent.y + my, parent.z + Math.sin(ang) * moonR));
    } else {
      const beltR = 88 + hashString(n.id + ':br') * 24;
      const ang = hashString(n.id + ':ba') * Math.PI * 2;
      const by = (hashString(n.id + ':by') - 0.5) * 9;
      out.set(n.id, new THREE.Vector3(Math.cos(ang) * beltR, by, Math.sin(ang) * beltR));
    }
  }
  return out;
}

/** 9. Pulsar: Dense Rotating Core + Equatorial Disk + Twin Bipolar Relativistic Jets */
function layoutPulsar(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort((a, b) => (b.inDegree + b.outDegree) - (a.inDegree + a.outDegree));

  sorted.forEach((node, idx) => {
    if (node.type === 'moc' || idx < 6) {
      const dir = seededUnitVec(node.id);
      const r = 3 + hashString(node.id + ':cr') * 6;
      out.set(node.id, dir.multiplyScalar(r));
      return;
    }
    if (node.type === 'project' || node.type === 'prd') {
      // Equatorial accretion ring
      const r = 18 + hashString(node.id + ':er') * 38;
      const ang = hashString(node.id + ':ea') * Math.PI * 2;
      const y = (hashString(node.id + ':ey') - 0.5) * 4.5;
      out.set(node.id, new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
      return;
    }
    // Bipolar relativistic jets shooting upward (+Y) and downward (-Y) with slight magnetic twist
    const pole = idx % 2 === 0 ? 1 : -1;
    const t = Math.pow(hashString(node.id + ':jt'), 0.85);
    const y = pole * (12 + t * 88);
    const coneR = 2.2 + t * 15 * (0.4 + 0.6 * hashString(node.id + ':jr'));
    const ang = t * 8.5 + hashString(node.id + ':ja') * Math.PI * 2;
    out.set(node.id, new THREE.Vector3(Math.cos(ang) * coneR, y, Math.sin(ang) * coneR));
  });
  return out;
}

/** 10. Cosmic Web: Large-Scale Universe Filaments & Supercluster Knots */
function layoutCosmicWeb(nodes: MemoryNode[], edges: MemoryEdge[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  // Create 8 major supercluster knots around cosmic voids
  const knotCount = 8;
  const knots: THREE.Vector3[] = [];
  for (let k = 0; k < knotCount; k++) {
    const phi = Math.acos(1 - (2 * (k + 0.5)) / knotCount);
    const theta = Math.PI * (1 + Math.sqrt(5)) * k;
    const r = 56 + (k % 2) * 16;
    knots.push(new THREE.Vector3(Math.sin(phi) * Math.cos(theta) * r, Math.cos(phi) * r * 0.78, Math.sin(phi) * Math.sin(theta) * r));
  }

  // Assign each project to a knot, place logs along curved filaments between adjacent knots
  const projectKnot = new Map<string, number>();
  nodes.forEach((node, idx) => {
    const key = node.project || node.type || node.id;
    if (!projectKnot.has(key)) {
      projectKnot.set(key, Math.floor(hashString(key) * knotCount) % knotCount);
    }
    const kA = projectKnot.get(key)!;
    const kB = (kA + 1 + (idx % 2)) % knotCount;

    if (node.type === 'moc') {
      const dir = seededUnitVec(node.id);
      out.set(node.id, dir.multiplyScalar(8 + hashString(node.id) * 6));
      return;
    }
    if (node.type === 'project') {
      const dir = seededUnitVec(node.id);
      out.set(node.id, knots[kA].clone().addScaledVector(dir, 5 + hashString(node.id + ':kr') * 9));
      return;
    }

    // Place along filament bridge between knot kA and knot kB
    const t = hashString(node.id + ':ft');
    const a = knots[kA];
    const b = knots[kB];
    const mid = new THREE.Vector3().lerpVectors(a, b, t);
    const sag = Math.sin(t * Math.PI) * 12;
    const jitter = seededUnitVec(node.id + ':fj').multiplyScalar(3.5 + hashString(node.id + ':fs') * 5.5);
    mid.y += (kA % 2 === 0 ? sag : -sag) * 0.45;
    out.set(node.id, mid.add(jitter));
  });
  void edges;
  return out;
}

/** 11. Supernova Remnant: Expanding Chronological Filamentary Shockwave Shells */
function layoutSupernova(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  sorted.forEach((node, i) => {
    const t = i / Math.max(1, sorted.length - 1); // 0 = newest (inner), 1 = oldest (outer shockwave)
    const shell = Math.floor(t * 4);
    const baseR = 14 + shell * 18 + (t * 4 - shell) * 12;
    const y = 1 - (i / Math.max(1, sorted.length - 1)) * 2;
    const ringR = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = goldenAngle * i + shell * 0.6;
    // Filamentary shockwave ripple
    const ripple = 1 + 0.14 * Math.sin(theta * 5) * Math.cos(y * 6);
    out.set(
      node.id,
      new THREE.Vector3(
        Math.cos(theta) * ringR * baseR * ripple,
        y * baseR * ripple,
        Math.sin(theta) * ringR * baseR * ripple
      )
    );
  });
  return out;
}

/** 12. Binary Star: Twin Gravity Wells (Projects/MOCs/PRDs vs Logs/Notes) with Roche-Lobe Bridge */
function layoutBinaryStar(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const leftCenter = new THREE.Vector3(-42, 0, 0);
  const rightCenter = new THREE.Vector3(42, 0, 0);

  nodes.forEach((node) => {
    // Bridge nodes (MOCs & PRDs) form the luminous Roche-lobe stream between the twin stars
    if (node.type === 'moc' || node.type === 'prd') {
      const t = (hashString(node.id + ':bt') - 0.5) * 2; // -1..1
      const x = t * 34;
      const pinch = 3.5 + Math.abs(t) * 11;
      const ang = hashString(node.id + ':ba') * Math.PI * 2;
      out.set(node.id, new THREE.Vector3(x, Math.cos(ang) * pinch, Math.sin(ang) * pinch));
      return;
    }

    const isStarA = node.type === 'project' || node.type === 'agent' || node.type === 'concept';
    const center = isStarA ? leftCenter : rightCenter;
    const dir = seededUnitVec(node.id + ':bin');
    const r = (isStarA ? 10 : 14) + Math.pow(hashString(node.id + ':br'), 0.7) * (isStarA ? 24 : 30);
    // Elongate slightly toward the partner star (tidal bulge)
    const vec = new THREE.Vector3(
      center.x + dir.x * r * 1.15,
      center.y + dir.y * r * 0.85,
      center.z + dir.z * r * 0.85
    );
    out.set(node.id, vec);
  });
  return out;
}

/** 13. Magnetic Torus: 3D Toroidal Field Lines */
function layoutMagneticTorus(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort((a, b) => (a.project + a.type).localeCompare(b.project + b.type));
  const R = 48; // major radius
  const rTube = 20; // minor tube radius

  sorted.forEach((node, i) => {
    const t = i / Math.max(1, sorted.length - 1);
    const u = t * Math.PI * 2 * 6; // loops around the torus
    const v = (i * 2.39996) % (Math.PI * 2); // cross-section angle
    const localR = node.type === 'moc' || node.type === 'project' ? rTube * 0.65 : rTube * (0.85 + 0.25 * hashString(node.id));
    const x = (R + localR * Math.cos(v)) * Math.cos(u);
    const z = (R + localR * Math.cos(v)) * Math.sin(u);
    const y = localR * Math.sin(v);
    out.set(node.id, new THREE.Vector3(x, y, z));
  });
  return out;
}

/** 14. Quantum Lattice: 3D Crystal Matrix Grouped by Project */
function layoutQuantumLattice(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort((a, b) => (a.project + a.type + a.id).localeCompare(b.project + b.type + b.id));
  const side = Math.max(3, Math.ceil(Math.cbrt(sorted.length)));
  const spacing = 13.5;
  const half = ((side - 1) * spacing) / 2;

  sorted.forEach((node, idx) => {
    const ix = idx % side;
    const iy = Math.floor(idx / side) % side;
    const iz = Math.floor(idx / (side * side));
    out.set(
      node.id,
      new THREE.Vector3(ix * spacing - half, iy * spacing - half, iz * spacing - half)
    );
  });
  return out;
}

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
    case 'blackhole':
      raw = layoutBlackHole(nodes);
      break;
    case 'galaxy':
      raw = layoutGalaxy(nodes);
      break;
    case 'nebula':
      raw = layoutNebulaBrain(nodes);
      break;
    case 'aicore':
      raw = layoutAICore(nodes);
      break;
    case 'anatomy':
      raw = layoutAnatomy(nodes);
      break;
    case 'matrix':
      raw = layoutMatrix(nodes);
      break;
    case 'normal':
      raw = layoutForce3D(nodes, edges);
      break;
    case 'sphere':
      raw = layoutSphere(nodes);
      break;
    case 'space':
      raw = layoutSpaceConstellations(nodes);
      break;
    case 'brain':
      raw = layoutBrainCortex(nodes);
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
function layoutBrainCortex(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  nodes.forEach((node, i) => {
    const hemi = (Math.floor(hashString(node.project || node.id) * 100) + i) % 2 === 0 ? 1 : -1;
    const u = hashString(node.id + ':bu');
    const v = hashString(node.id + ':bv');
    const theta = u * Math.PI * 2;
    const phi = Math.acos(Math.max(-1, Math.min(1, 2 * v - 1)));

    const isCore = node.type === 'moc' || node.type === 'project';
    const shell = isCore ? 0.42 + hashString(node.id + ':s') * 0.26 : 0.78 + hashString(node.id + ':s') * 0.22;

    let x = Math.abs(Math.sin(phi) * Math.cos(theta)) * 28 * shell + 3.8;
    let y = Math.cos(phi) * 26 * shell;
    let z = Math.sin(phi) * Math.sin(theta) * 42 * shell;

    const fold = 1 + 0.08 * Math.sin(z * 0.25) * Math.cos(y * 0.28);
    x *= fold;
    y *= fold;

    if (y < -4) {
      x += 3.5 * shell;
      y *= 0.82;
    }

    out.set(node.id, new THREE.Vector3(x * hemi, y + 2, z));
  });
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

/** 15. Black Hole (Gargantua): Accretion Disk + Relativistic Polar Jet + Orbital Halo */
function layoutBlackHole(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort(
    (a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree)
  );

  sorted.forEach((node, idx) => {
    const h1 = hashString(node.id + ':bh1');
    const h2 = hashString(node.id + ':bh2');
    const h3 = hashString(node.id + ':bh3');

    // ~36% form the vertical polar relativistic jet stream (iconic Gargantua beam)
    if (h1 < 0.36) {
      const sign = h2 < 0.5 ? 1 : -1;
      const distY = 18 + Math.pow(h3, 0.85) * 92;
      const spread = 2.8 + (distY / 92) * 14.5;
      const ang = hashString(node.id + ':bha') * Math.PI * 2;
      const rad = Math.pow(hashString(node.id + ':bhr'), 0.65) * spread;
      out.set(
        node.id,
        new THREE.Vector3(Math.cos(ang) * rad, sign * distY, Math.sin(ang) * rad)
      );
      return;
    }

    // ~48% form the glowing equatorial accretion disk
    if (h1 < 0.84) {
      const ringT = Math.pow(h2, 1.35);
      const radius = 20 + ringT * 82;
      const angle = idx * 0.53 + h3 * Math.PI * 2;
      const thickness = (1.2 + ringT * 3.4) * (h3 - 0.5) * 2;
      out.set(
        node.id,
        new THREE.Vector3(Math.cos(angle) * radius, thickness, Math.sin(angle) * radius)
      );
      return;
    }

    // ~16% form inclined gravitational-lensing orbital arcs around the horizon
    const orbitR = 32 + h2 * 56;
    const theta = h3 * Math.PI * 2;
    const tilt = 0.65 + hashString(node.id + ':bht') * 0.65;
    const x = Math.cos(theta) * orbitR;
    const y = Math.sin(theta) * orbitR * Math.sin(tilt);
    const z = Math.sin(theta) * orbitR * Math.cos(tilt);
    out.set(node.id, new THREE.Vector3(x, y, z));
  });

  return out;
}

/** 16. Nebula Brain: Luminous Multi-Colored Folder/Project Clusters */
function layoutNebulaBrain(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const groups = new Map<string, MemoryNode[]>();

  for (const n of nodes) {
    const folder = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
    const arr = groups.get(folder) || [];
    arr.push(n);
    groups.set(folder, arr);
  }

  const groupEntries = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  const totalGroups = Math.max(1, groupEntries.length);

  groupEntries.forEach(([groupName, members], gIdx) => {
    let center: THREE.Vector3;
    if (gIdx === 0) {
      center = new THREE.Vector3(0, 2, 0);
    } else {
      const goldenAngle = gIdx * 2.3999632;
      const ringR = 26 + Math.sqrt(gIdx / totalGroups) * 58;
      const yOff = (hashString(groupName + ':ny') - 0.5) * 46;
      center = new THREE.Vector3(
        Math.cos(goldenAngle) * ringR * 1.18,
        yOff,
        Math.sin(goldenAngle) * ringR * 0.88
      );
    }

    const clusterR = Math.min(22, 8 + Math.cbrt(members.length) * 3.8);
    members.forEach((node) => {
      const dir = seededUnitVec(node.id + ':neb');
      const r = Math.pow(hashString(node.id + ':nr'), 1.55) * clusterR;
      out.set(
        node.id,
        new THREE.Vector3(
          center.x + dir.x * r,
          center.y + dir.y * r * 0.85,
          center.z + dir.z * r
        )
      );
    });
  });

  return out;
}

/** 17. AI Core: Dense Geodesic Central Neural Sphere */
function layoutAICore(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const n = Math.max(1, nodes.length);
  const goldenRatio = (1 + Math.sqrt(5)) / 2;
  const baseRadius = 36;

  const sorted = [...nodes].sort(
    (a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree)
  );

  sorted.forEach((node, i) => {
    const theta = (2 * Math.PI * i) / goldenRatio;
    const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
    // Slight concentric shell thickness for depth
    const shell = i < Math.min(24, n * 0.1) ? 1.03 : 0.88 + hashString(node.id + ':aic') * 0.14;
    const r = baseRadius * shell;
    out.set(
      node.id,
      new THREE.Vector3(
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi),
        r * Math.sin(phi) * Math.sin(theta)
      )
    );
  });

  return out;
}

/** 18. Anatomy: 3D Dual-Hemisphere Brain + Cerebellum + Spinal Cord & Nerve Roots */
function layoutAnatomy(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const sorted = [...nodes].sort((a, b) => a.id.localeCompare(b.id));
  const total = Math.max(1, sorted.length);

  sorted.forEach((node, idx) => {
    const t = idx / total;
    const h1 = hashString(node.id + ':an1');
    const h2 = hashString(node.id + ':an2');
    const h3 = hashString(node.id + ':an3');

    // 64% Cerebral Cortex (Left & Right Hemispheres with sulci folds)
    if (t < 0.64) {
      const side = idx % 2 === 0 ? -1 : 1;
      const u = h1 * Math.PI * 2;
      const v = Math.acos(2 * h2 - 1);
      const shell = 0.76 + Math.pow(h3, 0.45) * 0.28;
      // Organic cortical fold modulation
      const fold = 1 + 0.08 * Math.sin(u * 5) * Math.cos(v * 6);
      const rx = 17.5 * shell * fold;
      const ry = 20.5 * shell * fold;
      const rz = 26.5 * shell * fold;

      let x = side * (3.2 + Math.abs(Math.sin(v) * Math.cos(u)) * rx);
      let y = 30 + Math.cos(v) * ry;
      let z = Math.sin(v) * Math.sin(u) * rz;
      // Taper slightly at frontal pole (+z) and flatten base
      if (y < 18) y = 18 + (y - 18) * 0.55;
      if (z > 8) x *= 0.88;
      out.set(node.id, new THREE.Vector3(x, y, z));
      return;
    }

    // 14% Cerebellum (posterior inferior twin lobes)
    if (t < 0.78) {
      const side = idx % 2 === 0 ? -1 : 1;
      const dir = seededUnitVec(node.id + ':cer');
      const r = 4.5 + Math.pow(h1, 0.55) * 7.5;
      out.set(
        node.id,
        new THREE.Vector3(
          side * (5.5 + Math.abs(dir.x) * r * 0.85),
          11 + dir.y * r * 0.65,
          -14 + dir.z * r * 0.75
        )
      );
      return;
    }

    // 14% Brainstem & Spinal Cord (graceful S-curve vertical column)
    if (t < 0.92) {
      const spineT = (t - 0.78) / 0.14; // 0 (pons) -> 1 (lumbar end)
      const y = 14 - spineT * 78;
      const zCurve = Math.sin(spineT * Math.PI * 1.65) * 4.2 - 3.5;
      const radius = (1 - spineT * 0.45) * (2.6 + h1 * 1.4);
      const ang = h2 * Math.PI * 2;
      out.set(
        node.id,
        new THREE.Vector3(Math.cos(ang) * radius, y, zCurve + Math.sin(ang) * radius)
      );
      return;
    }

    // 8% Bilateral Spinal Nerve Roots branching outward
    const rootT = (t - 0.92) / 0.08;
    const pairIdx = Math.floor(rootT * 10);
    const side = idx % 2 === 0 ? -1 : 1;
    const baseY = 2 - pairIdx * 5.6;
    const along = 0.2 + h1 * 0.8;
    const x = side * (3.2 + along * 18.5);
    const y = baseY - along * 7.5;
    const z = Math.sin((pairIdx / 10) * Math.PI * 1.65) * 4.2 - 3.5 + (h2 - 0.5) * 4.5;
    out.set(node.id, new THREE.Vector3(x, y, z));
  });

  return out;
}

/** 19. Matrix: Structured Folder-by-Node Matrix Grid */
function layoutMatrix(nodes: MemoryNode[]): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  const groups = new Map<string, MemoryNode[]>();

  for (const n of nodes) {
    const folder = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
    const arr = groups.get(folder) || [];
    arr.push(n);
    groups.set(folder, arr);
  }

  const rows = Array.from(groups.entries()).sort((a, b) => b[1].length - a[1].length);
  const maxCols = 22;
  const colSpacing = 7.4;
  const rowSpacing = 8.4;
  const startY = ((rows.length - 1) * rowSpacing) / 2;

  rows.forEach(([, members], rIdx) => {
    const sortedMembers = [...members].sort(
      (a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree)
    );
    const rowY = startY - rIdx * rowSpacing;
    sortedMembers.forEach((node, cIdx) => {
      const col = cIdx % maxCols;
      const depthLayer = Math.floor(cIdx / maxCols);
      const x = -((Math.min(maxCols, sortedMembers.length) - 1) * colSpacing) / 2 + col * colSpacing;
      const z = -depthLayer * 6.5;
      out.set(node.id, new THREE.Vector3(x, rowY, z));
    });
  });

  return out;
}

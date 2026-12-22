import * as THREE from 'three';
import type { GraphStyle, MemoryEdge, MemoryNode } from '../types';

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
  edges: MemoryEdge[],
  focusNodeId: string | null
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
    case 'blackhole':
      raw = layoutBlackhole(nodes, edges, focusNodeId);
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

/** 3. Blackhole: Event Horizon & Relativistic Accretion Disk */
function layoutBlackhole(
  nodes: MemoryNode[],
  edges: MemoryEdge[],
  focusNodeId: string | null
): Map<string, THREE.Vector3> {
  const out = new Map<string, THREE.Vector3>();
  let centerId = focusNodeId;
  if (!centerId || !nodes.some((n) => n.id === centerId)) {
    const active = nodes.find((n) => n.id === 'Active_Context' || n.type === 'moc');
    centerId = active ? active.id : nodes[0].id;
  }

  const adj = new Map<string, string[]>();
  for (const e of edges) {
    if (!adj.has(e.source)) adj.set(e.source, []);
    if (!adj.has(e.target)) adj.set(e.target, []);
    adj.get(e.source)!.push(e.target);
    adj.get(e.target)!.push(e.source);
  }
  const dist = new Map<string, number>([[centerId, 0]]);
  const q = [centerId];
  while (q.length > 0) {
    const cur = q.shift()!;
    const d = dist.get(cur)!;
    for (const nb of adj.get(cur) || []) {
      if (!dist.has(nb)) {
        dist.set(nb, d + 1);
        q.push(nb);
      }
    }
  }

  const tilt = 0.28;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  nodes.forEach((node, idx) => {
    if (node.id === centerId) {
      out.set(node.id, new THREE.Vector3(0, 0, 0));
      return;
    }
    const hop = dist.get(node.id) ?? 4;
    const baseR = 20 + Math.min(hop, 5) * 13 + hashString(node.id + ':r') * 11;
    const angle = hashString(node.id + ':ang') * Math.PI * 2 + idx * 0.13;
    const funnelY = -12 / (baseR * 0.12) + (hashString(node.id + ':h') - 0.5) * (2.2 + hop * 1.0);
    const x0 = Math.cos(angle) * baseR;
    const z0 = Math.sin(angle) * baseR;
    const y1 = funnelY * cosT - z0 * sinT;
    const z1 = funnelY * sinT + z0 * cosT;
    out.set(node.id, new THREE.Vector3(x0, y1, z1));
  });
  return out;
}

/** 4. Sphere: Fibonacci Celestial Globe */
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

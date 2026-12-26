import React, { useMemo, useRef, useState } from 'react';
import { ChevronUp, X } from 'lucide-react';
import type { GraphStyle } from '../types';

export interface TopologyItem {
  id: GraphStyle;
  label: string;
  hudTag: string;
  category: 'cosmic' | 'geometric';
  icon: React.ReactNode;
}

interface TopologyShelfProps {
  activeStyle: GraphStyle;
  activePreset: TopologyItem;
  cosmicItems: TopologyItem[];
  geometricItems: TopologyItem[];
  open: boolean;
  onToggleOpen: () => void;
  onClose: () => void;
  onSelectStyle: (s: GraphStyle) => void;
  leftHudOffset: number;
  rightHudOffset: string;
}

export const TopologyShelf: React.FC<TopologyShelfProps> = React.memo(({
  activeStyle,
  activePreset,
  cosmicItems,
  geometricItems,
  open,
  onToggleOpen,
  onClose,
  onSelectStyle,
  leftHudOffset,
  rightHudOffset,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const geometricRef = useRef<HTMLDivElement | null>(null);
  const [visibleSection, setVisibleSection] = useState<'cosmic' | 'geometric'>('cosmic');

  const scrollToSection = (section: 'cosmic' | 'geometric') => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (section === 'cosmic') {
      scroller.scrollTo({ left: 0, behavior: 'smooth' });
      setVisibleSection('cosmic');
      return;
    }
    const geoEl = geometricRef.current;
    if (geoEl) {
      const targetLeft = Math.max(0, geoEl.offsetLeft - 10);
      scroller.scrollTo({ left: targetLeft, behavior: 'smooth' });
      setVisibleSection('geometric');
    }
  };

  const handleScroll = () => {
    const scroller = scrollRef.current;
    const geoEl = geometricRef.current;
    if (!scroller || !geoEl) return;
    const threshold = geoEl.offsetLeft - scroller.clientWidth * 0.35;
    const next = scroller.scrollLeft >= Math.max(40, threshold) ? 'geometric' : 'cosmic';
    if (next !== visibleSection) setVisibleSection(next);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault();
      scroller.scrollLeft += e.deltaY;
    }
  };

  return (
    <>
      {/* Single Bottom-Left Trigger Button */}
      <div
        style={{ left: `${leftHudOffset + 12}px` }}
        className={`absolute bottom-3 z-20 transition-[left,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'opacity-0 translate-y-2 pointer-events-none' : 'opacity-100 translate-y-0 pointer-events-auto'
        }`}
      >
        <button
          onClick={onToggleOpen}
          aria-expanded={open}
          title="Open 3D Topology Shapes"
          className="nv-panel h-9 px-3.5 rounded-full border border-white/[0.14] hover:border-white/28 text-xs font-medium text-zinc-100 flex items-center gap-2 transition duration-150 ease-out active:scale-[0.97] cursor-pointer"
        >
          <span className="text-zinc-300">{activePreset.icon}</span>
          <span>{activePreset.label}</span>
          <ChevronUp className="size-3.5 text-zinc-400" />
        </button>
      </div>

      {/* Bottom Slide-Up Topology Bar (GPU-Composited, Zero WebGL Resize) */}
      <div
        aria-hidden={!open}
        style={{ left: `${leftHudOffset + 12}px`, right: `calc(${rightHudOffset} + 12px)` }}
        className={`absolute bottom-3 z-30 transition-[left,right,transform,opacity] duration-220 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-6 opacity-0 pointer-events-none'
        }`}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="nv-panel rounded-xl border border-white/[0.12] shadow-2xl overflow-hidden bg-[#0c0e14]/95"
        >
          {/* Top Bar inside Drawer: Category Quick-Jump Controls */}
          <div className="px-3 py-2 border-b border-white/[0.07] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-semibold text-zinc-200 tracking-tight">Shapes</span>
              <div className="flex items-center rounded-lg bg-white/[0.04] border border-white/[0.08] p-0.5 text-[10.5px]">
                <button
                  onClick={() => scrollToSection('cosmic')}
                  className={`px-2.5 py-0.5 rounded-md transition cursor-pointer ${
                    visibleSection === 'cosmic'
                      ? 'bg-white/[0.12] text-zinc-100 border border-white/15 font-medium'
                      : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
                  }`}
                >
                  Cosmic
                </button>
                <button
                  onClick={() => scrollToSection('geometric')}
                  className={`px-2.5 py-0.5 rounded-md transition cursor-pointer ${
                    visibleSection === 'geometric'
                      ? 'bg-white/[0.12] text-zinc-100 border border-white/15 font-medium'
                      : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
                  }`}
                >
                  Geometric
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-zinc-500 hidden sm:inline">
                {activePreset.hudTag}
              </span>
              <button
                onClick={onClose}
                aria-label="Close shape selector"
                className="p-1 rounded-md text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.08] transition cursor-pointer"
                title="Close (Esc)"
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>

          {/* Unified Horizontal Scroll Strip: Antariksa -> Divider -> Geometri */}
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            onWheel={handleWheel}
            className="flex items-stretch gap-2 overflow-x-auto px-3 py-2.5 nv-scroll-isolated"
          >
            {/* Cosmic / Antariksa Group */}
            {cosmicItems.map((item) => (
              <TopologyCard
                key={item.id}
                item={item}
                active={activeStyle === item.id}
                onSelect={() => onSelectStyle(item.id)}
              />
            ))}

            {/* Seamless Section Divider between Cosmic & Geometric */}
            <div
              ref={geometricRef}
              className="shrink-0 flex flex-col items-center justify-center px-1.5 select-none"
            >
              <div className="w-px flex-1 bg-white/[0.1]" />
              <span className="py-1.5 text-[9px] font-mono uppercase tracking-wider text-zinc-500 [writing-mode:vertical-rl] rotate-180">
                Geometric
              </span>
              <div className="w-px flex-1 bg-white/[0.1]" />
            </div>

            {/* Geometric & Organic Group */}
            {geometricItems.map((item) => (
              <TopologyCard
                key={item.id}
                item={item}
                active={activeStyle === item.id}
                onSelect={() => onSelectStyle(item.id)}
              />
            ))}
          </div>
        </div>
      </div>
    </>
  );
});

const TopologyCard: React.FC<{
  item: TopologyItem;
  active: boolean;
  onSelect: () => void;
}> = React.memo(({ item, active, onSelect }) => (
  <button
    onClick={onSelect}
    className={`shrink-0 w-[124px] rounded-lg p-1.5 text-left transition duration-150 ease-out active:scale-[0.97] cursor-pointer border ${
      active
        ? 'bg-white/[0.1] border-white/35'
        : 'bg-[#080a10] border-white/[0.07] hover:bg-white/[0.05] hover:border-white/[0.18]'
    }`}
  >
    <div className="w-full h-[60px] rounded-md overflow-hidden bg-[#05070c] border border-white/[0.05] mb-1.5">
      <TopologyThumbnail shape={item.id} active={active} />
    </div>
    <div className="px-0.5 flex items-center justify-between gap-1">
      <span className={`text-[11px] font-medium truncate ${active ? 'text-white' : 'text-zinc-200'}`}>
        {item.label}
      </span>
    </div>
    <div className="px-0.5 text-[9px] font-mono text-zinc-500 truncate">{item.hudTag}</div>
  </button>
));

/* -------------------------------------------------------------------------- */
/* Crisp Deterministic SVG Thumbnails for All 14 Topologies (matching README) */
/* -------------------------------------------------------------------------- */

function hash01(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const TopologyThumbnail: React.FC<{ shape: GraphStyle; active: boolean }> = React.memo(({ shape, active }) => {
  const { dots, lines } = useMemo(() => {
    const pts: Array<{ x: number; y: number; r: number; col: string; op: number }> = [];
    const segs: Array<[number, number, number, number]> = [];
    const cx = 56;
    const cy = 30;
    const palette = ['#e86a4c', '#f59e56', '#fde68a', '#93c5fd', '#f8fafc'];
    const pickCol = (t: number) => palette[Math.min(4, Math.max(0, Math.floor(t * 4.99)))];

    if (shape === 'galaxy') {
      pts.push({ x: cx, y: cy, r: 2.6, col: '#f8fafc', op: 1 });
      for (let i = 0; i < 48; i++) {
        const arm = i % 4;
        const f = i / 48;
        const rad = 5 + f * 38;
        const ang = arm * (Math.PI / 2) + f * 3.1;
        pts.push({
          x: cx + Math.cos(ang) * rad * 1.12,
          y: cy + Math.sin(ang) * rad * 0.56,
          r: 0.9 + (1 - f) * 1.2,
          col: pickCol(1 - f),
          op: 0.85,
        });
      }
    } else if (shape === 'orrery') {
      pts.push({ x: cx, y: cy, r: 3.1, col: '#f8fafc', op: 1 });
      [14, 24, 34].forEach((rx, ri) => {
        const ry = rx * 0.54;
        for (let k = 0; k < 12; k++) {
          const a = (k / 12) * Math.PI * 2 + ri * 0.5;
          const x = cx + Math.cos(a) * rx;
          const y = cy + Math.sin(a) * ry;
          if (k % 4 === 0) {
            pts.push({ x, y, r: 2.0 - ri * 0.25, col: pickCol(0.85 - ri * 0.25), op: 0.95 });
          } else {
            pts.push({ x, y, r: 0.75, col: '#71717a', op: 0.45 });
          }
        }
      });
    } else if (shape === 'pulsar') {
      pts.push({ x: cx, y: cy, r: 2.8, col: '#f8fafc', op: 1 });
      segs.push([cx, cy - 26, cx, cy + 26]);
      for (let i = 0; i < 18; i++) {
        const s = i % 2 === 0 ? 1 : -1;
        const d = 4 + (i / 18) * 23;
        pts.push({
          x: cx + (hash01(i + 1) - 0.5) * (2 + d * 0.14),
          y: cy + s * d,
          r: 1.0,
          col: '#93c5fd',
          op: 0.9,
        });
      }
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        pts.push({
          x: cx + Math.cos(a) * 28,
          y: cy + Math.sin(a) * 8,
          r: 1.0,
          col: pickCol(0.45 + hash01(i + 30) * 0.35),
          op: 0.85,
        });
      }
    } else if (shape === 'cosmicweb') {
      const hubs = [
        [22, 16], [56, 14], [90, 20], [34, 44], [76, 46], [56, 32],
      ];
      const links = [[0,1],[1,2],[0,3],[1,5],[2,4],[3,5],[5,4],[3,4]];
      links.forEach(([a, b]) => {
        segs.push([hubs[a][0], hubs[a][1], hubs[b][0], hubs[b][1]]);
        for (let k = 1; k <= 3; k++) {
          const t = k / 4;
          pts.push({
            x: hubs[a][0] + (hubs[b][0] - hubs[a][0]) * t + (hash01(a * 7 + b * 3 + k) - 0.5) * 4,
            y: hubs[a][1] + (hubs[b][1] - hubs[a][1]) * t + (hash01(a * 5 + b * 9 + k) - 0.5) * 4,
            r: 0.9,
            col: pickCol(0.35 + t * 0.4),
            op: 0.78,
          });
        }
      });
      hubs.forEach(([x, y]) => pts.push({ x, y, r: 2.3, col: '#f8fafc', op: 0.95 }));
    } else if (shape === 'supernova') {
      pts.push({ x: cx, y: cy, r: 2.8, col: '#f8fafc', op: 1 });
      [11, 20, 29].forEach((rad, ri) => {
        const n = 10 + ri * 6;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + ri * 0.3;
          pts.push({
            x: cx + Math.cos(a) * rad * 1.25,
            y: cy + Math.sin(a) * rad * 0.82,
            r: 1.5 - ri * 0.25,
            col: pickCol(0.9 - ri * 0.35),
            op: 0.9 - ri * 0.12,
          });
        }
      });
    } else if (shape === 'binary') {
      const c1 = cx - 22;
      const c2 = cx + 22;
      pts.push({ x: c1, y: cy, r: 2.7, col: '#f8fafc', op: 1 });
      pts.push({ x: c2, y: cy, r: 2.4, col: '#93c5fd', op: 1 });
      segs.push([c1, cy, c2, cy]);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        pts.push({ x: c1 + Math.cos(a) * 14, y: cy + Math.sin(a) * 13, r: 1.0, col: '#fde68a', op: 0.85 });
        pts.push({ x: c2 + Math.cos(a) * 13, y: cy + Math.sin(a) * 12, r: 1.0, col: '#93c5fd', op: 0.85 });
      }
      for (let k = -2; k <= 2; k++) {
        pts.push({ x: cx + k * 5, y: cy + Math.sin(k) * 3, r: 1.0, col: '#f8fafc', op: 0.8 });
      }
    } else if (shape === 'space') {
      const stars: Array<[number, number]> = [];
      for (let i = 0; i < 26; i++) {
        const x = 14 + hash01(i * 3 + 1) * 84;
        const y = 8 + hash01(i * 3 + 2) * 44;
        stars.push([x, y]);
        pts.push({ x, y, r: 1.0 + hash01(i + 9) * 1.3, col: pickCol(hash01(i + 17)), op: 0.9 });
      }
      for (let i = 0; i < stars.length - 1; i += 2) {
        segs.push([stars[i][0], stars[i][1], stars[i + 1][0], stars[i + 1][1]]);
      }
    } else if (shape === 'normal') {
      const hubs: Array<[number, number]> = [[cx, cy], [cx - 24, cy - 10], [cx + 22, cy - 12], [cx - 18, cy + 14], [cx + 24, cy + 12]];
      hubs.forEach(([hx, hy], hi) => {
        pts.push({ x: hx, y: hy, r: hi === 0 ? 2.4 : 1.8, col: pickCol(1 - hi * 0.14), op: 0.95 });
        if (hi > 0) segs.push([cx, cy, hx, hy]);
        for (let k = 0; k < 5; k++) {
          const a = (k / 5) * Math.PI * 2 + hi;
          const x = hx + Math.cos(a) * 11;
          const y = hy + Math.sin(a) * 9;
          segs.push([hx, hy, x, y]);
          pts.push({ x, y, r: 1.0, col: pickCol(0.25 + k * 0.12), op: 0.85 });
        }
      });
    } else if (shape === 'sphere') {
      const n = 44;
      const ga = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < n; i++) {
        const y = 1 - (i / (n - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = ga * i;
        const x = Math.cos(theta) * rad;
        const z = Math.sin(theta) * rad;
        pts.push({
          x: cx + x * 23,
          y: cy + y * 22,
          r: 0.8 + (z + 1) * 0.55,
          col: pickCol((z + 1) * 0.5),
          op: 0.4 + (z + 1) * 0.3,
        });
      }
    } else if (shape === 'brain') {
      // Left & right cerebral hemispheres + corpus callosum bridge
      for (let hemi of [-1, 1]) {
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2;
          const ring = i % 2 === 0 ? 1 : 0.62;
          const x = cx + hemi * (14 + Math.cos(a) * 14 * ring);
          const y = cy + Math.sin(a) * 19 * ring;
          pts.push({ x, y, r: ring > 0.8 ? 1.15 : 1.5, col: pickCol(ring > 0.8 ? 0.55 : 0.85), op: 0.9 });
          if (i % 3 === 0) segs.push([cx + hemi * 12, cy, x, y]);
        }
      }
      segs.push([cx - 10, cy - 4, cx + 10, cy - 4]);
      segs.push([cx - 10, cy + 4, cx + 10, cy + 4]);
      pts.push({ x: cx, y: cy, r: 2.2, col: '#f8fafc', op: 1 });
    } else if (shape === 'helix') {
      for (let i = 0; i < 16; i++) {
        const t = i / 15;
        const x = 14 + t * 84;
        const y1 = cy + Math.sin(t * Math.PI * 3.2) * 17;
        const y2 = cy + Math.sin(t * Math.PI * 3.2 + Math.PI) * 17;
        segs.push([x, y1, x, y2]);
        pts.push({ x, y: y1, r: 1.4, col: '#93c5fd', op: 0.92 });
        pts.push({ x, y: y2, r: 1.4, col: '#fde68a', op: 0.92 });
      }
    } else if (shape === 'tree') {
      const tiers = [
        [[cx, 10]],
        [[cx - 24, 24], [cx, 24], [cx + 24, 24]],
        [[cx - 38, 40], [cx - 20, 40], [cx - 6, 40], [cx + 10, 40], [cx + 24, 40], [cx + 38, 40]],
        [[cx - 42, 52], [cx - 26, 52], [cx - 10, 52], [cx + 6, 52], [cx + 22, 52], [cx + 38, 52]],
      ];
      tiers[1].forEach(([x, y]) => segs.push([cx, 10, x, y]));
      tiers[2].forEach(([x, y], i) => {
        const p = tiers[1][Math.min(2, Math.floor(i / 2))];
        segs.push([p[0], p[1], x, y]);
      });
      tiers.forEach((row, ri) =>
        row.forEach(([x, y]) =>
          pts.push({ x, y, r: 2.3 - ri * 0.35, col: pickCol(1 - ri * 0.28), op: 0.95 })
        )
      );
    } else if (shape === 'torus') {
      for (let i = 0; i < 44; i++) {
        const u = (i / 44) * Math.PI * 2;
        const v = (i * 5) * 0.45;
        const R = 24;
        const r = 9;
        const x = cx + (R + r * Math.cos(v)) * Math.cos(u) * 1.15;
        const y = cy + (R + r * Math.cos(v)) * Math.sin(u) * 0.56 + r * Math.sin(v) * 0.45;
        pts.push({ x, y, r: 1.1, col: pickCol(0.35 + (Math.sin(v) + 1) * 0.3), op: 0.85 });
      }
    } else {
      // Lattice
      const xs = [26, 46, 66, 86];
      const ys = [12, 30, 48];
      for (let yi = 0; yi < ys.length; yi++) {
        segs.push([xs[0], ys[yi], xs[xs.length - 1], ys[yi]]);
      }
      for (let xi = 0; xi < xs.length; xi++) {
        segs.push([xs[xi], ys[0], xs[xi], ys[ys.length - 1]]);
      }
      xs.forEach((x, xi) =>
        ys.forEach((y, yi) =>
          pts.push({ x, y, r: 1.6, col: pickCol((xi + yi) / 5), op: 0.92 })
        )
      );
    }

    return { dots: pts, lines: segs };
  }, [shape]);

  return (
    <svg viewBox="0 0 112 60" className="w-full h-full block">
      {lines.map(([x1, y1, x2, y2], idx) => (
        <line
          key={idx}
          x1={x1}
          y1={y1}
          x2={x2}
          y2={y2}
          stroke={active ? '#94a3b8' : '#52525b'}
          strokeOpacity={active ? 0.48 : 0.32}
          strokeWidth={0.75}
        />
      ))}
      {dots.map((d, idx) => (
        <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={d.col} fillOpacity={d.op} />
      ))}
    </svg>
  );
});

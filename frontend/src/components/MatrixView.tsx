import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { MatrixForm, MemoryEdge, MemoryNode } from '../types';

interface MatrixViewProps {
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  leftOffset: number;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}

const ROW_PALETTE = [
  '#f472b6',
  '#fb7185',
  '#fbbf24',
  '#a3e635',
  '#34d399',
  '#22d3ee',
  '#60a5fa',
  '#818cf8',
  '#c084fc',
  '#e879f9',
  '#fb923c',
  '#2dd4bf',
];

export const MatrixView: React.FC<MatrixViewProps> = ({
  nodes,
  edges,
  leftOffset,
  selectedNodeId,
  onSelectNode,
}) => {
  const [form, setForm] = useState<MatrixForm>('spheres');
  const [showCounts, setShowCounts] = useState(true);
  const [showLinks, setShowLinks] = useState(true);
  const [hovered, setHovered] = useState<{ node: MemoryNode; x: number; y: number } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const rows = useMemo(() => {
    const groups = new Map<string, MemoryNode[]>();
    for (const n of nodes) {
      const key = n.project || (n.path.includes('/') ? n.path.split('/')[0] : 'Root');
      const arr = groups.get(key) || [];
      arr.push(n);
      groups.set(key, arr);
    }
    return Array.from(groups.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 18)
      .map(([name, members], idx) => ({
        name,
        color: ROW_PALETTE[idx % ROW_PALETTE.length],
        members: [...members]
          .sort((a, b) => b.inDegree + b.outDegree - (a.inDegree + a.outDegree))
          .slice(0, 24),
      }));
  }, [nodes]);

  const hitMapRef = useRef<{ node: MemoryNode; x: number; y: number; r: number }[]>([]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w < 10 || h < 10) return;

      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#030305';
      ctx.fillRect(0, 0, w, h);

      const padLeft = Math.max(leftOffset + 190, 220);
      const padRight = 36;
      const padTop = 64;
      const padBottom = 38;
      const usableW = Math.max(200, w - padLeft - padRight);
      const usableH = Math.max(200, h - padTop - padBottom);

      const rowCount = Math.max(1, rows.length);
      const maxCols = Math.max(8, ...rows.map((r) => r.members.length));
      const rowStep = usableH / rowCount;
      const colStep = usableW / maxCols;

      const posMap = new Map<string, { x: number; y: number; color: string; deg: number }>();
      const hits: { node: MemoryNode; x: number; y: number; r: number }[] = [];

      rows.forEach((row, rIdx) => {
        const y = padTop + rIdx * rowStep + rowStep * 0.5;

        // Row label on the left
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = row.color;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        const label = row.name.length > 20 ? row.name.slice(0, 19) + '...' : row.name;
        ctx.fillText(label, padLeft - 18, y);

        row.members.forEach((node, cIdx) => {
          const x = padLeft + cIdx * colStep + colStep * 0.5;
          const deg = node.inDegree + node.outDegree;
          posMap.set(node.id, { x, y, color: row.color, deg });
          hits.push({ node, x, y, r: Math.max(8, Math.min(16, colStep * 0.42)) });
        });
      });

      hitMapRef.current = hits;

      // Draw curved cross-row link arcs if enabled
      if (showLinks) {
        ctx.lineWidth = 0.85;
        let drawn = 0;
        for (const e of edges) {
          if (drawn > 650) break;
          const a = posMap.get(e.source);
          const b = posMap.get(e.target);
          if (!a || !b) continue;
          const isHot =
            hovered?.node.id === e.source ||
            hovered?.node.id === e.target ||
            selectedNodeId === e.source ||
            selectedNodeId === e.target;
          ctx.strokeStyle = isHot ? 'rgba(255,255,255,0.52)' : `${a.color}28`;
          ctx.beginPath();
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5 - Math.min(48, Math.abs(a.x - b.x) * 0.15 + 14);
          ctx.moveTo(a.x, a.y);
          ctx.quadraticCurveTo(mx, my, b.x, b.y);
          ctx.stroke();
          drawn++;
        }
      }

      // Draw nodes according to form
      rows.forEach((row) => {
        row.members.forEach((node) => {
          const p = posMap.get(node.id);
          if (!p) return;
          const isSelected = node.id === selectedNodeId || hovered?.node.id === node.id;
          const baseR = Math.min(
            Math.max(4.5, 4.5 + Math.log2(p.deg + 1) * 1.9),
            Math.min(rowStep, colStep) * 0.36
          );

          if (form === 'spheres') {
            const grad = ctx.createRadialGradient(
              p.x - baseR * 0.3,
              p.y - baseR * 0.3,
              baseR * 0.1,
              p.x,
              p.y,
              baseR * (isSelected ? 1.5 : 1.15)
            );
            grad.addColorStop(0, '#ffffff');
            grad.addColorStop(0.35, p.color);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, baseR * (isSelected ? 1.5 : 1.15), 0, Math.PI * 2);
            ctx.fill();
          } else if (form === 'grid') {
            const bw = Math.max(10, colStep * 0.72);
            const bh = Math.max(8, rowStep * 0.56);
            ctx.fillStyle = isSelected ? '#ffffff' : `${p.color}aa`;
            ctx.fillRect(p.x - bw / 2, p.y - bh / 2, bw, bh);
          } else {
            // Ribbon bars
            const rw = Math.max(6, colStep * 0.38);
            const rh = Math.max(10, Math.min(rowStep * 0.78, 8 + Math.log2(p.deg + 1) * 4));
            ctx.fillStyle = isSelected ? '#ffffff' : `${p.color}cc`;
            ctx.fillRect(p.x - rw / 2, p.y - rh / 2, rw, rh);
          }

          if (showCounts && colStep >= 24) {
            ctx.font = '9px ui-monospace, SFMono-Regular, Menlo, monospace';
            ctx.fillStyle = isSelected ? '#ffffff' : 'rgba(228,228,231,0.62)';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillText(String(p.deg), p.x, p.y - baseR - 3);
          }
        });
      });
    };

    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(container);
    return () => ro.disconnect();
  }, [rows, edges, form, showCounts, showLinks, hovered, selectedNodeId, leftOffset]);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    let found: { node: MemoryNode; x: number; y: number } | null = null;
    for (const h of hitMapRef.current) {
      const dx = x - h.x;
      const dy = y - h.y;
      if (dx * dx + dy * dy <= h.r * h.r) {
        found = { node: h.node, x, y };
        break;
      }
    }
    setHovered(found);
  };

  const handleClick = () => {
    if (hovered) onSelectNode(hovered.node.id);
  };

  return (
    <div ref={containerRef} className="relative w-full h-full bg-[#030305] overflow-hidden select-none">
      <canvas
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHovered(null)}
        onClick={handleClick}
        className="w-full h-full block cursor-pointer"
      />

      {/* Top-Left Matrix Controls Card (faithful to reference) */}
      <div
        style={{ left: `${leftOffset + 16}px` }}
        className="absolute top-3.5 z-20 w-52 rounded-xl bg-[#0a0b0f]/95 border border-white/[0.1] p-3 shadow-2xl space-y-2.5 transition-[left] duration-200"
      >
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-200 border-b border-white/[0.08] pb-2">
          <span>matrix</span>
          <span className="text-zinc-500">{rows.length} rows</span>
        </div>

        <div className="space-y-1">
          <div className="text-[9px] font-mono uppercase tracking-wider text-zinc-500">FORM</div>
          <div className="grid grid-cols-3 gap-1">
            {(['spheres', 'grid', 'ribbon'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setForm(f)}
                className={`py-1 rounded text-[10px] capitalize font-medium transition cursor-pointer ${
                  form === f
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'bg-white/[0.05] text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-zinc-300 pt-1">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showCounts}
              onChange={(e) => setShowCounts(e.target.checked)}
              className="accent-zinc-100"
            />
            <span>Counts</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showLinks}
              onChange={(e) => setShowLinks(e.target.checked)}
              className="accent-zinc-100"
            />
            <span>Links</span>
          </label>
        </div>

        <div className="text-[10px] font-mono text-zinc-500 pt-1 border-t border-white/[0.07]">
          {rows.length} rows · {nodes.length.toLocaleString()} nodes
        </div>
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          style={{
            left: `${Math.min(hovered.x + 14, (containerRef.current?.clientWidth || 800) - 240)}px`,
            top: `${Math.max(12, hovered.y - 44)}px`,
          }}
          className="pointer-events-none absolute z-30 w-56 rounded-lg bg-[#0d0e13] border border-white/15 px-3 py-2 shadow-xl"
        >
          <div className="text-xs font-semibold text-zinc-100 truncate">{hovered.node.title}</div>
          <div className="text-[10px] font-mono text-zinc-400 truncate mt-0.5">{hovered.node.path}</div>
          <div className="text-[10px] font-mono text-zinc-500 mt-1">
            {hovered.node.inDegree + hovered.node.outDegree} links · click to inspect
          </div>
        </div>
      )}
    </div>
  );
};

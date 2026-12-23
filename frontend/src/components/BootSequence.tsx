import React, { useEffect, useMemo, useState } from 'react';
import type { GraphData } from '../types';

interface BootSequenceProps {
  graph: GraphData;
  onComplete: () => void;
}

const TELEMETRY_KEYS = [
  { key: 'KERNEL', speed: 1.45, color: '#eab308' },
  { key: 'NOTE-INDEX', speed: 1.35, color: '#eab308' },
  { key: 'SYNAPSES', speed: 1.18, color: '#22c55e' },
  { key: 'WASM-SOLVER', speed: 1.08, color: '#22c55e' },
  { key: 'NEURON-SYNC', speed: 0.96, color: '#22c55e' },
  { key: 'GRAVITY', speed: 0.88, color: '#22c55e' },
];

export const BootSequence: React.FC<BootSequenceProps> = ({ graph, onComplete }) => {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = performance.now();
    const duration = 2200;
    let raf = 0;

    const tick = (now: number) => {
      const p = Math.min(100, ((now - start) / duration) * 100);
      setProgress(p);
      if (p < 100) {
        raf = requestAnimationFrame(tick);
      } else {
        setTimeout(onComplete, 260);
      }
    };
    raf = requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKey);
    };
  }, [onComplete]);

  const logLines = useMemo(() => {
    const projectNames = graph.projects.slice(0, 6).map((p) => p.name);
    const lines = [
      { tag: 'CMD', text: `> boot neurovault.kernel --mode=neural --wasm=ready` },
      { tag: 'OK', text: `Storage mounted: ${graph.vaultPath}` },
      { tag: 'OK', text: `Local graph index established (${graph.vaultName})` },
      { tag: 'OK', text: `${graph.nodes.length.toLocaleString()} memory nodes indexed` },
      { tag: 'OK', text: `${graph.edges.length.toLocaleString()} neural synapses linked` },
      { tag: 'WARN', text: `Gravity field calibrated — Gargantua horizon locked` },
      ...projectNames.map((name, i) => ({
        tag: 'OK',
        text: `Sector decrypted: ${String(i + 1).padStart(2, '0')} ${name}`,
      })),
    ];
    return lines;
  }, [graph]);

  const visibleLogs = Math.max(1, Math.floor((progress / 100) * logLines.length));
  const pctInt = Math.round(progress);
  const liveNodes = Math.round((progress / 100) * graph.nodes.length);
  const liveEdges = Math.round((progress / 100) * graph.edges.length);

  return (
    <div
      onClick={onComplete}
      className="fixed inset-0 z-50 bg-[#030504] text-emerald-100 font-mono select-none overflow-hidden flex flex-col justify-between p-5"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between text-[11px] tracking-widest text-emerald-300/70">
        <span>NEUROVAULT // NEURAL LINK</span>
        <span>T+{(progress * 0.022).toFixed(2)}s</span>
        <span className="flex items-center gap-1.5 text-emerald-400">
          <span className="size-1.5 rounded-full bg-emerald-400 animate-pulse" />
          SYNC
        </span>
      </div>

      {/* Center Orbital Radar + Right Telemetry */}
      <div className="relative flex-1 flex items-center justify-center">
        <svg viewBox="-220 -220 440 440" className="w-[340px] h-[340px] sm:w-[440px] sm:h-[440px] opacity-90">
          <defs>
            <radialGradient id="nvBootGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.22" />
              <stop offset="60%" stopColor="#10b981" stopOpacity="0.06" />
              <stop offset="100%" stopColor="#030504" stopOpacity="0" />
            </radialGradient>
          </defs>
          <circle cx="0" cy="0" r="190" fill="url(#nvBootGlow)" />
          <g transform={`rotate(${progress * 0.9})`}>
            <ellipse cx="0" cy="0" rx="165" ry="64" fill="none" stroke="#34d399" strokeOpacity="0.28" strokeWidth="1" />
            <circle cx="165" cy="0" r="3" fill="#6ee7b7" />
          </g>
          <g transform={`rotate(${-progress * 1.15 + 58})`}>
            <ellipse cx="0" cy="0" rx="145" ry="52" fill="none" stroke="#34d399" strokeOpacity="0.24" strokeWidth="1" />
            <circle cx="-145" cy="0" r="2.5" fill="#a7f3d0" />
          </g>
          <g transform={`rotate(${progress * 0.65 - 42})`}>
            <ellipse cx="0" cy="0" rx="115" ry="88" fill="none" stroke="#34d399" strokeOpacity="0.18" strokeWidth="1" strokeDasharray="4 6" />
            <circle cx="0" cy="88" r="2.5" fill="#fde047" />
          </g>
          <circle cx="0" cy="0" r="7" fill="#fef08a" opacity="0.95" />
          <circle cx="0" cy="0" r="18" fill="none" stroke="#fef08a" strokeOpacity="0.35" strokeWidth="1" />
        </svg>

        {/* Top-Right Telemetry Panel */}
        <div className="hidden md:flex flex-col gap-3 w-64 absolute right-2 top-6">
          <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
            <div className="size-10 rounded-full border border-emerald-400/40 flex items-center justify-center">
              <div className="size-2 rounded-full bg-emerald-300" />
            </div>
            <div className="text-right">
              <span className="text-3xl font-light text-zinc-100 tabular-nums">{pctInt}</span>
              <span className="text-xs text-emerald-400 ml-0.5">%</span>
            </div>
          </div>

          <div className="space-y-1.5">
            {TELEMETRY_KEYS.map((item) => {
              const val = Math.min(100, Math.round(progress * item.speed));
              const filled = Math.round((val / 100) * 14);
              return (
                <div key={item.key} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="text-emerald-200/70 w-24">{item.key}</span>
                  <div className="flex items-center gap-[2px]">
                    {Array.from({ length: 14 }).map((_, i) => (
                      <span
                        key={i}
                        className="w-1.5 h-2.5 rounded-[1px]"
                        style={{
                          backgroundColor: i < filled ? item.color : 'rgba(52,211,153,0.12)',
                        }}
                      />
                    ))}
                  </div>
                  <span className="w-8 text-right text-zinc-300 tabular-nums">{val}%</span>
                </div>
              );
            })}
          </div>

          <div className="pt-2 border-t border-emerald-500/20 text-[10px] space-y-1 text-emerald-200/70 tabular-nums">
            <div className="flex justify-between">
              <span>NODES</span>
              <span className="text-zinc-100">{liveNodes.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>LINKS</span>
              <span className="text-zinc-100">{liveEdges.toLocaleString()}</span>
            </div>
            <div className="flex justify-between">
              <span>PROJECTS</span>
              <span className="text-zinc-100">{graph.projects.length}</span>
            </div>
            <div className="flex justify-between">
              <span>STATUS</span>
              <span className="text-emerald-300">{pctInt >= 100 ? 'ONLINE' : 'LOADING'}</span>
            </div>
          </div>
        </div>

        {/* Bottom-Left Boot Console */}
        <div className="absolute left-2 bottom-4 max-w-lg space-y-0.5 text-[10.5px] leading-relaxed">
          {logLines.slice(0, visibleLogs).map((line, idx) => (
            <div key={idx} className="truncate">
              {line.tag === 'CMD' ? (
                <span className="text-zinc-400">{line.text}</span>
              ) : line.tag === 'WARN' ? (
                <span>
                  <span className="text-amber-400">[ !! ]</span>{' '}
                  <span className="text-amber-200/90">{line.text}</span>
                </span>
              ) : (
                <span>
                  <span className="text-emerald-400">[ OK ]</span>{' '}
                  <span className="text-emerald-100/85">{line.text}</span>
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Status Bar */}
      <div className="flex items-center justify-between text-[10px] tracking-widest text-emerald-300/60">
        <span>CALIBRATING NEURAL SPACE...</span>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className="px-2.5 py-1 rounded border border-emerald-400/30 text-emerald-200 hover:bg-emerald-400/10 cursor-pointer"
        >
          SKIP -&gt;
        </button>
      </div>
    </div>
  );
};

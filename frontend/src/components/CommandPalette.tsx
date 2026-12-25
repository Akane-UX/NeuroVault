import React, { useEffect, useMemo, useState } from 'react';
import { Command, X } from 'lucide-react';

export interface PaletteCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  commands: PaletteCommand[];
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  commands,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIdx(0);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return commands.slice(0, 24);
    return commands
      .filter((c) => {
        const hay = `${c.category} ${c.label} ${c.keywords || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 24);
  }, [commands, query]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(Math.max(0, filtered.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && filtered[selectedIdx]) {
      e.preventDefault();
      filtered[selectedIdx].run();
      onClose();
    }
  };

  return (
    <div
      onClick={onClose}
      aria-hidden={!open}
      className={`fixed inset-0 z-50 bg-black/65 flex items-start justify-center pt-16 p-4 transition-opacity duration-150 ease-out ${
        open ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`nv-panel rounded-xl w-full max-w-xl overflow-hidden border-white/15 shadow-2xl transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-[0.96] -translate-y-2'
        }`}
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-2.5">
          <Command className="size-4 text-zinc-400 shrink-0" />
          {open && (
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Run command, switch 3D topology, open canvas... (Ctrl+Shift+P)"
              className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              autoFocus
            />
          )}
          <button
            onClick={onClose}
            aria-label="Close command palette"
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No commands match &quot;{query.trim()}&quot;.
            </div>
          ) : (
            filtered.map((cmd, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={cmd.id}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    cmd.run();
                    onClose();
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition cursor-pointer ${
                    active ? 'bg-white/[0.1] text-zinc-100' : 'text-zinc-300 hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono uppercase text-zinc-500 w-18 shrink-0">
                      {cmd.category}
                    </span>
                    <span className="text-xs font-medium truncate">{cmd.label}</span>
                  </div>
                  {cmd.shortcut && (
                    <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400 font-mono shrink-0">
                      {cmd.shortcut}
                    </kbd>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

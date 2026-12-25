import React, { useEffect, useState } from 'react';
import { FileSearch, X } from 'lucide-react';
import { api } from '../api';
import { NODE_TYPE_COLORS, type SearchMatch } from '../types';

interface GlobalSearchModalProps {
  open: boolean;
  onClose: () => void;
  onSelectMatch: (match: SearchMatch) => void;
}

export const GlobalSearchModal: React.FC<GlobalSearchModalProps> = ({
  open,
  onClose,
  onSelectMatch,
}) => {
  const [query, setQuery] = useState('');
  const [matches, setMatches] = useState<SearchMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setMatches([]);
      setSelectedIdx(0);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 2) {
      setMatches([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const t = window.setTimeout(() => {
      api
        .searchContent(q, 60)
        .then((res) => {
          if (cancelled) return;
          setMatches(res.matches || []);
          setSelectedIdx(0);
        })
        .catch(() => {
          if (!cancelled) setMatches([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, query]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(Math.max(0, matches.length - 1), i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && matches[selectedIdx]) {
      e.preventDefault();
      onSelectMatch(matches[selectedIdx]);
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
        className={`nv-panel rounded-xl w-full max-w-2xl overflow-hidden border-white/15 shadow-2xl transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? 'opacity-100 scale-100 translate-y-0' : 'opacity-0 scale-[0.96] -translate-y-2'
        }`}
      >
        <div className="px-4 py-3 border-b border-white/[0.08] flex items-center gap-2.5">
          <FileSearch className="size-4 text-zinc-400 shrink-0" />
          {open && (
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search inside all Markdown & Canvas files... (Ctrl+Shift+F)"
              className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              autoFocus
            />
          )}
          <span className="text-[10px] font-mono text-zinc-500 shrink-0">
            {loading ? 'Searching...' : matches.length > 0 ? `${matches.length} hits` : 'Full-Text'}
          </span>
          <button
            onClick={onClose}
            aria-label="Close full-text search"
            className="text-zinc-400 hover:text-zinc-100 cursor-pointer"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {query.trim().length < 2 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              Type at least 2 characters to search across note contents and canvases.
            </div>
          ) : !loading && matches.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500">
              No content matches found for &quot;{query.trim()}&quot;.
            </div>
          ) : (
            matches.map((m, idx) => {
              const active = idx === selectedIdx;
              return (
                <button
                  key={`${m.path}:${m.line}:${idx}`}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => {
                    onSelectMatch(m);
                    onClose();
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg transition cursor-pointer ${
                    active ? 'bg-white/[0.1]' : 'hover:bg-white/[0.06]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs font-semibold text-zinc-100 truncate">{m.title}</span>
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0">L{m.line}</span>
                    </div>
                    <span
                      className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded shrink-0"
                      style={{
                        backgroundColor: `${NODE_TYPE_COLORS[m.type] || '#94a3b8'}22`,
                        color: NODE_TYPE_COLORS[m.type] || '#cbd5e1',
                      }}
                    >
                      {m.type}
                    </span>
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                    {highlightMatch(m.snippet, query.trim())}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

function highlightMatch(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const lower = text.toLowerCase();
  const qLower = query.toLowerCase();
  const idx = lower.indexOf(qLower);
  if (idx < 0) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-white/20 text-zinc-50 rounded px-0.5">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

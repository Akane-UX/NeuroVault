import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, FileCode2, Save, Columns2 } from 'lucide-react';
import type { MemoryNode } from '../types';

interface MarkdownEditorProps {
  notePath: string | null;
  content: string;
  allNodes: MemoryNode[];
  onChange: (val: string) => void;
  onSave: () => Promise<void>;
  onNavigateWikilink: (target: string) => void;
  dirty: boolean;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  notePath,
  content,
  allNodes,
  onChange,
  onSave,
  onNavigateWikilink,
  dirty,
}) => {
  const [mode, setMode] = useState<'split' | 'edit' | 'preview'>('split');
  const [saving, setSaving] = useState(false);
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [content, notePath]);

  const handleSave = async () => {
    if (!notePath) return;
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  const handleTextChange = (val: string) => {
    onChange(val);
    const el = textareaRef.current;
    if (!el) return;
    const before = val.slice(0, el.selectionStart);
    const m = before.match(/\[\[([^\[\]\n]*)$/);
    if (m) {
      setWikiQuery(m[1]);
    } else {
      setWikiQuery(null);
    }
  };

  const suggestions = useMemo(() => {
    if (wikiQuery === null) return [];
    const q = wikiQuery.toLowerCase();
    return allNodes
      .filter((n) => n.id.toLowerCase().includes(q) || n.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [wikiQuery, allNodes]);

  const insertWikilink = (nodeId: string) => {
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    const before = content.slice(0, pos);
    const after = content.slice(pos);
    const replaced = before.replace(/\[\[([^\[\]\n]*)$/, `[[${nodeId}]]`);
    onChange(replaced + after);
    setWikiQuery(null);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(replaced.length, replaced.length);
    }, 10);
  };

  if (!notePath) {
    return (
      <div className="h-full flex items-center justify-center text-slate-500 text-sm bg-[#080c16]">
        Select any node or file to inspect & edit Markdown.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#080c16] border-l border-slate-800/80">
      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-slate-800/80 flex items-center justify-between gap-2 bg-slate-950/60">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono text-slate-200 truncate">{notePath}</span>
          {dirty && <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" title="Unsaved changes" />}
        </div>

        <div className="flex items-center gap-1">
          <div className="flex rounded-lg bg-slate-900 p-0.5 border border-slate-800">
            <button
              onClick={() => setMode('edit')}
              className={`p-1 rounded text-xs cursor-pointer ${mode === 'edit' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'}`}
              title="Edit Only"
            >
              <FileCode2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setMode('split')}
              className={`p-1 rounded text-xs cursor-pointer ${mode === 'split' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'}`}
              title="Split View"
            >
              <Columns2 className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => setMode('preview')}
              className={`p-1 rounded text-xs cursor-pointer ${mode === 'preview' ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400'}`}
              title="Live Preview"
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            onClick={handleSave}
            disabled={saving}
            className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 text-xs flex items-center gap-1 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Editor + Preview */}
      <div className="flex-1 flex min-h-0 relative">
        {(mode === 'edit' || mode === 'split') && (
          <div className={`relative h-full ${mode === 'split' ? 'w-1/2 border-r border-slate-800/80' : 'w-full'}`}>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => handleTextChange(e.target.value)}
              spellCheck={false}
              className="w-full h-full resize-none bg-transparent p-4 text-xs leading-relaxed font-mono text-slate-200 focus:outline-none"
              placeholder="Write Obsidian-flavored Markdown with [[Wikilinks]]..."
            />

            {/* [[Wikilink]] Autocomplete Popover */}
            {suggestions.length > 0 && (
              <div className="absolute bottom-3 left-4 right-4 z-30 nv-glass rounded-xl p-1.5 shadow-2xl border-cyan-500/40 max-h-48 overflow-y-auto">
                <div className="text-[10px] uppercase tracking-wider text-cyan-400 px-2 py-0.5 font-semibold">
                  Insert [[Wikilink]]
                </div>
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => insertWikilink(s.id)}
                    className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-cyan-500/15 text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-slate-100 truncate">{s.title}</span>
                    <span className="text-[10px] font-mono text-slate-400 truncate">{s.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div className={`h-full overflow-y-auto p-4 text-xs leading-relaxed text-slate-200 space-y-2 ${mode === 'split' ? 'w-1/2' : 'w-full'}`}>
            {renderSimpleMarkdown(content, onNavigateWikilink)}
          </div>
        )}
      </div>
    </div>
  );
};

function renderSimpleMarkdown(md: string, onLink: (target: string) => void): React.ReactNode {
  const lines = md.split('\n');
  return lines.map((line, i) => {
    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="text-sm font-semibold text-cyan-300 pt-2">
          {renderInline(line.slice(4), onLink)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="text-base font-bold text-slate-100 pt-3 border-b border-slate-800 pb-1">
          {renderInline(line.slice(3), onLink)}
        </h2>
      );
    }
    if (line.startsWith('# ')) {
      return (
        <h1 key={i} className="text-lg font-bold text-white pb-1">
          {renderInline(line.slice(2), onLink)}
        </h1>
      );
    }
    if (line.startsWith('> ')) {
      return (
        <blockquote key={i} className="border-l-2 border-cyan-500/60 pl-3 py-0.5 text-slate-300 bg-cyan-950/20 rounded-r">
          {renderInline(line.slice(2), onLink)}
        </blockquote>
      );
    }
    if (/^\s*[-*]\s+\[[ xX]\]/.test(line)) {
      const checked = /\[[xX]\]/.test(line);
      const txt = line.replace(/^\s*[-*]\s+\[[ xX]\]\s*/, '');
      return (
        <div key={i} className="flex items-start gap-2 pl-1">
          <input type="checkbox" readOnly checked={checked} className="mt-0.5 accent-cyan-400" />
          <span className={checked ? 'line-through text-slate-500' : 'text-slate-200'}>
            {renderInline(txt, onLink)}
          </span>
        </div>
      );
    }
    if (/^\s*[-*]\s+/.test(line)) {
      return (
        <div key={i} className="flex items-start gap-2 pl-2">
          <span className="text-cyan-400">•</span>
          <span>{renderInline(line.replace(/^\s*[-*]\s+/, ''), onLink)}</span>
        </div>
      );
    }
    if (line.trim() === '---') {
      return <hr key={i} className="border-slate-800 my-2" />;
    }
    if (line.trim() === '') return <div key={i} className="h-1.5" />;
    return <p key={i}>{renderInline(line, onLink)}</p>;
  });
}

function renderInline(text: string, onLink: (target: string) => void): React.ReactNode {
  const parts = text.split(/(\[\[[^\[\]]+\]\]|`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[[') && part.endsWith(']]')) {
      const inner = part.slice(2, -2);
      const [target, alias] = inner.split('|');
      return (
        <button
          key={idx}
          onClick={() => onLink(target.trim())}
          className="text-cyan-300 hover:text-cyan-100 underline decoration-cyan-500/40 px-0.5 cursor-pointer"
        >
          {alias || target}
        </button>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={idx} className="px-1 py-0.5 rounded bg-slate-800/90 text-amber-300 font-mono text-[11px]">
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

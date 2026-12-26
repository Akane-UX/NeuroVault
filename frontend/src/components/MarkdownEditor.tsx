import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Eye, FileCode2, Maximize2, Save, X } from 'lucide-react';
import { MediaViewerModal } from './MediaViewerModal';
import { isImagePath, isVideoPath, resolveMediaUrl } from '../utils/media';
import type { MemoryNode } from '../types';

interface MarkdownEditorProps {
  notePath: string | null;
  initialContent: string;
  contentVersion: number;
  allNodes: MemoryNode[];
  onSave: (path: string, content: string) => Promise<void>;
  onNavigateWikilink: (target: string) => void;
  onClose?: () => void;
}

const PREVIEW_LINE_CAP = 320;

export const MarkdownEditor: React.FC<MarkdownEditorProps> = React.memo(({
  notePath,
  initialContent,
  contentVersion,
  allNodes,
  onSave,
  onNavigateWikilink,
  onClose,
}) => {
  // Local isolated editing state so typing NEVER re-renders App, Universe3D, or FileSidebar!
  const [content, setContent] = useState(initialContent);
  const [dirty, setDirty] = useState(false);
  const [mode, setMode] = useState<'split' | 'edit' | 'preview'>('edit');
  const [saving, setSaving] = useState(false);
  const [wikiQuery, setWikiQuery] = useState<string | null>(null);
  const [debouncedPreviewText, setDebouncedPreviewText] = useState(initialContent);
  const [showFullPreview, setShowFullPreview] = useState(false);
  const [lightboxMedia, setLightboxMedia] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const contentRef = useRef(content);
  contentRef.current = content;

  // Sync only when switching note or reloading from disk
  useEffect(() => {
    setContent(initialContent);
    setDebouncedPreviewText(initialContent);
    setDirty(false);
    setWikiQuery(null);
    setShowFullPreview(false);
  }, [notePath, contentVersion]);

  // Debounce preview parsing by 280ms so typing stays 0ms-latency even on 100KB+ notes
  useEffect(() => {
    if (mode === 'edit') return;
    const t = window.setTimeout(() => {
      setDebouncedPreviewText(content);
    }, 280);
    return () => window.clearTimeout(t);
  }, [content, mode]);

  const handleSave = async () => {
    if (!notePath || saving) return;
    setSaving(true);
    try {
      await onSave(notePath, contentRef.current);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [notePath, saving]);

  const handleTextChange = (val: string) => {
    setContent(val);
    if (!dirty) setDirty(true);
    const el = textareaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    // Only inspect the last 80 chars before cursor instead of slicing a 138KB string!
    const start = Math.max(0, pos - 80);
    const snippet = val.slice(start, pos);
    const m = snippet.match(/\[\[([^\[\]\n]*)$/);
    if (m) {
      setWikiQuery(m[1]);
    } else if (wikiQuery !== null) {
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
    setContent(replaced + after);
    setDirty(true);
    setWikiQuery(null);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(replaced.length, replaced.length);
    }, 10);
  };

  const previewResult = useMemo(() => {
    if (mode === 'edit') return { nodes: null, truncated: false, totalLines: 0 };
    const allLines = debouncedPreviewText.split('\n');
    const truncated = !showFullPreview && allLines.length > PREVIEW_LINE_CAP;
    const slice = truncated ? allLines.slice(0, PREVIEW_LINE_CAP) : allLines;
    return {
      nodes: renderSimpleMarkdown(slice, onNavigateWikilink, notePath, setLightboxMedia),
      truncated,
      totalLines: allLines.length,
    };
  }, [debouncedPreviewText, mode, showFullPreview, onNavigateWikilink, notePath]);

  if (!notePath) {
    return (
      <div className="h-full flex items-center justify-center text-zinc-500 text-sm bg-[#080c14]">
        Select any node or file to inspect and edit Markdown.
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col bg-[#080c14] border-l border-zinc-800 nv-scroll-isolated">
      {/* Toolbar */}
      <div className="px-3 py-2 border-b border-zinc-800 flex items-center justify-between gap-2 bg-[#090c12]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-mono text-zinc-200 truncate">{notePath}</span>
          {dirty && <span className="size-2 rounded-full bg-cyan-400 shrink-0" title="Unsaved changes" />}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg bg-zinc-900 p-0.5 border border-zinc-800">
            <button
              onClick={() => setMode('edit')}
              aria-label="Edit mode"
              className={`p-1 rounded-md text-xs cursor-pointer ${mode === 'edit' ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'}`}
              title="Edit Only (Fastest)"
            >
              <FileCode2 className="size-3.5" />
            </button>
            <button
              onClick={() => setMode('split')}
              aria-label="Split editor and preview"
              className={`p-1 rounded-md text-xs cursor-pointer ${mode === 'split' ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'}`}
              title="Split View"
            >
              <Columns2 className="size-3.5" />
            </button>
            <button
              onClick={() => setMode('preview')}
              aria-label="Preview mode"
              className={`p-1 rounded-md text-xs cursor-pointer ${mode === 'preview' ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-400 hover:text-zinc-100'}`}
              title="Preview Only"
            >
              <Eye className="size-3.5" />
            </button>
          </div>

          <button
            onClick={handleSave}
            disabled={saving || !dirty}
            className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-medium text-xs flex items-center gap-1 cursor-pointer disabled:opacity-35"
          >
            <Save className="size-3.5" />
            <span>{saving ? 'Saving' : 'Save'}</span>
          </button>

          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close editor and return to node details"
              title="Back to Node Details (Esc)"
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.07] transition cursor-pointer"
            >
              <X className="size-4" />
            </button>
          )}
        </div>
      </div>

      {/* Editor + Preview */}
      <div className="flex-1 flex min-h-0 relative">
        {(mode === 'edit' || mode === 'split') && (
          <div className={`relative h-full ${mode === 'split' ? 'w-1/2 border-r border-zinc-800' : 'w-full'}`}>
            <textarea
              ref={textareaRef}
              value={content}
              onChange={(e) => handleTextChange(e.target.value)}
              spellCheck={false}
              className="w-full h-full resize-none bg-transparent p-4 text-xs leading-relaxed font-mono text-zinc-200 focus:outline-none nv-scroll-isolated"
              placeholder="Write Obsidian-flavored Markdown with [[Wikilinks]]..."
            />

            {suggestions.length > 0 && (
              <div className="absolute bottom-3 left-4 right-4 z-30 nv-panel rounded-lg p-1.5 shadow-xl border-cyan-500/40 max-h-48 overflow-y-auto">
                <div className="text-[10px] uppercase text-cyan-400 px-2 py-0.5 font-semibold">
                  Insert [[Wikilink]]
                </div>
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => insertWikilink(s.id)}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-cyan-500/15 text-xs flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="text-zinc-100 truncate">{s.title}</span>
                    <span className="text-[10px] font-mono text-zinc-400 truncate">{s.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {(mode === 'preview' || mode === 'split') && (
          <div className={`h-full overflow-y-auto p-4 text-xs leading-relaxed text-zinc-200 space-y-2 nv-scroll-isolated ${mode === 'split' ? 'w-1/2' : 'w-full'}`}>
            {previewResult.nodes}
            {previewResult.truncated && (
              <div className="pt-3 border-t border-zinc-800 flex items-center justify-between text-[11px] text-zinc-400">
                <span className="tabular-nums">
                  Showing first {PREVIEW_LINE_CAP} of {previewResult.totalLines} lines for responsiveness.
                </span>
                <button
                  onClick={() => setShowFullPreview(true)}
                  className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-cyan-300 cursor-pointer"
                >
                  Render all lines
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <MediaViewerModal
        mediaPath={lightboxMedia}
        currentNotePath={notePath}
        onClose={() => setLightboxMedia(null)}
      />
    </div>
  );
});

function renderSimpleMarkdown(
  lines: string[],
  onLink: (target: string) => void,
  notePath: string | null,
  onOpenMedia: (path: string) => void
): React.ReactNode {
  return lines.map((line, i) => {
    const trimmed = line.trim();

    // Standalone Obsidian media embed: ![[file.png]] or ![[file.mp4|480]]
    const obsEmbed = trimmed.match(/^!\[\[([^\[\]]+)\]\]$/);
    if (obsEmbed) {
      const [rawTarget, sizeOrAlt] = obsEmbed[1].split('|');
      const target = rawTarget.trim();
      if (isImagePath(target) || isVideoPath(target)) {
        const widthPx = sizeOrAlt && /^\d+$/.test(sizeOrAlt.trim()) ? Number(sizeOrAlt.trim()) : undefined;
        return (
          <EmbeddedMediaBlock
            key={i}
            mediaPath={target}
            alt={widthPx ? target : sizeOrAlt?.trim() || target}
            widthPx={widthPx}
            notePath={notePath}
            onOpenMedia={onOpenMedia}
          />
        );
      }
    }

    // Standalone Markdown image/video: ![alt](path)
    const mdMedia = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (mdMedia) {
      const alt = mdMedia[1];
      const target = mdMedia[2].trim();
      if (isImagePath(target) || isVideoPath(target) || /^https?:\/\//i.test(target)) {
        return (
          <EmbeddedMediaBlock
            key={i}
            mediaPath={target}
            alt={alt || target}
            notePath={notePath}
            onOpenMedia={onOpenMedia}
          />
        );
      }
    }

    if (line.startsWith('### ')) {
      return (
        <h3 key={i} className="text-sm font-semibold text-cyan-300 pt-2">
          {renderInline(line.slice(4), onLink)}
        </h3>
      );
    }
    if (line.startsWith('## ')) {
      return (
        <h2 key={i} className="text-base font-bold text-zinc-100 pt-3 border-b border-zinc-800 pb-1">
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
        <blockquote key={i} className="border-l-2 border-cyan-500/60 pl-3 py-0.5 text-zinc-300 bg-cyan-950/20 rounded-r">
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
          <span className={checked ? 'line-through text-zinc-500' : 'text-zinc-200'}>
            {renderInline(txt, onLink)}
          </span>
        </div>
      );
    }
    if (/^\s*[-*]\s+/.test(line)) {
      return (
        <div key={i} className="flex items-start gap-2 pl-2">
          <span className="text-cyan-400">-</span>
          <span>{renderInline(line.replace(/^\s*[-*]\s+/, ''), onLink)}</span>
        </div>
      );
    }
    if (line.trim() === '---') {
      return <hr key={i} className="border-zinc-800 my-2" />;
    }
    if (line.trim() === '') return <div key={i} className="h-1.5" />;
    return <p key={i}>{renderInline(line, onLink, notePath, onOpenMedia)}</p>;
  });
}

const EmbeddedMediaBlock: React.FC<{
  mediaPath: string;
  alt: string;
  widthPx?: number;
  notePath: string | null;
  onOpenMedia: (path: string) => void;
}> = ({ mediaPath, alt, widthPx, notePath, onOpenMedia }) => {
  const src = resolveMediaUrl(mediaPath, notePath);
  if (isVideoPath(mediaPath)) {
    return (
      <div className="my-2 rounded-lg border border-white/[0.1] bg-black/70 overflow-hidden max-w-full" style={widthPx ? { maxWidth: `${widthPx}px` } : undefined}>
        <video
          src={src}
          controls
          preload="metadata"
          playsInline
          className="w-full max-h-96 bg-black"
        />
        <div className="px-2.5 py-1.5 flex items-center justify-between gap-2 bg-[#0d1016] border-t border-white/[0.06] text-[10.5px] font-mono text-zinc-400">
          <span className="truncate">{alt || mediaPath}</span>
          <button
            onClick={() => onOpenMedia(mediaPath)}
            className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-zinc-200 flex items-center gap-1 shrink-0 cursor-pointer"
            title="Open in Media Viewer"
          >
            <Maximize2 className="size-3" />
            <span>Expand</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <figure className="my-2 inline-block max-w-full" style={widthPx ? { maxWidth: `${widthPx}px` } : undefined}>
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onClick={() => onOpenMedia(mediaPath)}
        className="max-h-96 max-w-full rounded-lg border border-white/[0.1] bg-black/40 object-contain cursor-zoom-in hover:border-white/25 transition"
      />
      {alt && alt !== mediaPath && (
        <figcaption className="text-[10.5px] text-zinc-500 mt-1">{alt}</figcaption>
      )}
    </figure>
  );
};

function renderInline(
  text: string,
  onLink: (target: string) => void,
  notePath?: string | null,
  onOpenMedia?: (path: string) => void
): React.ReactNode {
  const parts = text.split(/(!\[\[[^\[\]]+\]\]|!\[[^\]]*\]\([^)]+\)|\[\[[^\[\]]+\]\]|`[^`]+`|\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('![[') && part.endsWith(']]')) {
      const inner = part.slice(3, -2);
      const [rawTarget, alias] = inner.split('|');
      const target = rawTarget.trim();
      if ((isImagePath(target) || isVideoPath(target)) && onOpenMedia) {
        return (
          <EmbeddedMediaBlock
            key={idx}
            mediaPath={target}
            alt={alias?.trim() || target}
            notePath={notePath ?? null}
            onOpenMedia={onOpenMedia}
          />
        );
      }
    }
    const mdInlineImg = part.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (mdInlineImg && onOpenMedia) {
      return (
        <EmbeddedMediaBlock
          key={idx}
          mediaPath={mdInlineImg[2].trim()}
          alt={mdInlineImg[1] || mdInlineImg[2].trim()}
          notePath={notePath ?? null}
          onOpenMedia={onOpenMedia}
        />
      );
    }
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
        <code key={idx} className="px-1 py-0.5 rounded bg-zinc-800/90 text-cyan-200 font-mono text-[11px]">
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

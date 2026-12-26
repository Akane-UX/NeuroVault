import React, { useEffect, useState } from 'react';
import { Film, Image as ImageIcon, RotateCcw, X, ZoomIn, ZoomOut } from 'lucide-react';
import { isVideoPath, resolveMediaUrl } from '../utils/media';

interface MediaViewerModalProps {
  mediaPath: string | null;
  currentNotePath?: string | null;
  onClose: () => void;
}

export const MediaViewerModal: React.FC<MediaViewerModalProps> = ({
  mediaPath,
  currentNotePath,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [mediaPath]);

  useEffect(() => {
    if (!mediaPath) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mediaPath, onClose]);

  if (!mediaPath) return null;

  const isVideo = isVideoPath(mediaPath);
  const src = resolveMediaUrl(mediaPath, currentNotePath);
  const fileName = mediaPath.split('/').pop() || mediaPath;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/82 flex flex-col p-4 sm:p-6"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-[#111318] border border-white/[0.1] mb-3 shrink-0"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isVideo ? (
            <Film className="size-4 text-zinc-400 shrink-0" />
          ) : (
            <ImageIcon className="size-4 text-zinc-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-zinc-100 truncate">{fileName}</span>
          <span className="text-[11px] font-mono text-zinc-500 truncate hidden sm:inline">
            {mediaPath}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isVideo && (
            <>
              <button
                onClick={() => setZoom((z) => Math.max(0.25, Number((z - 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 transition cursor-pointer"
                title="Zoom Out (-)"
              >
                <ZoomOut className="size-3.5" />
              </button>
              <span className="text-[11px] font-mono tabular-nums text-zinc-300 w-11 text-center">
                {Math.round(zoom * 100)}%
              </span>
              <button
                onClick={() => setZoom((z) => Math.min(4, Number((z + 0.25).toFixed(2))))}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 transition cursor-pointer"
                title="Zoom In (+)"
              >
                <ZoomIn className="size-3.5" />
              </button>
              <button
                onClick={() => setZoom(1)}
                className="p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-zinc-300 hover:text-white transition cursor-pointer"
                title="Reset Zoom (0)"
              >
                <RotateCcw className="size-3.5" />
              </button>
            </>
          )}
          <button
            onClick={onClose}
            aria-label="Close media viewer"
            className="p-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 transition cursor-pointer ml-1"
            title="Close (Esc)"
          >
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Media Viewport */}
      <div
        onClick={(e) => e.stopPropagation()}
        onWheel={(e) => {
          if (isVideo) return;
          e.preventDefault();
          const delta = e.deltaY < 0 ? 0.15 : -0.15;
          setZoom((z) => Math.min(4, Math.max(0.25, Number((z + delta).toFixed(2)))));
        }}
        className="flex-1 min-h-0 rounded-xl bg-[#0a0b0f] border border-white/[0.08] flex items-center justify-center overflow-auto p-4"
      >
        {isVideo ? (
          <video
            src={src}
            controls
            autoPlay
            playsInline
            className="max-w-full max-h-full rounded-lg bg-black shadow-2xl focus:outline-none"
          />
        ) : (
          <img
            src={src}
            alt={fileName}
            draggable={false}
            style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
            className="max-w-full max-h-full object-contain rounded-lg transition-transform duration-150 ease-out select-none"
          />
        )}
      </div>
    </div>
  );
};

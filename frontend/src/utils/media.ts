const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|svg|avif|bmp|ico)(\?.*)?$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|ogg|mkv)(\?.*)?$/i;

export function isImagePath(path: string | null | undefined): boolean {
  if (!path) return false;
  return IMAGE_EXT_RE.test(path.trim());
}

export function isVideoPath(path: string | null | undefined): boolean {
  if (!path) return false;
  return VIDEO_EXT_RE.test(path.trim());
}

export function isMediaPath(path: string | null | undefined): boolean {
  return isImagePath(path) || isVideoPath(path);
}

function normalizePosixPath(path: string): string {
  const parts = path.split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

/**
 * Resolves a Markdown/Canvas image or video reference into a playable/renderable URL.
 * - External URLs (http/https/data/blob) pass through untouched.
 * - Relative paths ("./img.png", "../media/clip.mp4") resolve relative to currentNotePath if provided.
 * - Vault paths & Obsidian bare filenames ("diagram.png") route through GET /api/asset?path=...
 */
export function resolveMediaUrl(rawPath: string, currentNotePath?: string | null): string {
  const trimmed = rawPath.trim();
  if (!trimmed) return '';
  if (/^(https?:|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }

  let resolved = trimmed.replace(/^\/+/, '');
  if ((trimmed.startsWith('./') || trimmed.startsWith('../')) && currentNotePath) {
    const dirParts = currentNotePath.split('/').slice(0, -1);
    resolved = normalizePosixPath([...dirParts, trimmed].join('/'));
  } else {
    resolved = normalizePosixPath(resolved);
  }

  return `/api/asset?path=${encodeURIComponent(resolved)}`;
}

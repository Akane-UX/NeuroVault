import React, { useEffect, useRef, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { FolderOpen, RotateCw, Terminal as TermIcon, X } from 'lucide-react';

interface FishTerminalProps {
  open: boolean;
  cwd: string;
  vaultPath: string;
  wsBase: string;
  shellName?: string;
  onClose: () => void;
  onChangeCwd: (dir: string) => void;
}

export const FishTerminal: React.FC<FishTerminalProps> = ({
  open,
  cwd,
  vaultPath,
  wsBase,
  shellName = 'Terminal',
  onClose,
  onChangeCwd,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [height, setHeight] = useState(250);
  const [sessionNonce, setSessionNonce] = useState(0);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!open || !hostRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      fontSize: 13,
      fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
      theme: {
        background: '#06080e',
        foreground: '#e4e4e7',
        cursor: '#22d3ee',
        selectionBackground: 'rgba(34, 211, 238, 0.25)',
        cyan: '#22d3ee',
        magenta: '#a1a1aa',
        green: '#34d399',
        yellow: '#facc15',
        blue: '#60a5fa',
        red: '#fb7185',
      },
    });

    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(hostRef.current);
    fit.fit();

    const fallbackProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = wsBase || `${fallbackProto}//${window.location.host}`;
    const wsUrl = `${base}/ws/terminal?cwd=${encodeURIComponent(cwd || vaultPath)}`;
    const ws = new WebSocket(wsUrl);
    ws.binaryType = 'arraybuffer';

    const sendResize = () => {
      fit.fit();
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'resize', cols: term.cols, rows: term.rows }));
      }
    };

    ws.onopen = () => {
      setConnected(true);
      sendResize();
      term.focus();
    };
    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        term.write(new Uint8Array(ev.data));
      } else {
        term.write(String(ev.data));
      }
    };
    ws.onclose = () => {
      setConnected(false);
      term.writeln(`\r\n\x1b[33m[${shellName.toLowerCase()} session closed, click Restart to reconnect]\x1b[0m`);
    };

    const disp = term.onData((data) => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'input', data }));
      }
    });

    const ro = new ResizeObserver(() => sendResize());
    ro.observe(hostRef.current);

    return () => {
      ro.disconnect();
      disp.dispose();
      ws.close();
      term.dispose();
    };
  }, [open, cwd, wsBase, sessionNonce]);

  if (!open) return null;

  const startDragResize = (ev: React.MouseEvent) => {
    ev.preventDefault();
    const startY = ev.clientY;
    const startH = height;
    const onMove = (m: MouseEvent) => {
      const next = Math.max(150, Math.min(window.innerHeight - 180, startH - (m.clientY - startY)));
      setHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div
      style={{ height }}
      className="shrink-0 w-full bg-[#06080e] border-t border-zinc-800 flex flex-col z-30"
    >
      <div
        onMouseDown={startDragResize}
        className="h-1 w-full cursor-row-resize hover:bg-cyan-400/50 transition"
      />

      <div className="px-3 py-1.5 bg-[#090c12] border-b border-zinc-800 flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <TermIcon className="size-3.5 text-zinc-300 shrink-0" />
          <span className="font-semibold text-zinc-200">{shellName} Terminal</span>
          <span
            className={`size-2 rounded-full ${connected ? 'bg-zinc-200' : 'bg-rose-400'}`}
            title={connected ? 'PTY Connected' : 'Disconnected'}
          />
          <span className="text-[11px] font-mono text-zinc-500 truncate">{cwd || vaultPath}</span>
        </div>

        <div className="flex items-center gap-1.5">
          {cwd !== vaultPath && (
            <button
              onClick={() => onChangeCwd(vaultPath)}
              className="px-2 py-0.5 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] flex items-center gap-1 cursor-pointer"
            >
              <FolderOpen className="size-3" />
              <span>cd Vault</span>
            </button>
          )}
          <button
            onClick={() => setSessionNonce((n) => n + 1)}
            aria-label="Restart shell"
            className="p-1 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title={`Restart ${shellName} Shell`}
          >
            <RotateCw className="size-3.5" />
          </button>
          <button
            onClick={onClose}
            aria-label="Close terminal"
            className="p-1 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 cursor-pointer"
            title="Close Terminal (Ctrl+`)"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      <div ref={hostRef} className="flex-1 min-h-0 w-full overflow-hidden" />
    </div>
  );
};

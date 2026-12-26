import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import {
  NODE_TYPE_COLORS,
  type FileTreeNode,
  type MemoryNode,
  type ProjectSummary,
  type RecentVaultEntry,
} from '../types';

interface FileSidebarProps {
  vaultPath: string;
  vaultName: string;
  recentVaults?: RecentVaultEntry[];
  pinnedIds?: string[];
  allNodes?: MemoryNode[];
  fileTree: FileTreeNode | null;
  projects: ProjectSummary[];
  selectedNodeId: string | null;
  activeTypeFilter: string;
  activeProjectFilter: string;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onTypeFilterChange: (t: string) => void;
  onProjectFilterChange: (p: string) => void;
  onSelectNode: (nodeId: string) => void;
  onOpenMedia?: (mediaPath: string) => void;
  onTogglePin?: (nodeId: string) => void;
  onOpenVault: (path: string) => Promise<void>;
  onCreateNote: (relPath: string) => Promise<void>;
}

const TYPE_PILLS = ['all', 'moc', 'project', 'log', 'prd', 'concept', 'agent', 'note'];

export const FileSidebar: React.FC<FileSidebarProps> = React.memo(({
  vaultPath,
  vaultName,
  recentVaults = [],
  pinnedIds = [],
  allNodes = [],
  fileTree,
  projects,
  selectedNodeId,
  activeTypeFilter,
  activeProjectFilter,
  searchQuery,
  onSearchChange,
  onTypeFilterChange,
  onProjectFilterChange,
  onSelectNode,
  onOpenMedia,
  onTogglePin,
  onOpenVault,
  onCreateNote,
}) => {
  const [vaultInput, setVaultInput] = useState(vaultPath);
  const [editingVault, setEditingVault] = useState(false);
  const [creatingNote, setCreatingNote] = useState(false);
  const [newNoteName, setNewNoteName] = useState('');

  const handleSwitchVault = async () => {
    if (!vaultInput.trim()) return;
    await onOpenVault(vaultInput.trim());
    setEditingVault(false);
  };

  const handleCreateNote = async () => {
    if (!newNoteName.trim()) return;
    const p = newNoteName.trim().endsWith('.md') ? newNoteName.trim() : `${newNoteName.trim()}.md`;
    await onCreateNote(p);
    setNewNoteName('');
    setCreatingNote(false);
  };

  return (
    <aside className="w-64 shrink-0 h-full nv-glass border-r border-slate-800/80 flex flex-col overflow-hidden z-20">
      {/* Vault Header */}
      <div className="p-3 border-b border-slate-800/80 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <button
            onClick={() => {
              setVaultInput(vaultPath);
              setEditingVault((v) => !v);
            }}
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white truncate cursor-pointer"
            title={vaultPath}
          >
            <FolderOpen className="size-4 text-zinc-400 shrink-0" />
            <span className="truncate">{vaultName || 'Vault'}</span>
          </button>
          <button
            onClick={() => setCreatingNote((v) => !v)}
            aria-label="Create new Markdown note"
            className="p-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-zinc-200 cursor-pointer"
            title="New Markdown Note"
          >
            <Plus className="size-3.5" />
          </button>
        </div>

        {editingVault && (
          <div className="space-y-1.5">
            {recentVaults.length > 0 && (
              <div className="space-y-0.5 max-h-28 overflow-y-auto pb-1 border-b border-white/[0.06]">
                <div className="text-[10px] font-mono uppercase text-zinc-500 px-1">Recent Vaults</div>
                {recentVaults.map((v) => {
                  const isCurrent = v.path === vaultPath;
                  return (
                    <button
                      key={v.path}
                      onClick={async () => {
                        if (!isCurrent) await onOpenVault(v.path);
                        setEditingVault(false);
                      }}
                      title={v.path}
                      className={`w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-1.5 cursor-pointer ${
                        isCurrent
                          ? 'bg-white/[0.1] text-zinc-100 font-medium'
                          : 'text-zinc-400 hover:bg-white/[0.06] hover:text-zinc-100'
                      }`}
                    >
                      <span className="truncate">{v.name}</span>
                      {isCurrent && <span className="text-[9px] font-mono text-zinc-400 shrink-0">active</span>}
                    </button>
                  );
                })}
              </div>
            )}
            <input
              value={vaultInput}
              onChange={(e) => setVaultInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSwitchVault()}
              className="w-full rounded bg-zinc-950 border border-white/[0.12] px-2 py-1 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-white/25"
              placeholder="/path/to/vault"
            />
            <button
              onClick={handleSwitchVault}
              className="w-full py-1 rounded bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-[11px] cursor-pointer"
            >
              Open Vault Folder
            </button>
          </div>
        )}

        {creatingNote && (
          <div className="space-y-1.5">
            <input
              value={newNoteName}
              onChange={(e) => setNewNoteName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateNote()}
              className="w-full rounded bg-zinc-950 border border-white/[0.14] px-2 py-1 text-[11px] text-zinc-100 focus:outline-none focus:border-white/25"
              placeholder="e.g. Concepts/NewIdea.md"
              autoFocus
            />
            <button
              onClick={handleCreateNote}
              className="w-full py-1 rounded bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-[11px] cursor-pointer"
            >
              Create Note
            </button>
          </div>
        )}

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2" />
          <input
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter nodes..."
            className="w-full rounded-lg bg-slate-950/80 border border-slate-800 pl-8 pr-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500/50"
          />
        </div>

        {/* Type Filter Pills */}
        <div className="flex flex-wrap gap-1">
          {TYPE_PILLS.map((t) => (
            <button
              key={t}
              onClick={() => onTypeFilterChange(t)}
              className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-medium cursor-pointer transition ${
                activeTypeFilter === t
                  ? 'bg-white/[0.14] text-zinc-100 border border-white/20'
                  : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {/* Project Filter */}
        <select
          value={activeProjectFilter}
          onChange={(e) => onProjectFilterChange(e.target.value)}
          className="w-full rounded-lg bg-slate-950/80 border border-slate-800 px-2 py-1 text-[11px] text-slate-300"
        >
          <option value="ALL">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.logCount})
            </option>
          ))}
        </select>
      </div>

      {/* Pinned Notes Section */}
      {pinnedIds.length > 0 && (
        <div className="px-2.5 py-2 border-b border-white/[0.06] space-y-1">
          <div className="px-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
            Pinned ({pinnedIds.length})
          </div>
          <div className="space-y-0.5 max-h-32 overflow-y-auto">
            {pinnedIds.map((pid) => {
              const found = allNodes.find((n) => n.id === pid);
              const label = found ? found.title : pid.split('/').pop() || pid;
              const isSelected = selectedNodeId === pid;
              return (
                <div
                  key={pid}
                  className={`group flex items-center justify-between gap-1 px-2 py-1 rounded-md text-xs transition ${
                    isSelected
                      ? 'bg-white/[0.12] text-zinc-100'
                      : 'text-zinc-300 hover:bg-white/[0.06] hover:text-zinc-100'
                  }`}
                >
                  <button
                    onClick={() => onSelectNode(pid)}
                    className="flex items-center gap-1.5 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Pin className="size-3 text-zinc-500 shrink-0" />
                    <span className="truncate">{label}</span>
                  </button>
                  {onTogglePin && (
                    <button
                      onClick={() => onTogglePin(pid)}
                      aria-label={`Unpin ${label}`}
                      title="Unpin"
                      className="opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-zinc-200 p-0.5 cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* File Tree */}
      <div className="flex-1 overflow-y-auto p-2 text-xs nv-scroll-isolated">
        {fileTree?.children?.map((child) => (
          <TreeRow
            key={child.path}
            node={child}
            depth={0}
            selectedNodeId={selectedNodeId}
            onSelectNode={onSelectNode}
            onOpenMedia={onOpenMedia}
          />
        ))}
      </div>
    </aside>
  );
});

const TreeRow: React.FC<{
  node: FileTreeNode;
  depth: number;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
  onOpenMedia?: (mediaPath: string) => void;
}> = React.memo(({ node, depth, selectedNodeId, onSelectNode, onOpenMedia }) => {
  const [open, setOpen] = useState(depth < 1);

  if (node.isDir) {
    return (
      <div>
        <button
          onClick={() => setOpen((v) => !v)}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className="w-full flex items-center gap-1.5 py-1 pr-2 rounded-md hover:bg-slate-800/60 text-slate-300 text-left cursor-pointer"
        >
          {open ? <ChevronDown className="w-3 h-3 text-slate-500 shrink-0" /> : <ChevronRight className="w-3 h-3 text-slate-500 shrink-0" />}
          <Folder className="w-3.5 h-3.5 text-amber-400/80 shrink-0" />
          <span className="truncate font-medium">{node.name}</span>
        </button>
        {open &&
          node.children?.map((c) => (
            <TreeRow
              key={c.path}
              node={c}
              depth={depth + 1}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
              onOpenMedia={onOpenMedia}
            />
          ))}
      </div>
    );
  }

  const isMedia = node.nodeType === 'image' || node.nodeType === 'video';
  const active = !isMedia && node.nodeId === selectedNodeId;
  return (
    <button
      onClick={() => {
        if (isMedia) {
          onOpenMedia?.(node.path);
        } else if (node.nodeId) {
          onSelectNode(node.nodeId);
        }
      }}
      style={{ paddingLeft: `${depth * 12 + 18}px` }}
      className={`w-full flex items-center gap-1.5 py-1 pr-2 rounded-md text-left cursor-pointer transition ${
        active ? 'bg-white/[0.12] text-zinc-100' : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
      }`}
    >
      {isMedia ? (
        node.nodeType === 'video' ? (
          <Film className="w-3 h-3 shrink-0 text-zinc-300" />
        ) : (
          <ImageIcon className="w-3 h-3 shrink-0 text-zinc-300" />
        )
      ) : (
        <>
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: NODE_TYPE_COLORS[node.nodeType || 'note'] || '#94a3b8' }}
          />
          <FileText className="w-3 h-3 shrink-0 opacity-70" />
        </>
      )}
      <span className="truncate">{node.name}</span>
    </button>
  );
});

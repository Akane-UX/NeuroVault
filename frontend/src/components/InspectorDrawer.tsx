import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Copy,
  Crosshair,
  FileEdit,
  Link2,
  Pin,
  Plus,
  Save,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  NODE_TYPE_COLORS,
  RELATION_COLORS,
  RELATION_TYPES,
  type MemoryEdge,
  type MemoryNode,
} from '../types';

interface InspectorDrawerProps {
  node: MemoryNode | null;
  edge: MemoryEdge | null;
  allNodes: MemoryNode[];
  allEdges: MemoryEdge[];
  onClose: () => void;
  onSelectNode: (id: string) => void;
  onSelectEdge: (edge: MemoryEdge) => void;
  onFocusNode: (id: string) => void;
  onOpenEditor: (node: MemoryNode) => void;
  isPinned?: boolean;
  onTogglePin?: (nodeId: string) => void;
  onSaveNodeMeta: (payload: {
    nodeId: string;
    description: string;
    type: string;
    status: string;
    tags: string[];
  }) => Promise<void>;
  onSaveRelation: (payload: {
    source: string;
    target: string;
    relationType: string;
    description: string;
    weight: number;
  }) => Promise<void>;
  onDeleteRelation: (source: string, target: string) => Promise<void>;
  onOpenContextPack: (nodeId: string) => void;
}

const NODE_TYPES = ['moc', 'project', 'log', 'prd', 'concept', 'agent', 'note'];

export const InspectorDrawer: React.FC<InspectorDrawerProps> = React.memo(({
  node,
  edge,
  allNodes,
  allEdges,
  onClose,
  onSelectNode,
  onSelectEdge,
  onFocusNode,
  onOpenEditor,
  isPinned = false,
  onTogglePin,
  onSaveNodeMeta,
  onSaveRelation,
  onDeleteRelation,
  onOpenContextPack,
}) => {
  // Node editing state
  const [desc, setDesc] = useState('');
  const [nodeType, setNodeType] = useState('note');
  const [status, setStatus] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [saving, setSaving] = useState(false);

  // Add new relation state
  const [addingRel, setAddingRel] = useState(false);
  const [newRelTarget, setNewRelTarget] = useState('');
  const [newRelType, setNewRelType] = useState<string>('depends_on');
  const [newRelDesc, setNewRelDesc] = useState('');

  // Edge editing state
  const [edgeType, setEdgeType] = useState('references');
  const [edgeDesc, setEdgeDesc] = useState('');
  const [edgeWeight, setEdgeWeight] = useState(1.0);

  useEffect(() => {
    if (node) {
      setDesc(node.description || '');
      setNodeType(node.type || 'note');
      setStatus(node.status || '');
      setTagsText((node.tags || []).join(', '));
      setAddingRel(false);
    }
  }, [node?.id, node?.description, node?.type, node?.status]);

  useEffect(() => {
    if (edge) {
      setEdgeType(edge.relationType || 'references');
      setEdgeDesc(edge.description || '');
      setEdgeWeight(edge.weight || 1.0);
    }
  }, [edge?.id, edge?.relationType, edge?.description]);

  if (!node && !edge) return null;

  const nodeRelations = node
    ? allEdges.filter((e) => e.source === node.id || e.target === node.id)
    : [];

  const handleSaveNode = async () => {
    if (!node) return;
    setSaving(true);
    try {
      const tags = tagsText
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      await onSaveNodeMeta({ nodeId: node.id, description: desc, type: nodeType, status, tags });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRel = async () => {
    if (!node || !newRelTarget) return;
    setSaving(true);
    try {
      await onSaveRelation({
        source: node.id,
        target: newRelTarget,
        relationType: newRelType,
        description: newRelDesc || `Linked (${newRelType}) from ${node.title}`,
        weight: 1.2,
      });
      setAddingRel(false);
      setNewRelTarget('');
      setNewRelDesc('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdge = async () => {
    if (!edge) return;
    setSaving(true);
    try {
      await onSaveRelation({
        source: edge.source,
        target: edge.target,
        relationType: edgeType,
        description: edgeDesc,
        weight: edgeWeight,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="w-84 shrink-0 h-full nv-glass border-l border-slate-800/80 flex flex-col overflow-hidden z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {node ? (
            <>
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: NODE_TYPE_COLORS[node.type] || '#94a3b8' }}
              />
              <h2 className="text-sm font-semibold text-slate-100 truncate">{node.title}</h2>
            </>
          ) : (
            <>
              <Link2 className="w-4 h-4 text-amber-400 shrink-0" />
              <h2 className="text-sm font-semibold text-slate-100 truncate">Relation Inspector</h2>
            </>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {node && onTogglePin && (
            <button
              onClick={() => onTogglePin(node.id)}
              aria-label={isPinned ? 'Unpin note' : 'Pin note'}
              title={isPinned ? 'Unpin from Sidebar' : 'Pin to Sidebar'}
              className={`p-1 rounded-md transition cursor-pointer ${
                isPinned
                  ? 'bg-white/[0.14] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06]'
              }`}
            >
              <Pin className="size-3.5" />
            </button>
          )}
          <button onClick={onClose} aria-label="Close inspector" className="text-zinc-400 hover:text-zinc-100 p-1 cursor-pointer">
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {node && (
          <>
            {/* Quick Actions */}
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => onOpenEditor(node)}
                className="px-2 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-zinc-100 text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <FileEdit className="size-3.5" />
                <span>Edit</span>
              </button>
              <button
                onClick={() => onFocusNode(node.id)}
                className="px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 text-xs flex items-center justify-center gap-1 cursor-pointer"
              >
                <Crosshair className="size-3.5" />
                <span>Fly 3D</span>
              </button>
              <button
                onClick={() => onOpenContextPack(node.id)}
                className="px-2 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-zinc-200 text-xs flex items-center justify-center gap-1 cursor-pointer"
                title="1-Click AI Context Pack"
              >
                <Sparkles className="size-3.5" />
                <span>AI Pack</span>
              </button>
            </div>

            <div className="text-[11px] font-mono text-slate-400 bg-slate-950/60 px-2.5 py-1.5 rounded-lg border border-slate-800/70 truncate">
              {node.path}
            </div>

            {/* Node Description Form */}
            <div className="space-y-2.5">
              <label className="block">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Node Description
                </span>
                <textarea
                  rows={4}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                  placeholder="Describe this memory node..."
                />
              </label>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Type</span>
                  <select
                    value={nodeType}
                    onChange={(e) => setNodeType(e.target.value)}
                    className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2 py-1.5 text-xs text-slate-100"
                  >
                    {NODE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Status</span>
                  <input
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    placeholder="Active / Draft..."
                    className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2 py-1.5 text-xs text-slate-100"
                  />
                </label>
              </div>

              <label className="block">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Tags</span>
                <input
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="ai, prd, graph"
                  className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2.5 py-1.5 text-xs text-slate-100"
                />
              </label>

              <button
                onClick={handleSaveNode}
                disabled={saving}
                className="w-full py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                <Save className="size-3.5" />
                <span>{saving ? 'Saving...' : 'Save Node Description'}</span>
              </button>
            </div>

            {/* Semantic Relations List */}
            <div className="pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Relations ({nodeRelations.length})
                </span>
                <button
                  onClick={() => setAddingRel((v) => !v)}
                  className="text-[11px] text-cyan-300 hover:text-cyan-100 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Relation</span>
                </button>
              </div>

              {addingRel && (
                <div className="mb-3 p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/30 space-y-2">
                  <select
                    value={newRelTarget}
                    onChange={(e) => setNewRelTarget(e.target.value)}
                    className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-100"
                  >
                    <option value="">Select target node...</option>
                    {allNodes
                      .filter((n) => n.id !== node.id)
                      .slice(0, 150)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.title} ({n.type})
                        </option>
                      ))}
                  </select>
                  <select
                    value={newRelType}
                    onChange={(e) => setNewRelType(e.target.value)}
                    className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-100"
                  >
                    {RELATION_TYPES.map((rt) => (
                      <option key={rt} value={rt}>
                        {rt}
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={2}
                    value={newRelDesc}
                    onChange={(e) => setNewRelDesc(e.target.value)}
                    placeholder="Why are these two nodes connected?"
                    className="w-full rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs text-slate-100"
                  />
                  <button
                    onClick={handleCreateRel}
                    disabled={!newRelTarget || saving}
                    className="w-full py-1 rounded bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-40"
                  >
                    Create Described Relation
                  </button>
                </div>
              )}

              <div className="space-y-1.5 max-h-64 overflow-y-auto pr-0.5">
                {nodeRelations.map((e) => {
                  const isOut = e.source === node.id;
                  const otherId = isOut ? e.target : e.source;
                  return (
                    <div
                      key={e.id}
                      onClick={() => onFocusNode(otherId)}
                      title={`Jump to ${otherId}`}
                      className="p-2 rounded-lg bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800/80 cursor-pointer transition"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-medium text-slate-200 truncate">
                          {isOut ? '→ ' : '← '}
                          {otherId}
                        </span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onSelectEdge(e);
                          }}
                          title="Edit relation description"
                          className="text-[9px] uppercase px-1.5 py-0.5 rounded font-semibold shrink-0 hover:brightness-125 cursor-pointer"
                          style={{
                            backgroundColor: `${RELATION_COLORS[e.relationType] || '#64748b'}25`,
                            color: RELATION_COLORS[e.relationType] || '#cbd5e1',
                          }}
                        >
                          {e.relationType}
                        </button>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{e.description}</p>
                    </div>
                  );
                })}
                {nodeRelations.length === 0 && (
                  <p className="text-xs text-slate-500">No linked relations yet.</p>
                )}
              </div>
            </div>
          </>
        )}

        {/* Edge / Relation Description Inspector */}
        {edge && (
          <div className="space-y-3.5">
            <div className="p-3 rounded-xl bg-slate-900/80 border border-amber-500/30 space-y-2">
              <button
                onClick={() => onFocusNode(edge.source)}
                className="text-xs font-semibold text-cyan-300 hover:underline block text-left truncate w-full cursor-pointer"
              >
                {edge.source}
              </button>
              <div className="flex items-center gap-2 text-[11px] text-amber-300">
                <ArrowRight className="w-3.5 h-3.5" />
                <span className="uppercase font-mono">{edgeType}</span>
              </div>
              <button
                onClick={() => onFocusNode(edge.target)}
                className="text-xs font-semibold text-cyan-300 hover:underline block text-left truncate w-full cursor-pointer"
              >
                {edge.target}
              </button>
            </div>

            <label className="block">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Relation Type
              </span>
              <select
                value={edgeType}
                onChange={(e) => setEdgeType(e.target.value)}
                className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2.5 py-1.5 text-xs text-slate-100"
              >
                {RELATION_TYPES.map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                Node Relation Description
              </span>
              <textarea
                rows={5}
                value={edgeDesc}
                onChange={(e) => setEdgeDesc(e.target.value)}
                placeholder="Explain how & why these two memory nodes relate..."
                className="mt-1 w-full rounded-lg bg-slate-950/80 border border-slate-700/70 px-2.5 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </label>

            <label className="block">
              <div className="flex justify-between text-[11px] text-slate-400">
                <span className="uppercase tracking-wider font-semibold">Relation Weight</span>
                <span className="font-mono">{edgeWeight.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={3.0}
                step={0.1}
                value={edgeWeight}
                onChange={(e) => setEdgeWeight(Number(e.target.value))}
                className="mt-1 w-full accent-amber-400"
              />
            </label>

            <div className="flex gap-2">
              <button
                onClick={handleSaveEdge}
                disabled={saving}
                className="flex-1 py-2 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="size-3.5" />
                <span>Save Relation</span>
              </button>
              {edge.custom && (
                <button
                  onClick={() => onDeleteRelation(edge.source, edge.target)}
                  className="px-3 py-2 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-300 text-xs cursor-pointer"
                  title="Remove custom relation override"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              onClick={() => {
                navigator.clipboard?.writeText(
                  `${edge.source} —[${edgeType}]→ ${edge.target}: ${edgeDesc}`
                );
              }}
              className="w-full py-1.5 rounded-lg bg-slate-800/70 hover:bg-slate-700/70 text-slate-300 text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Semantic Triple</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
});

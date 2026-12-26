import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Crosshair,
  FileText,
  Folder,
  FolderGit2,
  LayoutDashboard,
  Plus,
  Search,
  Terminal,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { MarkdownEditor } from './MarkdownEditor';
import type { ActiveContextInfo, MemoryNode, ProjectSummary, TaskItem } from '../types';

interface ProjectHubProps {
  projects: ProjectSummary[];
  allNodes: MemoryNode[];
  tasks: TaskItem[];
  activeContext: ActiveContextInfo;
  onFocusProject3D: (nodeId: string) => void;
  onOpenTerminalInDir: (dir: string) => void;
  onOpenCanvas: (canvasPath: string) => void;
  onSaveNote: (path: string, content: string) => Promise<void>;
  onNavigateWikilink: (target: string) => void;
  onToggleTask: (nodePath: string, lineNumber: number, done: boolean) => Promise<void>;
  onUpdateActiveContext: (project: string, status: string) => Promise<void>;
  onCreateSessionLog: (project: string, topic: string, summary: string) => Promise<string | void>;
}

export const ProjectHub: React.FC<ProjectHubProps> = ({
  projects,
  allNodes,
  tasks,
  activeContext,
  onFocusProject3D,
  onOpenTerminalInDir,
  onOpenCanvas,
  onSaveNote,
  onNavigateWikilink,
  onToggleTask,
  onUpdateActiveContext,
  onCreateSessionLog,
}) => {
  const [tab, setTab] = useState<'projects' | 'kanban'>('projects');
  const [projectSearch, setProjectSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [fileFilter, setFileFilter] = useState('');
  const [fileCategory, setFileCategory] = useState<'all' | 'log' | 'doc' | 'canvas'>('all');

  const [activeFileNode, setActiveFileNode] = useState<MemoryNode | null>(null);
  const [fileContent, setFileContent] = useState('');
  const [fileVersion, setFileVersion] = useState(0);
  const [loadingFile, setLoadingFile] = useState(false);

  const [logModalProject, setLogModalProject] = useState<string | null>(null);
  const [logTopic, setLogTopic] = useState('');
  const [logSummary, setLogSummary] = useState('');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('ALL');

  const selectedProject = useMemo(
    () => (selectedProjectId ? projects.find((p) => p.id === selectedProjectId) || null : null),
    [projects, selectedProjectId]
  );

  // All nodes/logs/canvases belonging to the selected project
  const projectNodes = useMemo(() => {
    if (!selectedProject) return [];
    const pidLower = selectedProject.id.toLowerCase();
    const pnameLower = selectedProject.name.toLowerCase();
    const logsPrefix = `logs/${pidLower}/`;
    const canvasPathLower = (selectedProject.canvasPath || '').toLowerCase();
    // If project.directory points to a subfolder inside the vault (e.g. .../AI_Memory/Novel), derive its folder name
    const dirSegments = (selectedProject.directory || '').replace(/\/+$/, '').split('/').filter(Boolean);
    const dirTailLower = dirSegments.length > 0 ? dirSegments[dirSegments.length - 1].toLowerCase() : '';
    const vaultSubPrefix =
      dirTailLower && dirTailLower !== 'ai_memory' && dirTailLower !== 'github_project'
        ? `${dirTailLower}/`
        : '';

    const matched = allNodes.filter((n) => {
      if (n.id === selectedProject.nodeId || n.path === selectedProject.path) return true;
      const np = (n.project || '').toLowerCase();
      if (np && (np === pidLower || np === pnameLower)) return true;
      const pathLower = n.path.toLowerCase();
      if (pathLower.startsWith(logsPrefix)) return true;
      if (vaultSubPrefix && pathLower.startsWith(vaultSubPrefix)) return true;
      if (canvasPathLower && pathLower === canvasPathLower) return true;
      if (n.isCanvas && pathLower.includes(pidLower)) return true;
      return false;
    });

    // Sort: Main project doc first, then canvas/prd, then logs newest first
    return matched.sort((a, b) => {
      const rank = (n: MemoryNode) => {
        if (n.id === selectedProject.nodeId) return 0;
        if (n.isCanvas || n.path.endsWith('.canvas')) return 1;
        if (n.type !== 'log') return 2;
        return 3;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return (b.updatedAt || b.path).localeCompare(a.updatedAt || a.path);
    });
  }, [selectedProject, allNodes]);

  const filteredProjectNodes = useMemo(() => {
    const q = fileFilter.trim().toLowerCase();
    return projectNodes.filter((n) => {
      const isCanvas = n.isCanvas || n.path.endsWith('.canvas');
      if (fileCategory === 'log' && n.type !== 'log') return false;
      if (fileCategory === 'canvas' && !isCanvas) return false;
      if (fileCategory === 'doc' && (n.type === 'log' || isCanvas)) return false;
      if (q) {
        return (
          n.title.toLowerCase().includes(q) ||
          n.path.toLowerCase().includes(q) ||
          (n.description || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [projectNodes, fileFilter, fileCategory]);

  // Build hierarchical folder tree matching actual file paths on disk
  const projectFileTree = useMemo(
    () => buildProjectFolderTree(filteredProjectNodes),
    [filteredProjectNodes]
  );

  const loadFileNode = useCallback(async (node: MemoryNode) => {
    setActiveFileNode(node);
    if (node.isCanvas || node.path.endsWith('.canvas')) {
      setFileContent('');
      setLoadingFile(false);
      return;
    }
    setLoadingFile(true);
    try {
      const res = await api.getNote(node.path);
      setFileContent(res.content);
      setFileVersion((v) => v + 1);
    } catch {
      setFileContent('# Unable to load file');
      setFileVersion((v) => v + 1);
    } finally {
      setLoadingFile(false);
    }
  }, []);

  // Auto-open the project's primary doc when entering a project workspace
  useEffect(() => {
    if (!selectedProject) {
      setActiveFileNode(null);
      setFileContent('');
      return;
    }
    setFileFilter('');
    setFileCategory('all');
    const mainNode =
      projectNodes.find((n) => n.id === selectedProject.nodeId) ||
      projectNodes.find((n) => !n.isCanvas && !n.path.endsWith('.canvas')) ||
      projectNodes[0] ||
      null;
    if (mainNode) {
      loadFileNode(mainNode);
    } else {
      setActiveFileNode(null);
    }
  }, [selectedProject?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredProjects = useMemo(() => {
    const q = projectSearch.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q) ||
        (p.status || '').toLowerCase().includes(q) ||
        (p.techStack || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [projects, projectSearch]);

  const filteredTasks =
    selectedProjectFilter === 'ALL'
      ? tasks
      : tasks.filter((t) => t.project === selectedProjectFilter);

  const todoTasks = filteredTasks.filter((t) => !t.done);
  const doneTasks = filteredTasks.filter((t) => t.done);

  const handleCreateLog = async () => {
    if (!logModalProject || !logTopic.trim()) return;
    const createdPath = await onCreateSessionLog(logModalProject, logTopic.trim(), logSummary.trim());
    setLogModalProject(null);
    setLogTopic('');
    setLogSummary('');
    if (createdPath && selectedProject && selectedProject.id === logModalProject) {
      // Load the newly created log directly in the inline editor
      setLoadingFile(true);
      try {
        const res = await api.getNote(createdPath);
        setActiveFileNode({
          id: createdPath.replace(/\.md$/, ''),
          path: createdPath,
          title: createdPath.split('/').pop()?.replace(/\.md$/, '') || createdPath,
          type: 'log',
          project: logModalProject,
          description: '',
          status: '',
          tags: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          inDegree: 0,
          outDegree: 0,
          wordCount: 0,
          isCanvas: false,
          outgoing: [],
          backlinks: [],
        });
        setFileContent(res.content);
        setFileVersion((v) => v + 1);
      } finally {
        setLoadingFile(false);
      }
    }
  };

  const logModalEl = logModalProject ? (
    <div
      onClick={() => setLogModalProject(null)}
      className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="rounded-xl bg-[#111318] border border-white/[0.14] p-5 w-full max-w-md space-y-3 shadow-2xl"
      >
        <h3 className="text-sm font-semibold text-zinc-100">
          New Session Log: {logModalProject}
        </h3>
        <input
          value={logTopic}
          onChange={(e) => setLogTopic(e.target.value)}
          placeholder="Topic (e.g. Canvas_Editor_Update)"
          className="w-full rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/25"
          autoFocus
        />
        <textarea
          rows={4}
          value={logSummary}
          onChange={(e) => setLogSummary(e.target.value)}
          placeholder="Session summary..."
          className="w-full rounded-lg bg-[#0a0b0f] border border-white/[0.1] px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-white/25"
        />
        <div className="flex justify-end gap-2">
          <button
            onClick={() => setLogModalProject(null)}
            className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-zinc-300 text-xs transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleCreateLog}
            className="px-3.5 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs transition cursor-pointer"
          >
            Create Log
          </button>
        </div>
      </div>
    </div>
  ) : null;

  // Dedicated Project Detail Workspace (All project nodes/logs + inline Edit/Preview)
  if (selectedProject) {
    const isCanvasSelected = Boolean(
      activeFileNode && (activeFileNode.isCanvas || activeFileNode.path.endsWith('.canvas'))
    );

    return (
      <div className="h-full w-full flex flex-col bg-[#0a0b0f] text-zinc-100 overflow-hidden">
        {/* Project Detail Header */}
        <div className="h-12 shrink-0 px-4 border-b border-white/[0.08] bg-[#111318] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              onClick={() => setSelectedProjectId(null)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs text-zinc-200 hover:text-white flex items-center gap-1.5 transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="size-3.5" />
              <span>Projects</span>
            </button>
            <FolderGit2 className="size-4 text-zinc-400 shrink-0" />
            <h2 className="text-sm font-semibold text-zinc-100 truncate">{selectedProject.name}</h2>
            {selectedProject.status && (
              <span className="hidden sm:inline text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/[0.08] max-w-44 truncate">
                {selectedProject.status}
              </span>
            )}
            <span className="text-[11px] font-mono text-zinc-500 shrink-0">
              {projectNodes.length} files
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={() => onUpdateActiveContext(selectedProject.id, 'Active focus set via NeuroVault')}
              className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-zinc-100 text-xs transition cursor-pointer"
            >
              Set Active
            </button>
            <button
              onClick={() => setLogModalProject(selectedProject.id)}
              className="px-2.5 py-1 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1 transition cursor-pointer"
            >
              <Plus className="size-3.5" />
              <span>New Log</span>
            </button>
            {selectedProject.directory && (
              <button
                onClick={() => onOpenTerminalInDir(selectedProject.directory)}
                className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 hover:text-zinc-100 transition cursor-pointer"
                title={`Open Terminal in ${selectedProject.directory}`}
              >
                <Terminal className="size-3.5" />
              </button>
            )}
            <button
              onClick={() => onFocusProject3D(selectedProject.nodeId)}
              className="px-2.5 py-1 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-zinc-100 text-xs flex items-center gap-1 transition cursor-pointer"
              title="Fly to Project in 3D"
            >
              <Crosshair className="size-3.5" />
              <span>3D</span>
            </button>
          </div>
        </div>

        {/* Split Body: Project Files/Logs List (Left) + Inline Markdown Editor/Preview (Right) */}
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Left File/Log List */}
          <div className="w-72 shrink-0 border-r border-white/[0.08] bg-[#0e1016] flex flex-col overflow-hidden">
            <div className="p-3 border-b border-white/[0.07] space-y-2">
              <div className="relative">
                <Search className="size-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={fileFilter}
                  onChange={(e) => setFileFilter(e.target.value)}
                  placeholder="Filter project files..."
                  className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#0a0b0f] border border-white/[0.09] text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
                />
              </div>

              <div className="grid grid-cols-4 gap-1 bg-white/[0.03] p-0.5 rounded-lg border border-white/[0.06] text-[10.5px]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'doc', label: 'Docs' },
                    { id: 'log', label: 'Logs' },
                    { id: 'canvas', label: 'Canvas' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setFileCategory(cat.id)}
                    className={`py-1 rounded-md font-medium transition cursor-pointer ${
                      fileCategory === cat.id
                        ? 'bg-white/[0.12] text-zinc-100'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {projectFileTree.length > 0 ? (
                projectFileTree.map((entry) => (
                  <ProjectTreeRow
                    key={entry.path}
                    entry={entry}
                    depth={0}
                    activePath={activeFileNode?.path || null}
                    onSelectFile={loadFileNode}
                  />
                ))
              ) : (
                <div className="py-8 text-center text-xs text-zinc-500">
                  No matching files in this project.
                </div>
              )}
            </div>
          </div>

          {/* Right Inline Editor / Preview Pane */}
          <div className="flex-1 min-w-0 h-full bg-[#080c14]">
            {loadingFile ? (
              <div className="h-full flex items-center justify-center text-xs font-mono text-zinc-500">
                Loading file...
              </div>
            ) : isCanvasSelected && activeFileNode ? (
              <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                <LayoutDashboard className="size-8 text-zinc-500" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-zinc-100">{activeFileNode.title}</div>
                  <div className="text-xs font-mono text-zinc-500">{activeFileNode.path}</div>
                </div>
                <button
                  onClick={() => onOpenCanvas(activeFileNode.path)}
                  className="px-4 py-1.5 rounded-lg bg-zinc-100 hover:bg-white text-zinc-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer"
                >
                  <LayoutDashboard className="size-3.5" />
                  <span>Open in Canvas Editor</span>
                </button>
              </div>
            ) : (
              <MarkdownEditor
                notePath={activeFileNode?.path || null}
                initialContent={fileContent}
                contentVersion={fileVersion}
                allNodes={allNodes}
                onSave={onSaveNote}
                onNavigateWikilink={(target) => {
                  const clean = target.replace(/\.md$/, '').trim();
                  const localMatch = projectNodes.find(
                    (n) =>
                      n.id === clean ||
                      n.id.endsWith('/' + clean) ||
                      n.title.toLowerCase() === clean.toLowerCase()
                  );
                  if (localMatch) {
                    loadFileNode(localMatch);
                  } else {
                    onNavigateWikilink(target);
                  }
                }}
              />
            )}
          </div>
        </div>

        {logModalEl}
      </div>
    );
  }

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#0a0b0f] text-zinc-100 space-y-5">
      {/* Active Context Banner */}
      <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-1.5 text-zinc-400 text-[11px] font-medium">
            <Zap className="size-3.5 text-zinc-400" />
            <span>Active Context</span>
            <span className="font-mono text-zinc-500">Active_Context.md</span>
          </div>
          <div className="text-sm font-semibold text-zinc-100 truncate">
            {activeContext.activeProject || 'No Active Project'}
          </div>
          <p className="text-xs text-zinc-400 line-clamp-2">{activeContext.status}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {tab === 'projects' && (
            <div className="relative">
              <Search className="size-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                value={projectSearch}
                onChange={(e) => setProjectSearch(e.target.value)}
                placeholder="Search projects..."
                className="pl-8 pr-3 py-1.5 w-48 sm:w-56 rounded-lg bg-[#0a0b0f] border border-white/[0.09] text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-white/25"
              />
            </div>
          )}

          <div className="flex items-center gap-1 bg-white/[0.04] p-0.5 rounded-lg border border-white/[0.08]">
            <button
              onClick={() => setTab('projects')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                tab === 'projects'
                  ? 'bg-white/[0.12] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Projects ({filteredProjects.length})
            </button>
            <button
              onClick={() => setTab('kanban')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition cursor-pointer ${
                tab === 'kanban'
                  ? 'bg-white/[0.12] text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Tasks ({tasks.length})
            </button>
          </div>
        </div>
      </div>

      {/* Projects Grid */}
      {tab === 'projects' && (
        filteredProjects.length === 0 ? (
          <div className="py-16 text-center text-xs text-zinc-500">
            No projects match &quot;{projectSearch.trim()}&quot;.
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredProjects.map((p) => {
            const pct = p.taskTotal > 0 ? Math.round((p.taskDone / p.taskTotal) * 100) : 0;
            return (
              <div
                key={p.nodeId}
                onClick={() => setSelectedProjectId(p.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedProjectId(p.id);
                  }
                }}
                className="rounded-xl bg-[#111318] hover:bg-[#151821] border border-white/[0.08] hover:border-white/[0.18] p-4 flex flex-col justify-between gap-3 transition cursor-pointer"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderGit2 className="size-4 text-zinc-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-zinc-100 truncate">{p.name}</h3>
                    </div>
                    {p.status && (
                      <span className="text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] text-zinc-300 border border-white/[0.08] shrink-0 max-w-28 truncate">
                        {p.status}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">{p.description}</p>

                  {p.techStack && p.techStack.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {p.techStack.map((t, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-[#0a0b0f] border border-white/[0.07] text-zinc-400"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {p.taskTotal > 0 && (
                    <div className="pt-1">
                      <div className="flex justify-between text-[10px] font-mono text-zinc-500 mb-1">
                        <span>Tasks</span>
                        <span className="tabular-nums">
                          {p.taskDone}/{p.taskTotal} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                        <div className="h-full bg-zinc-200 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2.5 border-t border-white/[0.07] flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-mono text-zinc-500">{p.logCount} logs</span>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => onUpdateActiveContext(p.id, `Active focus set via NeuroVault`)}
                      className="px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.07] text-zinc-300 hover:text-zinc-100 text-[11px] transition cursor-pointer"
                      title="Set as Active_Context Project"
                    >
                      Set Active
                    </button>
                    <button
                      onClick={() => setLogModalProject(p.id)}
                      aria-label={`Create session log for ${p.name}`}
                      className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-zinc-100 transition cursor-pointer"
                      title="Create Session Log"
                    >
                      <Plus className="size-3.5" />
                    </button>
                    {p.directory && (
                      <button
                        onClick={() => onOpenTerminalInDir(p.directory)}
                        aria-label={`Open terminal in ${p.directory}`}
                        className="p-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] text-zinc-300 hover:text-zinc-100 transition cursor-pointer"
                        title={`Open Terminal in ${p.directory}`}
                      >
                        <Terminal className="size-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => onFocusProject3D(p.nodeId)}
                      className="px-2 py-1 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-zinc-100 text-[11px] flex items-center gap-1 transition cursor-pointer"
                    >
                      <Crosshair className="size-3" />
                      <span>3D</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        )
      )}

      {/* Kanban Task Board */}
      {tab === 'kanban' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">Project</span>
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="rounded-lg bg-[#111318] border border-white/[0.1] px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-white/25"
            >
              <option value="ALL">All Projects ({tasks.length})</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Todo Column */}
            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-200">
                <span>To Do</span>
                <span className="font-mono text-zinc-500 tabular-nums">{todoTasks.length}</span>
              </div>
              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {todoTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onToggleTask(t.nodePath, t.lineNumber, true)}
                    className="p-3 rounded-lg bg-[#0a0b0f] hover:bg-white/[0.05] border border-white/[0.07] flex items-start gap-2.5 cursor-pointer transition"
                  >
                    <Circle className="size-4 text-zinc-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-200">{t.text}</div>
                      <div className="text-[10px] font-mono text-zinc-500 mt-1 truncate">
                        {t.project || 'Vault'} · {t.nodeTitle}
                      </div>
                    </div>
                  </div>
                ))}
                {todoTasks.length === 0 && (
                  <div className="text-xs text-zinc-500">All tasks completed.</div>
                )}
              </div>
            </div>

            {/* Done Column */}
            <div className="rounded-xl bg-[#111318] border border-white/[0.08] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-zinc-300">
                <span>Done</span>
                <span className="font-mono text-zinc-500 tabular-nums">{doneTasks.length}</span>
              </div>
              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {doneTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onToggleTask(t.nodePath, t.lineNumber, false)}
                    className="p-3 rounded-lg bg-[#0a0b0f]/70 hover:bg-white/[0.04] border border-white/[0.06] flex items-start gap-2.5 cursor-pointer transition"
                  >
                    <CheckCircle2 className="size-4 text-zinc-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-500 line-through">{t.text}</div>
                      <div className="text-[10px] font-mono text-zinc-600 mt-1 truncate">
                        {t.project || 'Vault'} · {t.nodeTitle}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {logModalEl}
    </div>
  );
};

interface ProjectTreeNode {
  name: string;
  path: string;
  isDir: boolean;
  fileCount: number;
  node?: MemoryNode;
  children: ProjectTreeNode[];
}

function buildProjectFolderTree(nodes: MemoryNode[]): ProjectTreeNode[] {
  const root: ProjectTreeNode = { name: '', path: '', isDir: true, fileCount: 0, children: [] };

  for (const n of nodes) {
    const parts = n.path.split('/').filter(Boolean);
    let cur = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      const isLast = i === parts.length - 1;
      const segPath = parts.slice(0, i + 1).join('/');
      if (isLast) {
        cur.children.push({
          name: part,
          path: segPath,
          isDir: false,
          fileCount: 1,
          node: n,
          children: [],
        });
      } else {
        let dir = cur.children.find((c) => c.isDir && c.name === part);
        if (!dir) {
          dir = { name: part, path: segPath, isDir: true, fileCount: 0, children: [] };
          cur.children.push(dir);
        }
        cur = dir;
      }
    }
  }

  const finalize = (item: ProjectTreeNode): number => {
    if (!item.isDir) return 1;
    let total = 0;
    for (const c of item.children) {
      total += finalize(c);
    }
    item.fileCount = total;
    item.children.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    return total;
  };
  finalize(root);
  return root.children;
}

const ProjectTreeRow: React.FC<{
  entry: ProjectTreeNode;
  depth: number;
  activePath: string | null;
  onSelectFile: (n: MemoryNode) => void;
}> = ({ entry, depth, activePath, onSelectFile }) => {
  const [open, setOpen] = useState(true);

  if (entry.isDir) {
    return (
      <div>
        <button
          onClick={() => setOpen((v) => !v)}
          style={{ paddingLeft: `${depth * 12 + 6}px` }}
          className="w-full flex items-center justify-between gap-1.5 py-1.5 pr-2 rounded-md hover:bg-white/[0.05] text-zinc-300 text-xs transition cursor-pointer"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {open ? (
              <ChevronDown className="size-3.5 text-zinc-500 shrink-0" />
            ) : (
              <ChevronRight className="size-3.5 text-zinc-500 shrink-0" />
            )}
            <Folder className="size-3.5 text-zinc-400 shrink-0" />
            <span className="truncate font-medium">{entry.name}</span>
          </span>
          <span className="text-[10px] font-mono text-zinc-500 tabular-nums shrink-0">
            {entry.fileCount}
          </span>
        </button>
        {open && (
          <div className="space-y-0.5">
            {entry.children.map((child) => (
              <ProjectTreeRow
                key={child.path}
                entry={child}
                depth={depth + 1}
                activePath={activePath}
                onSelectFile={onSelectFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  const n = entry.node!;
  const isSelected = activePath === n.path;
  const isCanvas = n.isCanvas || n.path.endsWith('.canvas');

  return (
    <button
      onClick={() => onSelectFile(n)}
      style={{ paddingLeft: `${depth * 12 + 20}px` }}
      title={n.path}
      className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2 rounded-md text-left text-xs transition cursor-pointer ${
        isSelected
          ? 'bg-white/[0.12] text-zinc-100 font-medium'
          : 'text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-200'
      }`}
    >
      <span className="flex items-center gap-1.5 min-w-0">
        {isCanvas ? (
          <LayoutDashboard className="size-3.5 text-zinc-400 shrink-0" />
        ) : (
          <FileText className="size-3.5 text-zinc-500 shrink-0" />
        )}
        <span className="truncate">{entry.name.replace(/\.md$/i, '')}</span>
      </span>
      <span className="text-[9.5px] font-mono uppercase text-zinc-500 shrink-0">
        {isCanvas ? 'canvas' : n.type}
      </span>
    </button>
  );
};

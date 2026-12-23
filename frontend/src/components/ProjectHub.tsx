import React, { useState } from 'react';
import {
  CheckCircle2,
  Circle,
  Crosshair,
  FolderGit2,
  Plus,
  Terminal,
  Zap,
} from 'lucide-react';
import type { ActiveContextInfo, ProjectSummary, TaskItem } from '../types';

interface ProjectHubProps {
  projects: ProjectSummary[];
  tasks: TaskItem[];
  activeContext: ActiveContextInfo;
  onFocusProject3D: (nodeId: string) => void;
  onOpenTerminalInDir: (dir: string) => void;
  onToggleTask: (nodePath: string, lineNumber: number, done: boolean) => Promise<void>;
  onUpdateActiveContext: (project: string, status: string) => Promise<void>;
  onCreateSessionLog: (project: string, topic: string, summary: string) => Promise<void>;
}

export const ProjectHub: React.FC<ProjectHubProps> = ({
  projects,
  tasks,
  activeContext,
  onFocusProject3D,
  onOpenTerminalInDir,
  onToggleTask,
  onUpdateActiveContext,
  onCreateSessionLog,
}) => {
  const [tab, setTab] = useState<'projects' | 'kanban'>('projects');
  const [logModalProject, setLogModalProject] = useState<string | null>(null);
  const [logTopic, setLogTopic] = useState('');
  const [logSummary, setLogSummary] = useState('');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('ALL');

  const filteredTasks =
    selectedProjectFilter === 'ALL'
      ? tasks
      : tasks.filter((t) => t.project === selectedProjectFilter);

  const todoTasks = filteredTasks.filter((t) => !t.done);
  const doneTasks = filteredTasks.filter((t) => t.done);

  const handleCreateLog = async () => {
    if (!logModalProject || !logTopic.trim()) return;
    await onCreateSessionLog(logModalProject, logTopic.trim(), logSummary.trim());
    setLogModalProject(null);
    setLogTopic('');
    setLogSummary('');
  };

  return (
    <div className="h-full overflow-y-auto p-6 bg-[#06080f] space-y-6">
      {/* Active Context Banner */}
      <div className="nv-glass rounded-2xl p-4 border-cyan-500/30 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-cyan-300 text-xs font-semibold uppercase tracking-wider">
            <Zap className="w-4 h-4" />
            <span>Active AI Context (`Active_Context.md`)</span>
          </div>
          <div className="text-sm font-semibold text-white truncate">
            {activeContext.activeProject || 'No Active Project'}
          </div>
          <p className="text-xs text-slate-400 line-clamp-2">{activeContext.status}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setTab('projects')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'projects'
                ? 'bg-white/[0.12] text-zinc-100 border border-white/15'
                : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            Projects ({projects.length})
          </button>
          <button
            onClick={() => setTab('kanban')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
              tab === 'kanban'
                ? 'bg-white/[0.12] text-zinc-100 border border-white/15'
                : 'bg-white/[0.04] text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            Kanban Tasks ({tasks.length})
          </button>
        </div>
      </div>

      {/* Projects Grid */}
      {tab === 'projects' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {projects.map((p) => {
            const pct = p.taskTotal > 0 ? Math.round((p.taskDone / p.taskTotal) * 100) : 0;
            return (
              <div
                key={p.nodeId}
                className="nv-glass rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-cyan-500/40 transition"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <FolderGit2 className="w-4 h-4 text-cyan-400 shrink-0" />
                      <h3 className="text-sm font-semibold text-slate-100 truncate">{p.name}</h3>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-slate-700 shrink-0 max-w-28 truncate">
                      {p.status}
                    </span>
                  </div>

                  <p className="text-xs text-slate-400 line-clamp-2 leading-relaxed">{p.description}</p>

                  {p.techStack && p.techStack.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {p.techStack.map((t, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-slate-300"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}

                  {p.taskTotal > 0 && (
                    <div className="pt-1">
                      <div className="flex justify-between text-[10px] text-slate-400 mb-1">
                        <span>Tasks</span>
                        <span>
                          {p.taskDone}/{p.taskTotal} ({pct}%)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div className="h-full bg-cyan-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-1.5">
                  <span className="text-[11px] text-slate-500">{p.logCount} logs</span>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => onUpdateActiveContext(p.id, `Active focus set via NeuroVault`)}
                      className="px-2 py-1 rounded-lg bg-slate-800/80 hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 text-[11px] cursor-pointer"
                      title="Set as Active_Context Project"
                    >
                      Set Active
                    </button>
                    <button
                      onClick={() => setLogModalProject(p.id)}
                      aria-label={`Create session log for ${p.name}`}
                      className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-zinc-300 cursor-pointer"
                      title="Create Session Log"
                    >
                      <Plus className="size-3.5" />
                    </button>
                    {p.directory && (
                      <button
                        onClick={() => onOpenTerminalInDir(p.directory)}
                        aria-label={`Open Fish terminal in ${p.directory}`}
                        className="p-1.5 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-cyan-300 cursor-pointer"
                        title={`Open Fish Terminal in ${p.directory}`}
                      >
                        <Terminal className="size-3.5" />
                      </button>
                    )}
                    <button
                      onClick={() => onFocusProject3D(p.nodeId)}
                      className="px-2 py-1 rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-zinc-100 text-[11px] flex items-center gap-1 cursor-pointer"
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
      )}

      {/* Kanban Task Board */}
      {tab === 'kanban' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">Filter Project:</span>
            <select
              value={selectedProjectFilter}
              onChange={(e) => setSelectedProjectFilter(e.target.value)}
              className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1 text-xs text-slate-100"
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
            <div className="nv-glass rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-amber-300 uppercase tracking-wider">
                <span>To Do</span>
                <span>{todoTasks.length}</span>
              </div>
              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {todoTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onToggleTask(t.nodePath, t.lineNumber, true)}
                    className="p-3 rounded-xl bg-slate-900/70 hover:bg-slate-800/80 border border-slate-800 flex items-start gap-2.5 cursor-pointer transition"
                  >
                    <Circle className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs text-slate-100">{t.text}</div>
                      <div className="text-[10px] text-slate-500 mt-1 truncate">
                        {t.project || 'Vault'} · {t.nodeTitle}
                      </div>
                    </div>
                  </div>
                ))}
                {todoTasks.length === 0 && <div className="text-xs text-slate-500">All tasks completed!</div>}
              </div>
            </div>

            {/* Done Column */}
            <div className="nv-glass rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-semibold text-emerald-300 uppercase tracking-wider">
                <span>Done</span>
                <span>{doneTasks.length}</span>
              </div>
              <div className="space-y-2 max-h-[55vh] overflow-y-auto">
                {doneTasks.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => onToggleTask(t.nodePath, t.lineNumber, false)}
                    className="p-3 rounded-xl bg-slate-900/40 hover:bg-slate-800/60 border border-slate-800/60 flex items-start gap-2.5 cursor-pointer transition"
                  >
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <div className="text-xs text-slate-400 line-through">{t.text}</div>
                      <div className="text-[10px] text-slate-500 mt-1 truncate">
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

      {/* Session Log Creator Modal */}
      {logModalProject && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="nv-glass rounded-2xl p-5 w-full max-w-md space-y-3 border-cyan-500/40">
            <h3 className="text-sm font-semibold text-zinc-100">New Session Log: {logModalProject}</h3>
            <input
              value={logTopic}
              onChange={(e) => setLogTopic(e.target.value)}
              placeholder="Topic (e.g. 3D_Brain_Shader_Upgrade)"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
            />
            <textarea
              rows={4}
              value={logSummary}
              onChange={(e) => setLogSummary(e.target.value)}
              placeholder="Session summary..."
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs text-slate-100"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setLogModalProject(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleCreateLog}
                className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                Create Log
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

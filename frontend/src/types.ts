export type GraphStyle =
  | 'normal'
  | 'galaxy'
  | 'sphere'
  | 'space'
  | 'brain'
  | 'helix'
  | 'tree'
  | 'orrery'
  | 'pulsar'
  | 'cosmicweb'
  | 'supernova'
  | 'binary'
  | 'torus'
  | 'lattice';

export type ViewMode = 'universe' | 'graph2d' | 'split' | 'canvas' | 'projects' | 'analytics';

export interface MemoryNode {
  id: string;
  path: string;
  title: string;
  type: 'moc' | 'project' | 'log' | 'prd' | 'concept' | 'agent' | 'note' | string;
  project: string;
  description: string;
  status: string;
  tags: string[];
  frontmatter?: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  inDegree: number;
  outDegree: number;
  wordCount: number;
  isCanvas: boolean;
  outgoing: string[];
  backlinks: string[];
}

export interface MemoryEdge {
  id: string;
  source: string;
  target: string;
  relationType: string;
  description: string;
  custom: boolean;
  weight: number;
  broken?: boolean;
}

export interface ProjectSummary {
  id: string;
  nodeId: string;
  name: string;
  path: string;
  status: string;
  description: string;
  directory: string;
  canvasPath: string;
  techStack: string[];
  logCount: number;
  taskTotal: number;
  taskDone: number;
  updatedAt: string;
}

export interface TaskItem {
  id: string;
  text: string;
  done: boolean;
  status: 'todo' | 'in_progress' | 'done';
  nodeId: string;
  nodePath: string;
  nodeTitle: string;
  project: string;
  lineNumber: number;
}

export interface BrokenLink {
  sourceId: string;
  sourcePath: string;
  targetRaw: string;
}

export interface HubStat {
  nodeId: string;
  title: string;
  type: string;
  degree: number;
}

export interface GraphAnalytics {
  totalNodes: number;
  totalEdges: number;
  orphanNodes: string[];
  brokenLinks: BrokenLink[];
  topHubs: HubStat[];
  projectCount: number;
  taskTotal: number;
  taskDone: number;
}

export interface ActiveContextInfo {
  activeProject: string;
  latestSession: string;
  status: string;
  lastUpdated: string;
  nodeId: string;
}

export interface CameraBookmark {
  id: string;
  name: string;
  style: GraphStyle;
  position: [number, number, number];
  target: [number, number, number];
}

export interface FileTreeNode {
  name: string;
  path: string;
  nodeId?: string;
  isDir: boolean;
  nodeType?: string;
  children?: FileTreeNode[];
}

export interface GraphData {
  vaultPath: string;
  vaultName: string;
  nodes: MemoryNode[];
  edges: MemoryEdge[];
  projects: ProjectSummary[];
  tasks: TaskItem[];
  analytics: GraphAnalytics;
  activeContext: ActiveContextInfo;
  bookmarks: CameraBookmark[];
  lastStyle?: GraphStyle;
  pinned?: string[];
  fileTree: FileTreeNode | null;
}

export interface RecentVaultEntry {
  path: string;
  name: string;
}

export interface PathResult {
  found: boolean;
  nodeIds: string[];
  edges: MemoryEdge[];
  hops: number;
}

export interface SearchMatch {
  nodeId: string;
  path: string;
  title: string;
  type: string;
  line: number;
  snippet: string;
}

export const NODE_TYPE_COLORS: Record<string, string> = {
  moc: '#f59e0b',      // amber gold
  project: '#22d3ee',  // electric cyan
  log: '#818cf8',      // indigo
  prd: '#f472b6',      // pink / magenta
  concept: '#34d399',  // emerald
  agent: '#fb7185',    // rose
  note: '#94a3b8',     // slate
};

export const RELATION_TYPES = [
  'references',
  'implements',
  'depends_on',
  'logs_for',
  'specifies',
  'inspired_by',
  'blocks',
  'indexes',
  'related_to',
  'custom',
] as const;

export const RELATION_COLORS: Record<string, string> = {
  implements: '#22d3ee',
  depends_on: '#f59e0b',
  blocks: '#ef4444',
  logs_for: '#818cf8',
  specifies: '#f472b6',
  inspired_by: '#a78bfa',
  indexes: '#34d399',
  references: '#475569',
  related_to: '#38bdf8',
  custom: '#e879f9',
};

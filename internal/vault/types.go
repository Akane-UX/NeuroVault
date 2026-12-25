package vault

import "time"

type Node struct {
	ID          string            `json:"id"`
	Path        string            `json:"path"`
	Title       string            `json:"title"`
	Type        string            `json:"type"`
	Project     string            `json:"project"`
	Description string            `json:"description"`
	Status      string            `json:"status"`
	Tags        []string          `json:"tags"`
	Frontmatter map[string]string `json:"frontmatter,omitempty"`
	CreatedAt   time.Time         `json:"createdAt"`
	UpdatedAt   time.Time         `json:"updatedAt"`
	InDegree    int               `json:"inDegree"`
	OutDegree   int               `json:"outDegree"`
	WordCount   int               `json:"wordCount"`
	IsCanvas    bool              `json:"isCanvas"`
	Outgoing    []string          `json:"outgoing"`
	Backlinks   []string          `json:"backlinks"`
}

type Edge struct {
	ID           string  `json:"id"`
	Source       string  `json:"source"`
	Target       string  `json:"target"`
	RelationType string  `json:"relationType"`
	Description  string  `json:"description"`
	Custom       bool    `json:"custom"`
	Weight       float64 `json:"weight"`
	Broken       bool    `json:"broken,omitempty"`
}

type ProjectSummary struct {
	ID          string    `json:"id"`
	NodeID      string    `json:"nodeId"`
	Name        string    `json:"name"`
	Path        string    `json:"path"`
	Status      string    `json:"status"`
	Description string    `json:"description"`
	Directory   string    `json:"directory"`
	CanvasPath  string    `json:"canvasPath"`
	TechStack   []string  `json:"techStack"`
	LogCount    int       `json:"logCount"`
	TaskTotal   int       `json:"taskTotal"`
	TaskDone    int       `json:"taskDone"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type TaskItem struct {
	ID         string `json:"id"`
	Text       string `json:"text"`
	Done       bool   `json:"done"`
	Status     string `json:"status"` // todo, in_progress, done
	NodeID     string `json:"nodeId"`
	NodePath   string `json:"nodePath"`
	NodeTitle  string `json:"nodeTitle"`
	Project    string `json:"project"`
	LineNumber int    `json:"lineNumber"`
}

type BrokenLink struct {
	SourceID   string `json:"sourceId"`
	SourcePath string `json:"sourcePath"`
	TargetRaw  string `json:"targetRaw"`
}

type HubStat struct {
	NodeID string `json:"nodeId"`
	Title  string `json:"title"`
	Type   string `json:"type"`
	Degree int    `json:"degree"`
}

type GraphAnalytics struct {
	TotalNodes   int          `json:"totalNodes"`
	TotalEdges   int          `json:"totalEdges"`
	OrphanNodes  []string     `json:"orphanNodes"`
	BrokenLinks  []BrokenLink `json:"brokenLinks"`
	TopHubs      []HubStat    `json:"topHubs"`
	ProjectCount int          `json:"projectCount"`
	TaskTotal    int          `json:"taskTotal"`
	TaskDone     int          `json:"taskDone"`
}

type ActiveContextInfo struct {
	ActiveProject string `json:"activeProject"`
	LatestSession string `json:"latestSession"`
	Status        string `json:"status"`
	LastUpdated   string `json:"lastUpdated"`
	NodeID        string `json:"nodeId"`
}

type CameraBookmark struct {
	ID       string     `json:"id"`
	Name     string     `json:"name"`
	Style    string     `json:"style"`
	Position [3]float64 `json:"position"`
	Target   [3]float64 `json:"target"`
}

type FileTreeNode struct {
	Name     string          `json:"name"`
	Path     string          `json:"path"`
	NodeID   string          `json:"nodeId,omitempty"`
	IsDir    bool            `json:"isDir"`
	NodeType string          `json:"nodeType,omitempty"`
	Children []*FileTreeNode `json:"children,omitempty"`
}

type GraphData struct {
	VaultPath     string            `json:"vaultPath"`
	VaultName     string            `json:"vaultName"`
	Nodes         []Node            `json:"nodes"`
	Edges         []Edge            `json:"edges"`
	Projects      []ProjectSummary  `json:"projects"`
	Tasks         []TaskItem        `json:"tasks"`
	Analytics     GraphAnalytics    `json:"analytics"`
	ActiveContext ActiveContextInfo `json:"activeContext"`
	Bookmarks     []CameraBookmark  `json:"bookmarks"`
	LastStyle     string            `json:"lastStyle,omitempty"`
	Pinned        []string          `json:"pinned,omitempty"`
	FileTree      *FileTreeNode     `json:"fileTree"`
}

type NodeMetaOverride struct {
	Description string   `json:"description,omitempty"`
	Type        string   `json:"type,omitempty"`
	Status      string   `json:"status,omitempty"`
	Tags        []string `json:"tags,omitempty"`
}

type RelationMeta struct {
	Source       string  `json:"source"`
	Target       string  `json:"target"`
	RelationType string  `json:"relationType"`
	Description  string  `json:"description"`
	Weight       float64 `json:"weight"`
}

type VaultMetaStore struct {
	Nodes     map[string]NodeMetaOverride `json:"nodes"`
	Relations map[string]RelationMeta     `json:"relations"`
	Bookmarks []CameraBookmark            `json:"bookmarks"`
	LastStyle string                      `json:"lastStyle,omitempty"`
	Pinned    []string                    `json:"pinned,omitempty"`
}

type RecentVaultEntry struct {
	Path string `json:"path"`
	Name string `json:"name"`
}

type PathResult struct {
	Found   bool     `json:"found"`
	NodeIDs []string `json:"nodeIds"`
	Edges   []Edge   `json:"edges"`
	Hops    int      `json:"hops"`
}

type VaultEvent struct {
	Type      string   `json:"type"`
	VaultPath string   `json:"vaultPath"`
	NodeIDs   []string `json:"nodeIds,omitempty"`
	Timestamp int64    `json:"timestamp"`
}

type SearchMatch struct {
	NodeID  string `json:"nodeId"`
	Path    string `json:"path"`
	Title   string `json:"title"`
	Type    string `json:"type"`
	Line    int    `json:"line"`
	Snippet string `json:"snippet"`
}

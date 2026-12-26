package vault

import (
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/fsnotify/fsnotify"
)

var (
	wikilinkRe   = regexp.MustCompile(`\[\[([^\[\]]+)\]\]`)
	tagRe        = regexp.MustCompile(`(?:^|\s)#([a-zA-Z0-9_\-/]+)`)
	taskRe       = regexp.MustCompile(`^\s*[-*]\s+\[([ xX~])\]\s+(.+)$`)
	datePrefixRe = regexp.MustCompile(`^(\d{4}-\d{2}-\d{2})`)
	dirRe        = regexp.MustCompile("(?i)Direktori[^:]*:\\s*`([^`]+)`")
	statusLineRe = regexp.MustCompile("(?i)\\*\\*Status\\*\\*:\\s*(.+)")
	techLineRe   = regexp.MustCompile("(?i)\\*\\*Tech Stack[^*]*\\*\\*:\\s*(.+)")
	canvasLinkRe = regexp.MustCompile(`\[\[([^\]]+\.canvas)\]\]`)
)

type Manager struct {
	mu            sync.RWMutex
	vaultPath     string
	meta          VaultMetaStore
	graph         GraphData
	watcher       *fsnotify.Watcher
	stopWatch     chan struct{}
	subscribers   map[chan VaultEvent]struct{}
	subMu         sync.RWMutex
	lastSelfWrite time.Time
}

func NewManager(initialPath string) (*Manager, error) {
	m := &Manager{
		subscribers: make(map[chan VaultEvent]struct{}),
	}
	if initialPath == "" {
		initialPath = ResolveDefaultVault()
	}
	if err := m.OpenVault(initialPath); err != nil {
		return nil, err
	}
	return m, nil
}

func ResolveDefaultVault() string {
	home, _ := os.UserHomeDir()
	candidates := []string{
		filepath.Join(home, "Documents", "Obsidian Vault", "AI_Memory"),
		filepath.Join(home, "Documents", "AI_Memory"),
	}
	for _, c := range candidates {
		if st, err := os.Stat(c); err == nil && st.IsDir() {
			return c
		}
	}
	demo := filepath.Join(home, ".local", "share", "neurovault", "demo-vault")
	_ = ensureDemoVault(demo)
	return demo
}

func (m *Manager) Subscribe() chan VaultEvent {
	ch := make(chan VaultEvent, 16)
	m.subMu.Lock()
	m.subscribers[ch] = struct{}{}
	m.subMu.Unlock()
	return ch
}

func (m *Manager) Unsubscribe(ch chan VaultEvent) {
	m.subMu.Lock()
	delete(m.subscribers, ch)
	m.subMu.Unlock()
	close(ch)
}

func (m *Manager) broadcast(evt VaultEvent) {
	m.subMu.RLock()
	defer m.subMu.RUnlock()
	for ch := range m.subscribers {
		select {
		case ch <- evt:
		default:
		}
	}
}

func (m *Manager) OpenVault(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	st, err := os.Stat(abs)
	if err != nil || !st.IsDir() {
		return fmt.Errorf("vault directory not found: %s", abs)
	}

	m.mu.Lock()
	m.stopWatcherLocked()
	m.vaultPath = abs
	m.loadMetaLocked()
	if err := m.rebuildLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	m.startWatcherLocked()
	m.mu.Unlock()

	m.broadcast(VaultEvent{
		Type:      "vault_switched",
		VaultPath: abs,
		Timestamp: time.Now().UnixMilli(),
	})
	return nil
}

func (m *Manager) Close() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.stopWatcherLocked()
}

func (m *Manager) VaultPath() string {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.vaultPath
}

func (m *Manager) GetGraph() GraphData {
	m.mu.RLock()
	defer m.mu.RUnlock()
	return m.graph
}

func (m *Manager) safeJoin(rel string) (string, error) {
	clean := filepath.Clean(strings.TrimPrefix(rel, "/"))
	if strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return "", errors.New("invalid path outside vault")
	}
	full := filepath.Join(m.vaultPath, clean)
	if !strings.HasPrefix(full, m.vaultPath) {
		return "", errors.New("path traversal blocked")
	}
	return full, nil
}

func (m *Manager) metaFilePathLocked() string {
	return filepath.Join(m.vaultPath, ".neurovault", "meta.json")
}

func (m *Manager) loadMetaLocked() {
	m.meta = VaultMetaStore{
		Nodes:     map[string]NodeMetaOverride{},
		Relations: map[string]RelationMeta{},
		Bookmarks: []CameraBookmark{},
	}
	b, err := os.ReadFile(m.metaFilePathLocked())
	if err != nil {
		return
	}
	_ = json.Unmarshal(b, &m.meta)
	if m.meta.Nodes == nil {
		m.meta.Nodes = map[string]NodeMetaOverride{}
	}
	if m.meta.Relations == nil {
		m.meta.Relations = map[string]RelationMeta{}
	}
}

func (m *Manager) saveMetaLocked() error {
	p := m.metaFilePathLocked()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	b, err := json.MarshalIndent(m.meta, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o644)
}

func (m *Manager) stopWatcherLocked() {
	if m.stopWatch != nil {
		close(m.stopWatch)
		m.stopWatch = nil
	}
	if m.watcher != nil {
		_ = m.watcher.Close()
		m.watcher = nil
	}
}

func (m *Manager) startWatcherLocked() {
	w, err := fsnotify.NewWatcher()
	if err != nil {
		return
	}
	_ = filepath.WalkDir(m.vaultPath, func(p string, d fs.DirEntry, err error) error {
		if err != nil || !d.IsDir() {
			return nil
		}
		name := d.Name()
		if shouldSkipDir(name) {
			return filepath.SkipDir
		}
		_ = w.Add(p)
		return nil
	})
	stop := make(chan struct{})
	m.watcher = w
	m.stopWatch = stop

	go func() {
		var watchMu sync.Mutex
		var timer *time.Timer
		changed := map[string]struct{}{}
		flush := func() {
			watchMu.Lock()
			if len(changed) == 0 {
				watchMu.Unlock()
				return
			}
			ids := make([]string, 0, len(changed))
			for id := range changed {
				ids = append(ids, id)
			}
			changed = map[string]struct{}{}
			watchMu.Unlock()

			m.mu.Lock()
			// Skip duplicate rebuild if this change came from our own SaveNote within 700ms
			if time.Since(m.lastSelfWrite) < 700*time.Millisecond {
				m.mu.Unlock()
				return
			}
			_ = m.rebuildLocked()
			vp := m.vaultPath
			m.mu.Unlock()
			m.broadcast(VaultEvent{
				Type:      "vault_updated",
				VaultPath: vp,
				NodeIDs:   ids,
				Timestamp: time.Now().UnixMilli(),
			})
		}
		for {
			select {
			case <-stop:
				watchMu.Lock()
				if timer != nil {
					timer.Stop()
				}
				watchMu.Unlock()
				return
			case ev, ok := <-w.Events:
				if !ok {
					return
				}
				if strings.Contains(ev.Name, string(filepath.Separator)+".neurovault") ||
					strings.Contains(ev.Name, string(filepath.Separator)+".obsidian") ||
					strings.Contains(ev.Name, string(filepath.Separator)+".git") {
					continue
				}
				if ev.Has(fsnotify.Create) {
					if st, err := os.Stat(ev.Name); err == nil && st.IsDir() && !shouldSkipDir(filepath.Base(ev.Name)) {
						_ = w.Add(ev.Name)
					}
				}
				ext := strings.ToLower(filepath.Ext(ev.Name))
				if ext != ".md" && ext != ".canvas" {
					continue
				}
				if rel, err := filepath.Rel(m.vaultPath, ev.Name); err == nil {
					watchMu.Lock()
					changed[relToNodeID(filepath.ToSlash(rel))] = struct{}{}
					if timer != nil {
						timer.Stop()
					}
					timer = time.AfterFunc(300*time.Millisecond, flush)
					watchMu.Unlock()
				}
			case _, ok := <-w.Errors:
				if !ok {
					return
				}
			}
		}
	}()
}

func shouldSkipDir(name string) bool {
	return name == ".git" || name == ".obsidian" || name == ".trash" ||
		name == ".neurovault" || name == "node_modules" || name == ".venv"
}

func relToNodeID(relSlash string) string {
	if strings.HasSuffix(strings.ToLower(relSlash), ".md") {
		return relSlash[:len(relSlash)-3]
	}
	return relSlash
}

type rawNote struct {
	node    Node
	rawLink []string
	content string
}

func (m *Manager) rebuildLocked() error {
	var raws []rawNote
	byID := map[string]int{}
	byBase := map[string]string{}
	byLowerBase := map[string]string{}
	var allTasks []TaskItem

	treeRoot := &FileTreeNode{
		Name:  filepath.Base(m.vaultPath),
		Path:  "",
		IsDir: true,
	}

	err := filepath.WalkDir(m.vaultPath, func(fullPath string, d fs.DirEntry, err error) error {
		if err != nil {
			return nil
		}
		if d.IsDir() {
			if fullPath != m.vaultPath && shouldSkipDir(d.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		ext := strings.ToLower(filepath.Ext(d.Name()))
		if ext != ".md" && ext != ".canvas" {
			if kind := mediaKindForExt(ext); kind != "" {
				if rel, err := filepath.Rel(m.vaultPath, fullPath); err == nil {
					insertFileTree(treeRoot, filepath.ToSlash(rel), "", kind)
				}
			}
			return nil
		}
		rel, err := filepath.Rel(m.vaultPath, fullPath)
		if err != nil {
			return nil
		}
		relSlash := filepath.ToSlash(rel)
		id := relToNodeID(relSlash)
		info, _ := d.Info()
		modTime := time.Now()
		if info != nil {
			modTime = info.ModTime()
		}

		b, err := os.ReadFile(fullPath)
		if err != nil {
			return nil
		}
		content := string(b)

		var node Node
		var links []string
		if ext == ".canvas" {
			node, links = parseCanvasNode(id, relSlash, content, modTime)
		} else {
			var noteTasks []TaskItem
			node, links, noteTasks = parseMarkdownNode(id, relSlash, content, modTime)
			allTasks = append(allTasks, noteTasks...)
		}

		// Apply user metadata overrides from .neurovault/meta.json
		if ov, ok := m.meta.Nodes[id]; ok {
			if ov.Description != "" {
				node.Description = ov.Description
			}
			if ov.Type != "" {
				node.Type = ov.Type
			}
			if ov.Status != "" {
				node.Status = ov.Status
			}
			if len(ov.Tags) > 0 {
				node.Tags = ov.Tags
			}
		}

		idx := len(raws)
		raws = append(raws, rawNote{node: node, rawLink: links, content: content})
		byID[id] = idx
		base := filepath.Base(id)
		if _, exists := byBase[base]; !exists {
			byBase[base] = id
		}
		lowerBase := strings.ToLower(base)
		if _, exists := byLowerBase[lowerBase]; !exists {
			byLowerBase[lowerBase] = id
		}

		insertFileTree(treeRoot, relSlash, id, node.Type)
		return nil
	})
	if err != nil {
		return err
	}

	sortFileTree(treeRoot)

	// Resolve wikilinks into edges
	edgeMap := map[string]*Edge{}
	var brokenLinks []BrokenLink
	outSet := map[string]map[string]struct{}{}
	inSet := map[string]map[string]struct{}{}

	resolveTarget := func(raw string) (string, bool) {
		t := strings.TrimSpace(raw)
		if idx := strings.Index(t, "|"); idx >= 0 {
			t = strings.TrimSpace(t[:idx])
		}
		if idx := strings.Index(t, "#"); idx >= 0 {
			t = strings.TrimSpace(t[:idx])
		}
		t = strings.TrimSuffix(t, ".md")
		t = strings.TrimPrefix(t, "/")
		if t == "" {
			return "", false
		}
		if _, ok := byID[t]; ok {
			return t, true
		}
		if id, ok := byBase[filepath.Base(t)]; ok {
			return id, true
		}
		if id, ok := byLowerBase[strings.ToLower(filepath.Base(t))]; ok {
			return id, true
		}
		return t, false
	}

	for i := range raws {
		src := raws[i].node.ID
		if outSet[src] == nil {
			outSet[src] = map[string]struct{}{}
		}
		for _, rl := range raws[i].rawLink {
			targetID, ok := resolveTarget(rl)
			if !ok {
				if targetID != "" && !strings.HasSuffix(targetID, ".py") && !strings.HasSuffix(targetID, ".png") {
					brokenLinks = append(brokenLinks, BrokenLink{
						SourceID:   src,
						SourcePath: raws[i].node.Path,
						TargetRaw:  rl,
					})
				}
				continue
			}
			if targetID == src {
				continue
			}
			outSet[src][targetID] = struct{}{}
			if inSet[targetID] == nil {
				inSet[targetID] = map[string]struct{}{}
			}
			inSet[targetID][src] = struct{}{}

			edgeKey := src + "->" + targetID
			if _, exists := edgeMap[edgeKey]; !exists {
				srcNode := raws[i].node
				dstNode := raws[byID[targetID]].node
				relType, desc := inferRelation(srcNode, dstNode)
				edgeMap[edgeKey] = &Edge{
					ID:           edgeKey,
					Source:       src,
					Target:       targetID,
					RelationType: relType,
					Description:  desc,
					Weight:       1.0,
				}
			}
		}
	}

	// Merge custom relations from .neurovault/meta.json
	for key, rm := range m.meta.Relations {
		if _, okS := byID[rm.Source]; !okS {
			continue
		}
		if _, okT := byID[rm.Target]; !okT {
			continue
		}
		w := rm.Weight
		if w <= 0 {
			w = 1.0
		}
		if e, exists := edgeMap[key]; exists {
			if rm.RelationType != "" {
				e.RelationType = rm.RelationType
			}
			if rm.Description != "" {
				e.Description = rm.Description
			}
			e.Weight = w
			e.Custom = true
		} else {
			edgeMap[key] = &Edge{
				ID:           key,
				Source:       rm.Source,
				Target:       rm.Target,
				RelationType: nonEmpty(rm.RelationType, "related_to"),
				Description:  rm.Description,
				Weight:       w,
				Custom:       true,
			}
			if outSet[rm.Source] == nil {
				outSet[rm.Source] = map[string]struct{}{}
			}
			outSet[rm.Source][rm.Target] = struct{}{}
			if inSet[rm.Target] == nil {
				inSet[rm.Target] = map[string]struct{}{}
			}
			inSet[rm.Target][rm.Source] = struct{}{}
		}
	}

	// Build final nodes & compute degrees
	nodes := make([]Node, 0, len(raws))
	var orphans []string
	var hubs []HubStat
	logCounts := map[string]int{}
	taskStats := map[string][2]int{}

	for _, t := range allTasks {
		if t.Project != "" {
			st := taskStats[t.Project]
			st[0]++
			if t.Done {
				st[1]++
			}
			taskStats[t.Project] = st
		}
	}

	for i := range raws {
		n := raws[i].node
		for t := range outSet[n.ID] {
			n.Outgoing = append(n.Outgoing, t)
		}
		for s := range inSet[n.ID] {
			n.Backlinks = append(n.Backlinks, s)
		}
		sort.Strings(n.Outgoing)
		sort.Strings(n.Backlinks)
		n.OutDegree = len(n.Outgoing)
		n.InDegree = len(n.Backlinks)
		if n.Type == "log" && n.Project != "" {
			logCounts[n.Project]++
		}
		deg := n.InDegree + n.OutDegree
		if deg == 0 {
			orphans = append(orphans, n.ID)
		}
		hubs = append(hubs, HubStat{
			NodeID: n.ID,
			Title:  n.Title,
			Type:   n.Type,
			Degree: deg,
		})
		nodes = append(nodes, n)
	}

	sort.Slice(nodes, func(i, j int) bool {
		return nodes[i].UpdatedAt.After(nodes[j].UpdatedAt)
	})
	sort.Slice(hubs, func(i, j int) bool {
		return hubs[i].Degree > hubs[j].Degree
	})
	if len(hubs) > 12 {
		hubs = hubs[:12]
	}

	edges := make([]Edge, 0, len(edgeMap))
	for _, e := range edgeMap {
		edges = append(edges, *e)
	}
	sort.Slice(edges, func(i, j int) bool { return edges[i].ID < edges[j].ID })

	// Build Project Summaries
	var projects []ProjectSummary
	for i := range raws {
		n := raws[i].node
		if n.Type != "project" {
			continue
		}
		content := raws[i].content
		ps := ProjectSummary{
			ID:          n.Project,
			NodeID:      n.ID,
			Name:        n.Title,
			Path:        n.Path,
			Status:      nonEmpty(n.Status, "Active"),
			Description: n.Description,
			LogCount:    logCounts[n.Project],
			TaskTotal:   taskStats[n.Project][0],
			TaskDone:    taskStats[n.Project][1],
			UpdatedAt:   n.UpdatedAt,
		}
		if m := dirRe.FindStringSubmatch(content); len(m) > 1 {
			ps.Directory = strings.TrimSpace(m[1])
		}
		if m := canvasLinkRe.FindStringSubmatch(content); len(m) > 1 {
			ps.CanvasPath = strings.TrimSpace(m[1])
		}
		if m := techLineRe.FindStringSubmatch(content); len(m) > 1 {
			parts := strings.FieldsFunc(m[1], func(r rune) bool { return r == ',' || r == '+' || r == '|' })
			for _, p := range parts {
				clean := strings.TrimSpace(strings.Trim(p, "`*"))
				if clean != "" && len(clean) < 36 && len(ps.TechStack) < 6 {
					ps.TechStack = append(ps.TechStack, clean)
				}
			}
		}
		projects = append(projects, ps)
	}
	sort.Slice(projects, func(i, j int) bool {
		return projects[i].UpdatedAt.After(projects[j].UpdatedAt)
	})

	// Parse Active_Context.md
	activeCtx := ActiveContextInfo{NodeID: "Active_Context"}
	if idx, ok := byID["Active_Context"]; ok {
		activeCtx = parseActiveContext(raws[idx].content)
	}

	taskDone := 0
	for _, t := range allTasks {
		if t.Done {
			taskDone++
		}
	}

	m.graph = GraphData{
		VaultPath: m.vaultPath,
		VaultName: filepath.Base(m.vaultPath),
		Nodes:     nodes,
		Edges:     edges,
		Projects:  projects,
		Tasks:     allTasks,
		Analytics: GraphAnalytics{
			TotalNodes:   len(nodes),
			TotalEdges:   len(edges),
			OrphanNodes:  orphans,
			BrokenLinks:  brokenLinks,
			TopHubs:      hubs,
			ProjectCount: len(projects),
			TaskTotal:    len(allTasks),
			TaskDone:     taskDone,
		},
		ActiveContext: activeCtx,
		Bookmarks:     m.meta.Bookmarks,
		LastStyle:     m.meta.LastStyle,
		Pinned:        m.meta.Pinned,
		FileTree:      treeRoot,
	}
	return nil
}

func parseMarkdownNode(id, relSlash, content string, modTime time.Time) (Node, []string, []TaskItem) {
	fm, body := parseFrontmatter(content)
	base := filepath.Base(id)
	title := base
	var description string
	var status string
	var tasks []TaskItem

	nodeType, project := classifyPath(relSlash, fm)

	lines := strings.Split(body, "\n")
	inCode := false
	for idx, rawLine := range lines {
		line := strings.TrimSpace(rawLine)
		if strings.HasPrefix(line, "```") {
			inCode = !inCode
			continue
		}
		if inCode {
			continue
		}
		if strings.HasPrefix(line, "# ") && title == base {
			title = strings.TrimSpace(strings.TrimPrefix(line, "# "))
		}
		if status == "" {
			if m := statusLineRe.FindStringSubmatch(line); len(m) > 1 {
				status = strings.TrimSpace(strings.Trim(m[1], "`*"))
				if len(status) > 64 {
					status = status[:64]
				}
			}
		}
		if description == "" && line != "" &&
			!strings.HasPrefix(line, "#") &&
			!strings.HasPrefix(line, "---") &&
			!strings.HasPrefix(line, "- **") &&
			!strings.HasPrefix(line, "**Backlinks**") &&
			!strings.HasPrefix(line, "**Tags**") &&
			!strings.HasPrefix(line, "> [!") {
			clean := strings.TrimPrefix(line, "> ")
			clean = strings.ReplaceAll(clean, "**", "")
			if len(clean) > 18 {
				if len(clean) > 220 {
					clean = clean[:217] + "..."
				}
				description = clean
			}
		}
		if m := taskRe.FindStringSubmatch(rawLine); len(m) > 2 {
			mark := m[1]
			done := mark == "x" || mark == "X"
			tStatus := "todo"
			if done {
				tStatus = "done"
			} else if mark == "~" {
				tStatus = "in_progress"
			}
			tasks = append(tasks, TaskItem{
				ID:         fmt.Sprintf("%s:%d", id, idx+1),
				Text:       StripEmojis(strings.TrimSpace(m[2])),
				Done:       done,
				Status:     tStatus,
				NodeID:     id,
				NodePath:   relSlash,
				NodeTitle:  StripEmojis(title),
				Project:    StripEmojis(project),
				LineNumber: idx + 1,
			})
		}
	}

	if d := fm["description"]; d != "" {
		description = d
	}
	if s := fm["status"]; s != "" {
		status = s
	}

	// Extract tags
	tagSet := map[string]struct{}{}
	for _, m := range tagRe.FindAllStringSubmatch(body, -1) {
		if len(m) > 1 {
			tagSet[strings.ToLower(m[1])] = struct{}{}
		}
	}
	if fmTags := fm["tags"]; fmTags != "" {
		for _, p := range strings.FieldsFunc(fmTags, func(r rune) bool { return r == ',' || r == ' ' || r == '[' || r == ']' }) {
			p = strings.TrimPrefix(strings.TrimSpace(p), "#")
			if p != "" {
				tagSet[strings.ToLower(p)] = struct{}{}
			}
		}
	}
	tags := make([]string, 0, len(tagSet))
	for t := range tagSet {
		tags = append(tags, t)
	}
	sort.Strings(tags)

	// Extract wikilinks
	var links []string
	for _, m := range wikilinkRe.FindAllStringSubmatch(content, -1) {
		if len(m) > 1 {
			links = append(links, m[1])
		}
	}

	created := modTime
	if m := datePrefixRe.FindStringSubmatch(base); len(m) > 1 {
		if parsed, err := time.Parse("2006-01-02", m[1]); err == nil {
			created = parsed
		}
	}

	words := len(strings.Fields(body))
	cleanTitle := StripEmojis(title)
	if cleanTitle == "" {
		cleanTitle = base
	}
	return Node{
		ID:          id,
		Path:        relSlash,
		Title:       cleanTitle,
		Type:        nodeType,
		Project:     StripEmojis(project),
		Description: StripEmojis(nonEmpty(description, "Markdown memory node in "+relSlash)),
		Status:      StripEmojis(status),
		Tags:        tags,
		Frontmatter: fm,
		CreatedAt:   created,
		UpdatedAt:   modTime,
		WordCount:   words,
	}, links, tasks
}

func parseCanvasNode(id, relSlash, content string, modTime time.Time) (Node, []string) {
	base := strings.TrimSuffix(filepath.Base(id), ".canvas")
	var links []string
	var parsed struct {
		Nodes []struct {
			Type string `json:"type"`
			Text string `json:"text"`
			File string `json:"file"`
		} `json:"nodes"`
	}
	_ = json.Unmarshal([]byte(content), &parsed)
	for _, n := range parsed.Nodes {
		if n.Type == "file" && n.File != "" {
			links = append(links, n.File)
		}
		if n.Text != "" {
			for _, m := range wikilinkRe.FindAllStringSubmatch(n.Text, -1) {
				if len(m) > 1 {
					links = append(links, m[1])
				}
			}
		}
	}
	return Node{
		ID:          id,
		Path:        relSlash,
		Title:       base + " (PRD Canvas)",
		Type:        "prd",
		Project:     base,
		Description: fmt.Sprintf("Obsidian Visual PRD Canvas containing %d nodes.", len(parsed.Nodes)),
		Tags:        []string{"canvas", "prd"},
		CreatedAt:   modTime,
		UpdatedAt:   modTime,
		IsCanvas:    true,
	}, links
}

func parseFrontmatter(content string) (map[string]string, string) {
	fm := map[string]string{}
	if !strings.HasPrefix(content, "---\n") && !strings.HasPrefix(content, "---\r\n") {
		return fm, content
	}
	rest := content[4:]
	end := strings.Index(rest, "\n---")
	if end < 0 {
		return fm, content
	}
	block := rest[:end]
	body := rest[end+4:]
	for _, line := range strings.Split(block, "\n") {
		if idx := strings.Index(line, ":"); idx > 0 {
			k := strings.ToLower(strings.TrimSpace(line[:idx]))
			v := strings.Trim(strings.TrimSpace(line[idx+1:]), `"'`)
			if k != "" && v != "" {
				fm[k] = v
			}
		}
	}
	return fm, body
}

func classifyPath(relSlash string, fm map[string]string) (string, string) {
	if t := strings.ToLower(fm["type"]); t != "" {
		return t, fm["project"]
	}
	parts := strings.Split(relSlash, "/")
	base := strings.TrimSuffix(filepath.Base(relSlash), ".md")
	lower := strings.ToLower(base)

	if len(parts) >= 2 && strings.EqualFold(parts[0], "Projects") {
		return "project", base
	}
	if len(parts) >= 3 && strings.EqualFold(parts[0], "Logs") {
		return "log", parts[1]
	}
	if len(parts) >= 2 && strings.EqualFold(parts[0], "Canvas") {
		return "prd", strings.TrimSuffix(base, ".canvas")
	}
	if strings.Contains(lower, "index") || strings.Contains(lower, "active_context") || strings.Contains(lower, "rules") {
		return "moc", ""
	}
	if strings.Contains(lower, "agent") {
		return "agent", ""
	}
	if len(parts) >= 2 {
		return "concept", parts[0]
	}
	return "note", fm["project"]
}

func inferRelation(src, dst Node) (string, string) {
	if src.Type == "log" && dst.Type == "project" {
		return "logs_for", fmt.Sprintf("Session log documenting progress on %s.", dst.Title)
	}
	if src.Type == "project" && dst.Type == "prd" {
		return "implements", fmt.Sprintf("Project architecture & implementation linked to %s.", dst.Title)
	}
	if src.Type == "prd" && dst.Type == "project" {
		return "specifies", fmt.Sprintf("Product requirements blueprint for %s.", dst.Title)
	}
	if src.Type == "moc" {
		return "indexes", fmt.Sprintf("Central index link to %s.", dst.Title)
	}
	return "references", fmt.Sprintf("Linked via [[%s]] from %s.", dst.Title, src.Title)
}

func parseActiveContext(content string) ActiveContextInfo {
	info := ActiveContextInfo{NodeID: "Active_Context"}
	for _, line := range strings.Split(content, "\n") {
		l := strings.TrimSpace(line)
		switch {
		case strings.Contains(l, "**Active Project**:"):
			info.ActiveProject = StripEmojis(strings.TrimSpace(strings.SplitN(l, "**Active Project**:", 2)[1]))
		case strings.Contains(l, "**Latest Session**:"):
			info.LatestSession = StripEmojis(strings.TrimSpace(strings.SplitN(l, "**Latest Session**:", 2)[1]))
		case strings.Contains(l, "**Status**:"):
			info.Status = StripEmojis(strings.TrimSpace(strings.SplitN(l, "**Status**:", 2)[1]))
		case strings.Contains(l, "**Last Updated**:"):
			info.LastUpdated = StripEmojis(strings.TrimSpace(strings.SplitN(l, "**Last Updated**:", 2)[1]))
		}
	}
	return info
}

func insertFileTree(root *FileTreeNode, relSlash, nodeID, nodeType string) {
	parts := strings.Split(relSlash, "/")
	cur := root
	acc := ""
	for i, p := range parts {
		if acc == "" {
			acc = p
		} else {
			acc = acc + "/" + p
		}
		isLeaf := i == len(parts)-1
		var found *FileTreeNode
		for _, c := range cur.Children {
			if c.Name == p && c.IsDir == !isLeaf {
				found = c
				break
			}
		}
		if found == nil {
			found = &FileTreeNode{
				Name:  p,
				Path:  acc,
				IsDir: !isLeaf,
			}
			if isLeaf {
				found.NodeID = nodeID
				found.NodeType = nodeType
			}
			cur.Children = append(cur.Children, found)
		}
		cur = found
	}
}

func sortFileTree(node *FileTreeNode) {
	sort.Slice(node.Children, func(i, j int) bool {
		if node.Children[i].IsDir != node.Children[j].IsDir {
			return node.Children[i].IsDir
		}
		return strings.ToLower(node.Children[i].Name) < strings.ToLower(node.Children[j].Name)
	})
	for _, c := range node.Children {
		if c.IsDir {
			sortFileTree(c)
		}
	}
}

// --- CRUD & Power-Up Operations ---

func (m *Manager) GetNote(relPath string) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	full, err := m.safeJoin(relPath)
	if err != nil {
		return "", err
	}
	b, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

func (m *Manager) SaveNote(relPath, content string) error {
	m.mu.Lock()
	full, err := m.safeJoin(relPath)
	if err != nil {
		m.mu.Unlock()
		return err
	}
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		m.mu.Unlock()
		return err
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		m.mu.Unlock()
		return err
	}
	m.lastSelfWrite = time.Now()
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()

	m.broadcast(VaultEvent{
		Type:      "vault_updated",
		VaultPath: vp,
		NodeIDs:   []string{relToNodeID(filepath.ToSlash(relPath))},
		Timestamp: time.Now().UnixMilli(),
	})
	return nil
}

func (m *Manager) DeleteNote(relPath string) error {
	m.mu.Lock()
	full, err := m.safeJoin(relPath)
	if err != nil {
		m.mu.Unlock()
		return err
	}
	if err := os.Remove(full); err != nil {
		m.mu.Unlock()
		return err
	}
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) UpdateNodeMeta(nodeID string, ov NodeMetaOverride) error {
	m.mu.Lock()
	m.meta.Nodes[nodeID] = ov
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, NodeIDs: []string{nodeID}, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) UpsertRelation(rm RelationMeta) error {
	if rm.Source == "" || rm.Target == "" || rm.Source == rm.Target {
		return errors.New("invalid relation source/target")
	}
	if rm.Weight <= 0 {
		rm.Weight = 1.0
	}
	key := rm.Source + "->" + rm.Target
	m.mu.Lock()
	m.meta.Relations[key] = rm
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, NodeIDs: []string{rm.Source, rm.Target}, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) DeleteRelation(source, target string) error {
	key := source + "->" + target
	m.mu.Lock()
	delete(m.meta.Relations, key)
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) SaveBookmarks(bms []CameraBookmark) error {
	m.mu.Lock()
	m.meta.Bookmarks = bms
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	m.graph.Bookmarks = bms
	m.mu.Unlock()
	return nil
}

func (m *Manager) SaveLastStyle(style string) error {
	m.mu.Lock()
	m.meta.LastStyle = strings.TrimSpace(style)
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return err
	}
	m.graph.LastStyle = m.meta.LastStyle
	m.mu.Unlock()
	return nil
}

func (m *Manager) TogglePin(nodeID string) ([]string, error) {
	id := strings.TrimSpace(nodeID)
	if id == "" {
		return nil, fmt.Errorf("empty node id")
	}
	m.mu.Lock()
	found := false
	next := make([]string, 0, len(m.meta.Pinned)+1)
	for _, p := range m.meta.Pinned {
		if p == id {
			found = true
			continue
		}
		next = append(next, p)
	}
	if !found {
		next = append([]string{id}, next...)
	}
	m.meta.Pinned = next
	if err := m.saveMetaLocked(); err != nil {
		m.mu.Unlock()
		return nil, err
	}
	m.graph.Pinned = next
	m.mu.Unlock()
	return next, nil
}

func recentVaultsFile() string {
	cfg, err := os.UserConfigDir()
	if err != nil || cfg == "" {
		home, _ := os.UserHomeDir()
		cfg = filepath.Join(home, ".config")
	}
	return filepath.Join(cfg, "neurovault", "recent_vaults.json")
}

func RecordRecentVault(vaultPath string) {
	clean := filepath.Clean(strings.TrimSpace(vaultPath))
	if clean == "" || clean == "." {
		return
	}
	list := GetRecentVaults()
	out := []RecentVaultEntry{{Path: clean, Name: filepath.Base(clean)}}
	for _, item := range list {
		if filepath.Clean(item.Path) == clean {
			continue
		}
		out = append(out, item)
		if len(out) >= 8 {
			break
		}
	}
	p := recentVaultsFile()
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return
	}
	if b, err := json.MarshalIndent(out, "", "  "); err == nil {
		_ = os.WriteFile(p, b, 0o644)
	}
}

func GetRecentVaults() []RecentVaultEntry {
	b, err := os.ReadFile(recentVaultsFile())
	if err != nil {
		return []RecentVaultEntry{}
	}
	var list []RecentVaultEntry
	if err := json.Unmarshal(b, &list); err != nil {
		return []RecentVaultEntry{}
	}
	out := make([]RecentVaultEntry, 0, len(list))
	for _, item := range list {
		if st, err := os.Stat(item.Path); err == nil && st.IsDir() {
			out = append(out, item)
		}
	}
	return out
}

// SearchContent performs a case-insensitive full-text search across all indexed vault files.
func (m *Manager) SearchContent(query string, limit int) []SearchMatch {
	q := strings.ToLower(strings.TrimSpace(query))
	if q == "" {
		return []SearchMatch{}
	}
	if limit <= 0 || limit > 200 {
		limit = 60
	}

	m.mu.RLock()
	vaultPath := m.vaultPath
	nodes := make([]Node, len(m.graph.Nodes))
	copy(nodes, m.graph.Nodes)
	m.mu.RUnlock()

	results := make([]SearchMatch, 0, 24)
	for _, n := range nodes {
		if len(results) >= limit {
			break
		}
		full := filepath.Join(vaultPath, filepath.FromSlash(n.Path))
		raw, err := os.ReadFile(full)
		if err != nil {
			continue
		}
		lines := strings.Split(string(raw), "\n")
		fileMatches := 0
		for idx, line := range lines {
			lower := strings.ToLower(line)
			pos := strings.Index(lower, q)
			if pos < 0 {
				continue
			}
			snippet := strings.TrimSpace(line)
			if len(snippet) > 160 {
				start := pos - 48
				if start < 0 {
					start = 0
				}
				end := start + 150
				if end > len(line) {
					end = len(line)
				}
				snippet = strings.TrimSpace(line[start:end])
				if start > 0 {
					snippet = "..." + snippet
				}
				if end < len(line) {
					snippet = snippet + "..."
				}
			}
			results = append(results, SearchMatch{
				NodeID:  n.ID,
				Path:    n.Path,
				Title:   n.Title,
				Type:    n.Type,
				Line:    idx + 1,
				Snippet: snippet,
			})
			fileMatches++
			if fileMatches >= 3 || len(results) >= limit {
				break
			}
		}
	}
	return results
}

func (m *Manager) ToggleTask(relPath string, lineNumber int, done bool) error {
	m.mu.Lock()
	full, err := m.safeJoin(relPath)
	if err != nil {
		m.mu.Unlock()
		return err
	}
	b, err := os.ReadFile(full)
	if err != nil {
		m.mu.Unlock()
		return err
	}
	lines := strings.Split(string(b), "\n")
	// Adjust for frontmatter lines if present
	offset := 0
	if strings.HasPrefix(string(b), "---\n") {
		if end := strings.Index(string(b)[4:], "\n---"); end >= 0 {
			offset = strings.Count(string(b)[:end+8], "\n")
		}
	}
	targetIdx := lineNumber - 1 + offset
	if targetIdx < 0 || targetIdx >= len(lines) {
		targetIdx = lineNumber - 1
	}
	if targetIdx >= 0 && targetIdx < len(lines) {
		if done {
			lines[targetIdx] = strings.Replace(lines[targetIdx], "[ ]", "[x]", 1)
			lines[targetIdx] = strings.Replace(lines[targetIdx], "[~]", "[x]", 1)
		} else {
			lines[targetIdx] = strings.Replace(lines[targetIdx], "[x]", "[ ]", 1)
			lines[targetIdx] = strings.Replace(lines[targetIdx], "[X]", "[ ]", 1)
		}
	}
	if err := os.WriteFile(full, []byte(strings.Join(lines, "\n")), 0o644); err != nil {
		m.mu.Unlock()
		return err
	}
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) UpdateActiveContext(projectName, status string) error {
	m.mu.Lock()
	full, err := m.safeJoin("Active_Context.md")
	if err != nil {
		m.mu.Unlock()
		return err
	}
	today := time.Now().Format("2006-01-02")
	b, err := os.ReadFile(full)
	var content string
	if err != nil {
		content = fmt.Sprintf("- **Last Updated**: %s (NeuroVault)\n- **Active Project**: [[Projects/%s|%s]]\n- **Status**: %s\n", today, projectName, projectName, status)
	} else {
		lines := strings.Split(string(b), "\n")
		for i, l := range lines {
			if strings.Contains(l, "**Last Updated**:") {
				lines[i] = fmt.Sprintf("- **Last Updated**: %s (NeuroVault)", today)
			} else if strings.Contains(l, "**Active Project**:") && projectName != "" {
				lines[i] = fmt.Sprintf("- **Active Project**: [[Projects/%s|%s]]", projectName, projectName)
			} else if strings.Contains(l, "**Status**:") && status != "" {
				lines[i] = fmt.Sprintf("- **Status**: %s", status)
			}
		}
		content = strings.Join(lines, "\n")
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		m.mu.Unlock()
		return err
	}
	m.lastSelfWrite = time.Now()
	_ = m.rebuildLocked()
	vp := m.vaultPath
	m.mu.Unlock()
	m.broadcast(VaultEvent{Type: "vault_updated", VaultPath: vp, NodeIDs: []string{"Active_Context"}, Timestamp: time.Now().UnixMilli()})
	return nil
}

func (m *Manager) CreateSessionLog(projectName, topic, summary string) (string, error) {
	if projectName == "" || topic == "" {
		return "", errors.New("projectName and topic are required")
	}
	today := time.Now().Format("2006-01-02")
	safeTopic := regexp.MustCompile(`[^a-zA-Z0-9_\-]+`).ReplaceAllString(strings.ReplaceAll(strings.TrimSpace(topic), " ", "_"), "")
	if safeTopic == "" {
		safeTopic = "Update"
	}
	rel := fmt.Sprintf("Logs/%s/%s_%s.md", projectName, today, safeTopic)
	content := fmt.Sprintf(`# %s — %s (%s)

- **Tanggal**: %s
- **Proyek**: [[Projects/%s|%s]]

## Ringkasan
%s

## Tasks
- [ ] Verifikasi perubahan dan update dokumentasi

---
**Backlinks**: [[00_Memory_Index]] | [[Active_Context]] | [[Projects/%s|%s]]
`, projectName, topic, today, today, projectName, projectName, nonEmpty(summary, "Catatan sesi baru dibuat dari NeuroVault."), projectName, projectName)

	if err := m.SaveNote(rel, content); err != nil {
		return "", err
	}
	return rel, nil
}

func (m *Manager) ShortestPath(fromID, toID string) PathResult {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if fromID == "" || toID == "" {
		return PathResult{}
	}
	if fromID == toID {
		return PathResult{Found: true, NodeIDs: []string{fromID}, Hops: 0}
	}
	adj := map[string][]Edge{}
	for _, e := range m.graph.Edges {
		adj[e.Source] = append(adj[e.Source], e)
		adj[e.Target] = append(adj[e.Target], e)
	}
	type step struct {
		prev string
		edge Edge
	}
	visited := map[string]bool{fromID: true}
	parent := map[string]step{}
	queue := []string{fromID}
	found := false

	for len(queue) > 0 {
		cur := queue[0]
		queue = queue[1:]
		if cur == toID {
			found = true
			break
		}
		for _, e := range adj[cur] {
			next := e.Target
			if next == cur {
				next = e.Source
			}
			if !visited[next] {
				visited[next] = true
				parent[next] = step{prev: cur, edge: e}
				queue = append(queue, next)
			}
		}
	}
	if !found {
		return PathResult{Found: false}
	}
	var nodeIDs []string
	var edges []Edge
	cur := toID
	for cur != fromID {
		nodeIDs = append([]string{cur}, nodeIDs...)
		st := parent[cur]
		edges = append([]Edge{st.edge}, edges...)
		cur = st.prev
	}
	nodeIDs = append([]string{fromID}, nodeIDs...)
	return PathResult{
		Found:   true,
		NodeIDs: nodeIDs,
		Edges:   edges,
		Hops:    len(edges),
	}
}

func (m *Manager) BuildContextPack(nodeID string, depth int, format string) (string, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	if depth < 1 {
		depth = 1
	}
	if depth > 2 {
		depth = 2
	}
	nodeByID := map[string]Node{}
	for _, n := range m.graph.Nodes {
		nodeByID[n.ID] = n
	}
	root, ok := nodeByID[nodeID]
	if !ok {
		return "", fmt.Errorf("node not found: %s", nodeID)
	}

	// BFS up to depth
	visited := map[string]int{nodeID: 0}
	queue := []string{nodeID}
	var relEdges []Edge
	edgeSeen := map[string]bool{}

	for len(queue) > 0 {
		cur := queue[0]
		queue = queue[1:]
		d := visited[cur]
		if d >= depth {
			continue
		}
		for _, e := range m.graph.Edges {
			if e.Source == cur || e.Target == cur {
				if !edgeSeen[e.ID] {
					edgeSeen[e.ID] = true
					relEdges = append(relEdges, e)
				}
				other := e.Target
				if other == cur {
					other = e.Source
				}
				if _, seen := visited[other]; !seen {
					visited[other] = d + 1
					queue = append(queue, other)
				}
			}
		}
	}

	var clusterNodes []Node
	for id := range visited {
		if n, exists := nodeByID[id]; exists {
			clusterNodes = append(clusterNodes, n)
		}
	}
	sort.Slice(clusterNodes, func(i, j int) bool {
		return visited[clusterNodes[i].ID] < visited[clusterNodes[j].ID]
	})

	if format == "json" {
		payload := map[string]any{
			"focus":     root,
			"depth":     depth,
			"nodes":     clusterNodes,
			"relations": relEdges,
		}
		b, _ := json.MarshalIndent(payload, "", "  ")
		return string(b), nil
	}

	var sb strings.Builder
	sb.WriteString(fmt.Sprintf("# AI Memory Context Pack: %s\n\n", root.Title))
	sb.WriteString(fmt.Sprintf("- **Vault**: `%s`\n", m.vaultPath))
	sb.WriteString(fmt.Sprintf("- **Focus Node**: `%s` (`%s`)\n", root.ID, root.Type))
	sb.WriteString(fmt.Sprintf("- **Description**: %s\n", root.Description))
	if root.Status != "" {
		sb.WriteString(fmt.Sprintf("- **Status**: %s\n", root.Status))
	}
	sb.WriteString(fmt.Sprintf("- **Cluster Size**: %d nodes, %d relations (depth=%d)\n\n", len(clusterNodes), len(relEdges), depth))

	sb.WriteString("## Connected Nodes\n")
	for _, n := range clusterNodes {
		sb.WriteString(fmt.Sprintf("- **%s** (`%s`, hop %d): %s\n", n.Title, n.Type, visited[n.ID], n.Description))
	}
	sb.WriteString("\n## Semantic Relations\n")
	for _, e := range relEdges {
		sb.WriteString(fmt.Sprintf("- `%s` —[%s]→ `%s`: %s\n", e.Source, e.RelationType, e.Target, e.Description))
	}
	return sb.String(), nil
}

func mediaKindForExt(ext string) string {
	switch strings.ToLower(ext) {
	case ".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".avif", ".bmp", ".ico":
		return "image"
	case ".mp4", ".webm", ".mov", ".m4v", ".ogv", ".ogg", ".mkv":
		return "video"
	default:
		return ""
	}
}

// ResolveMediaAsset safely resolves an image or video path inside the active vault.
// Supports both relative paths (e.g. "assets/img.png") and Obsidian bare filenames (e.g. "img.png").
func (m *Manager) ResolveMediaAsset(rawPath string) (string, error) {
	m.mu.RLock()
	root := m.vaultPath
	m.mu.RUnlock()

	clean := strings.TrimSpace(rawPath)
	clean = strings.TrimPrefix(clean, "/")
	if clean == "" {
		return "", fmt.Errorf("empty asset path")
	}

	ext := strings.ToLower(filepath.Ext(clean))
	if mediaKindForExt(ext) == "" {
		return "", fmt.Errorf("unsupported media type: %s", ext)
	}

	absRoot, err := filepath.Abs(root)
	if err != nil {
		return "", err
	}

	// 1. Try direct relative path inside vault
	candidate := filepath.Clean(filepath.Join(absRoot, filepath.FromSlash(clean)))
	if rel, err := filepath.Rel(absRoot, candidate); err == nil && !strings.HasPrefix(rel, "..") && rel != ".." {
		if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
			return candidate, nil
		}
	}

	// 2. Fallback: search by basename (Obsidian ![[filename.png]] style)
	targetBase := strings.ToLower(filepath.Base(clean))
	var found string
	_ = filepath.WalkDir(absRoot, func(p string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil || found != "" {
			return nil
		}
		if d.IsDir() {
			if p != absRoot && shouldSkipDir(d.Name()) {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.ToLower(d.Name()) == targetBase {
			found = p
			return filepath.SkipAll
		}
		return nil
	})
	if found != "" {
		return found, nil
	}
	return "", fmt.Errorf("media asset not found: %s", rawPath)
}

func nonEmpty(v, fallback string) string {
	if strings.TrimSpace(v) != "" {
		return strings.TrimSpace(v)
	}
	return fallback
}

func ensureDemoVault(dir string) error {
	if _, err := os.Stat(filepath.Join(dir, "Active_Context.md")); err == nil {
		return nil
	}
	files := map[string]string{
		"00_Memory_Index.md": "# AI Memory Index\nCentral map of content.\n- [[Active_Context]]\n- [[Projects/NeuroVault]]\n- [[Projects/QuantumSearch]]\n",
		"Active_Context.md":  "- **Last Updated**: 2026-12-22\n- **Active Project**: [[Projects/NeuroVault|NeuroVault]]\n- **Status**: Building 3D AI Memory Graph\n",
		"Projects/NeuroVault.md": "# NeuroVault\n- **Status**: Active\n- **Tech Stack**: Go, WebKitGTK, Three.js, React\n3D Knowledge Graph for AI Memory.\n- [x] Setup 3D Universe\n- [ ] Integrate Fish Terminal\n\nLinks: [[00_Memory_Index]] [[Active_Context]]\n",
		"Projects/QuantumSearch.md": "# QuantumSearch\n- **Status**: Draft\nSemantic vector search prototype connected to [[Projects/NeuroVault]].\n",
		"Logs/NeuroVault/2026-12-22_Init.md": "# NeuroVault Init\nBootstrapped 3D neural memory engine for [[Projects/NeuroVault]].\n",
	}
	for rel, content := range files {
		full := filepath.Join(dir, rel)
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
			return err
		}
	}
	return nil
}

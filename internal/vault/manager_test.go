package vault

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestVaultManagerCoreWorkflows(t *testing.T) {
	dir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(dir, "Projects"), 0o755)
	_ = os.MkdirAll(filepath.Join(dir, "Logs", "Alpha"), 0o755)

	_ = os.WriteFile(filepath.Join(dir, "00_Memory_Index.md"), []byte("# Index\nLinks: [[Projects/Alpha]] [[Active_Context]]\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "Active_Context.md"), []byte("- **Last Updated**: 2026-12-22\n- **Active Project**: [[Projects/Alpha|Alpha]]\n- **Status**: Testing\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "Projects", "Alpha.md"), []byte("# Alpha Project\n- **Status**: Active\n- **Tech Stack**: Go, Three.js\nCore neural project.\n- [ ] Build 3D graph\n- [x] Init repo\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "Logs", "Alpha", "2026-12-22_Init.md"), []byte("# Alpha Init\nLog for [[Projects/Alpha]]\n"), 0o644)
	_ = os.WriteFile(filepath.Join(dir, "Orphan.md"), []byte("# Orphan Note\nStandalone note.\n"), 0o644)

	mgr, err := NewManager(dir)
	if err != nil {
		t.Fatalf("NewManager failed: %v", err)
	}
	defer mgr.Close()

	g := mgr.GetGraph()
	if len(g.Nodes) != 5 {
		t.Fatalf("expected 5 nodes, got %d", len(g.Nodes))
	}
	if len(g.Projects) != 1 || g.Projects[0].LogCount != 1 {
		t.Fatalf("expected 1 project with 1 log, got %+v", g.Projects)
	}
	if len(g.Tasks) != 2 || g.Analytics.TaskDone != 1 {
		t.Fatalf("expected 2 tasks (1 done), got total=%d done=%d", len(g.Tasks), g.Analytics.TaskDone)
	}
	if len(g.Analytics.OrphanNodes) != 1 || g.Analytics.OrphanNodes[0] != "Orphan" {
		t.Fatalf("expected Orphan node detected, got %+v", g.Analytics.OrphanNodes)
	}

	// Custom Relation Description
	err = mgr.UpsertRelation(RelationMeta{
		Source:       "Logs/Alpha/2026-12-22_Init",
		Target:       "Projects/Alpha",
		RelationType: "implements",
		Description:  "Initial architecture commit for Alpha",
		Weight:       1.5,
	})
	if err != nil {
		t.Fatalf("UpsertRelation failed: %v", err)
	}

	// Shortest Path
	path := mgr.ShortestPath("00_Memory_Index", "Logs/Alpha/2026-12-22_Init")
	if !path.Found || path.Hops != 2 {
		t.Fatalf("expected shortest path of 2 hops, got %+v", path)
	}

	// AI Context Pack
	pack, err := mgr.BuildContextPack("Projects/Alpha", 1, "markdown")
	if err != nil || !strings.Contains(pack, "Initial architecture commit for Alpha") {
		t.Fatalf("expected context pack to include custom relation description, got err=%v pack=%s", err, pack)
	}

	// Toggle Task
	if err := mgr.ToggleTask("Projects/Alpha.md", 5, true); err != nil {
		t.Fatalf("ToggleTask failed: %v", err)
	}
	if mgr.GetGraph().Analytics.TaskDone != 2 {
		t.Fatalf("expected 2 tasks done after toggle, got %d", mgr.GetGraph().Analytics.TaskDone)
	}

	// Full-Text Content Search
	hits := mgr.SearchContent("Alpha", 20)
	if len(hits) == 0 {
		t.Fatalf("expected full-text search hits for Alpha, got 0")
	}

	// Pinned Notes
	pinned, err := mgr.TogglePin("Projects/Alpha")
	if err != nil || len(pinned) != 1 || pinned[0] != "Projects/Alpha" {
		t.Fatalf("expected Projects/Alpha pinned, got err=%v pinned=%v", err, pinned)
	}
	pinned, err = mgr.TogglePin("Projects/Alpha")
	if err != nil || len(pinned) != 0 {
		t.Fatalf("expected unpin to clear list, got err=%v pinned=%v", err, pinned)
	}

	// Path traversal guard
	if _, err := mgr.GetNote("../../etc/passwd"); err == nil {
		t.Fatalf("expected path traversal error")
	}
}

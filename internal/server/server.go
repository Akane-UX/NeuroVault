package server

import (
	"encoding/json"
	"io/fs"
	"net/http"
	"strconv"
	"strings"

	"github.com/Akane-UX/NeuroVault/internal/terminal"
	"github.com/Akane-UX/NeuroVault/internal/vault"
	"github.com/gorilla/websocket"
)

var evtUpgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type Server struct {
	vault    *vault.Manager
	staticFS fs.FS
	wsBase   string
	mux      *http.ServeMux
}

func New(vm *vault.Manager, staticFS fs.FS) *Server {
	s := &Server{
		vault:    vm,
		staticFS: staticFS,
		mux:      http.NewServeMux(),
	}
	s.registerRoutes()
	return s
}

func (s *Server) SetWSBase(wsBase string) {
	s.wsBase = wsBase
}

func (s *Server) Handler() http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		s.mux.ServeHTTP(w, r)
	})
}

func (s *Server) registerRoutes() {
	s.mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"ok":        true,
			"app":       "NeuroVault",
			"shell":     terminal.ResolveUserShell(),
			"shellName": terminal.ResolveShellName(),
			"vault":     s.vault.VaultPath(),
			"wsBase":    s.wsBase,
		})
	})

	s.mux.HandleFunc("/api/graph", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, s.vault.GetGraph())
	})

	s.mux.HandleFunc("/api/vault/open", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "POST required")
			return
		}
		var req struct {
			Path string `json:"path"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.vault.OpenVault(req.Path); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.vault.GetGraph())
	})

	s.mux.HandleFunc("/api/asset", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			writeErr(w, http.StatusMethodNotAllowed, "GET required")
			return
		}
		p := r.URL.Query().Get("path")
		fullPath, err := s.vault.ResolveMediaAsset(p)
		if err != nil {
			writeErr(w, http.StatusNotFound, err.Error())
			return
		}
		w.Header().Set("Cache-Control", "public, max-age=60")
		http.ServeFile(w, r, fullPath)
	})

	s.mux.HandleFunc("/api/note", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			p := r.URL.Query().Get("path")
			content, err := s.vault.GetNote(p)
			if err != nil {
				writeErr(w, http.StatusNotFound, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]string{"path": p, "content": content})
		case http.MethodPut, http.MethodPost:
			var req struct {
				Path    string `json:"path"`
				Content string `json:"content"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			if err := s.vault.SaveNote(req.Path, req.Content); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"ok": true, "path": req.Path})
		case http.MethodDelete:
			p := r.URL.Query().Get("path")
			if err := s.vault.DeleteNote(p); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, map[string]any{"ok": true})
		default:
			writeErr(w, http.StatusMethodNotAllowed, "unsupported method")
		}
	})

	s.mux.HandleFunc("/api/node/meta", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPut && r.Method != http.MethodPost {
			writeErr(w, http.StatusMethodNotAllowed, "PUT required")
			return
		}
		var req struct {
			NodeID      string   `json:"nodeId"`
			Description string   `json:"description"`
			Type        string   `json:"type"`
			Status      string   `json:"status"`
			Tags        []string `json:"tags"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		err := s.vault.UpdateNodeMeta(req.NodeID, vault.NodeMetaOverride{
			Description: req.Description,
			Type:        req.Type,
			Status:      req.Status,
			Tags:        req.Tags,
		})
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.vault.GetGraph())
	})

	s.mux.HandleFunc("/api/relation", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodPut, http.MethodPost:
			var req vault.RelationMeta
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			if err := s.vault.UpsertRelation(req); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, s.vault.GetGraph())
		case http.MethodDelete:
			src := r.URL.Query().Get("source")
			dst := r.URL.Query().Get("target")
			if err := s.vault.DeleteRelation(src, dst); err != nil {
				writeErr(w, http.StatusBadRequest, err.Error())
				return
			}
			writeJSON(w, http.StatusOK, s.vault.GetGraph())
		default:
			writeErr(w, http.StatusMethodNotAllowed, "unsupported method")
		}
	})

	s.mux.HandleFunc("/api/task/toggle", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			NodePath   string `json:"nodePath"`
			LineNumber int    `json:"lineNumber"`
			Done       bool   `json:"done"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.vault.ToggleTask(req.NodePath, req.LineNumber, req.Done); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.vault.GetGraph())
	})

	s.mux.HandleFunc("/api/active-context", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Project string `json:"project"`
			Status  string `json:"status"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.vault.UpdateActiveContext(req.Project, req.Status); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, s.vault.GetGraph())
	})

	s.mux.HandleFunc("/api/session-log", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Project string `json:"project"`
			Topic   string `json:"topic"`
			Summary string `json:"summary"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		rel, err := s.vault.CreateSessionLog(req.Project, req.Topic, req.Summary)
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "path": rel, "graph": s.vault.GetGraph()})
	})

	s.mux.HandleFunc("/api/analytics/path", func(w http.ResponseWriter, r *http.Request) {
		from := r.URL.Query().Get("from")
		to := r.URL.Query().Get("to")
		writeJSON(w, http.StatusOK, s.vault.ShortestPath(from, to))
	})

	s.mux.HandleFunc("/api/context-pack", func(w http.ResponseWriter, r *http.Request) {
		nodeID := r.URL.Query().Get("node")
		depth, _ := strconv.Atoi(r.URL.Query().Get("depth"))
		format := r.URL.Query().Get("format")
		pack, err := s.vault.BuildContextPack(nodeID, depth, format)
		if err != nil {
			writeErr(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"content": pack, "format": format})
	})

	s.mux.HandleFunc("/api/bookmarks", func(w http.ResponseWriter, r *http.Request) {
		var bms []vault.CameraBookmark
		if err := json.NewDecoder(r.Body).Decode(&bms); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.vault.SaveBookmarks(bms); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "bookmarks": bms})
	})

	s.mux.HandleFunc("/api/prefs/style", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			Style string `json:"style"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		if err := s.vault.SaveLastStyle(req.Style); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "style": req.Style})
	})

	s.mux.HandleFunc("/api/search", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		limit, _ := strconv.Atoi(r.URL.Query().Get("limit"))
		matches := s.vault.SearchContent(q, limit)
		writeJSON(w, http.StatusOK, map[string]any{"query": q, "matches": matches})
	})

	s.mux.HandleFunc("/api/prefs/pin", func(w http.ResponseWriter, r *http.Request) {
		var req struct {
			NodeID string `json:"nodeId"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		pinned, err := s.vault.TogglePin(req.NodeID)
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "pinned": pinned})
	})

	s.mux.HandleFunc("/api/vaults/recent", func(w http.ResponseWriter, r *http.Request) {
		vault.RecordRecentVault(s.vault.VaultPath())
		writeJSON(w, http.StatusOK, map[string]any{"vaults": vault.GetRecentVaults()})
	})

	// Local MCP / AI Agent Tool Bridge
	s.mux.HandleFunc("/api/mcp/tools", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"server":  "neurovault-mcp-bridge",
			"version": "0.1.0",
			"tools": []map[string]string{
				{"name": "list_projects", "description": "List all AI Memory projects with status, log counts, and task progress."},
				{"name": "search_nodes", "description": "Search nodes by title, tag, type, or description."},
				{"name": "get_context_pack", "description": "Build a 1-hop or 2-hop AI Context Pack for a node ID."},
				{"name": "shortest_path", "description": "Find shortest semantic path between two memory nodes."},
				{"name": "upsert_relation", "description": "Create or describe a typed semantic relation between two nodes."},
			},
		})
	})

	s.mux.HandleFunc("/api/mcp/call", s.handleMCPCall)

	// WebSockets: Live Vault Events + System Shell PTY Terminal
	s.mux.HandleFunc("/ws/events", func(w http.ResponseWriter, r *http.Request) {
		conn, err := evtUpgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		ch := s.vault.Subscribe()
		defer s.vault.Unsubscribe(ch)

		done := make(chan struct{})
		go func() {
			defer close(done)
			for {
				if _, _, err := conn.ReadMessage(); err != nil {
					return
				}
			}
		}()

		for {
			select {
			case <-done:
				return
			case evt := <-ch:
				if err := conn.WriteJSON(evt); err != nil {
					return
				}
			}
		}
	})

	s.mux.HandleFunc("/ws/terminal", terminal.HandleWebSocket(s.vault.VaultPath))

	// Static SPA frontend
	if s.staticFS != nil {
		fileServer := http.FileServer(http.FS(s.staticFS))
		s.mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
			path := strings.TrimPrefix(r.URL.Path, "/")
			if path == "" {
				path = "index.html"
			}
			if _, err := fs.Stat(s.staticFS, path); err != nil {
				r.URL.Path = "/"
			}
			fileServer.ServeHTTP(w, r)
		})
	}
}

func (s *Server) handleMCPCall(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		writeErr(w, http.StatusMethodNotAllowed, "POST required")
		return
	}
	var req struct {
		Tool string         `json:"tool"`
		Args map[string]any `json:"args"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	g := s.vault.GetGraph()
	switch req.Tool {
	case "list_projects":
		writeJSON(w, http.StatusOK, map[string]any{"projects": g.Projects})
	case "search_nodes":
		q := strings.ToLower(asStr(req.Args["query"]))
		var out []vault.Node
		for _, n := range g.Nodes {
			if q == "" || strings.Contains(strings.ToLower(n.Title), q) ||
				strings.Contains(strings.ToLower(n.Description), q) ||
				strings.Contains(strings.ToLower(n.ID), q) {
				out = append(out, n)
			}
		}
		writeJSON(w, http.StatusOK, map[string]any{"nodes": out})
	case "get_context_pack":
		depth := 1
		if d, ok := req.Args["depth"].(float64); ok {
			depth = int(d)
		}
		pack, err := s.vault.BuildContextPack(asStr(req.Args["nodeId"]), depth, asStr(req.Args["format"]))
		if err != nil {
			writeErr(w, http.StatusNotFound, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"content": pack})
	case "shortest_path":
		res := s.vault.ShortestPath(asStr(req.Args["from"]), asStr(req.Args["to"]))
		writeJSON(w, http.StatusOK, res)
	case "upsert_relation":
		err := s.vault.UpsertRelation(vault.RelationMeta{
			Source:       asStr(req.Args["source"]),
			Target:       asStr(req.Args["target"]),
			RelationType: asStr(req.Args["relationType"]),
			Description:  asStr(req.Args["description"]),
			Weight:       1.0,
		})
		if err != nil {
			writeErr(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	default:
		writeErr(w, http.StatusBadRequest, "unknown MCP tool: "+req.Tool)
	}
}

func asStr(v any) string {
	if s, ok := v.(string); ok {
		return s
	}
	return ""
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]string{"error": msg})
}

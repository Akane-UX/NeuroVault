# NeuroVault

Local-first 3D AI Memory and Knowledge Graph desktop app inspired by Obsidian, built with **Go + Wails v2** (`webkit2_41`), **Rust WASM**, **React 19 + Three.js**, and an integrated **system shell** PTY terminal.

![NeuroVault 3D Workspace Preview](assets/preview-workspace.svg)

## 14 Morphing 3D Topologies

Grouped into two seamless round category pills (**Cosmic / Space Phenomena** and **Geometric & Organic**) that expand horizontally with smooth camera framing:

![NeuroVault 14 3D Topologies Gallery](assets/preview-topologies.svg)

- **Cosmic / Space Phenomena**: `Galaxy` (4-Arm Spiral), `Orrery` (Planetary System: MOC sun, Project planets, Log moons), `Pulsar` (Bipolar Relativistic Jets), `Cosmic Web` (Supercluster Filaments), `Supernova` (Chronological Shockwave Shells), `Binary` (Twin Gravity Wells & Roche-Lobe Bridge), and `Space` (Constellations).
- **Geometric & Organic**: `Normal` (Rust WASM 3D Force-Directed), `Sphere` (Fibonacci Globe), `Brain` (Dual-Hemisphere Cortex), `Helix` (Chronological DNA), `Tree` (Hierarchy Pyramid), `Torus` (Magnetic Field Toroid), and `Lattice` (Quantum Crystal Matrix).

## Features

- **Single Native Binary + Web Bridge**: Compiles into one Go + Wails v2 desktop binary (`~13 MB`) using system WebKitGTK 4.1 with hardware-accelerated WebGL and embedded frontend assets (`//go:embed`). Also supports headless/browser mode via `--web --port 7420`.
- **Rust WASM Physics & Zero-Resize Overlays**: `rust/neurovault-layout-wasm` (`18 KB` `.wasm`) executes the clamped, NaN-proof 3D force-directed solver in linear memory without JS GC pauses, while `FileSidebar`, `InspectorDrawer`, and `Split Editor` slide as GPU-composited overlays with zero WebGL framebuffer reallocations.
- **Digital Star Nodes & Cascading Neon Orb Pulses**: Custom GLSL shaders render nodes as luminous stars with 4-point diffraction flares and notched telemetry rings, paired with glowing round neon orbs cascading across connected branches (`Node -> Branch -> Sub-Branch`).
- **3-Mode Node Labels**: Switch between `Off` (hover/selected only, default), `Core` (top hub nodes by relation count), and `Subnodes` (core plus intermediate parent subnodes, excluding leaf nodes).
- **Semantic Node and Relation Descriptions**: Inspect and edit Node Descriptions, Relation Types (`implements`, `depends_on`, `logs_for`, `specifies`, `blocks`, `inspired_by`, `references`, `custom`), and Relation Descriptions stored in `<vault>/.neurovault/meta.json` without modifying your Obsidian Markdown.
- **Obsidian-Compatible JSON Canvas Tab (`Canvas`)**: Dedicated visual `.canvas` viewer and editor (JSON Canvas Spec 1.0) featuring a **Canvas Hub** list on launch, session-persistent last-opened canvas, infinite `requestAnimationFrame` direct-DOM pan and zoom (zero React re-renders), `Text`, `Group`, `File`, and `Link` cards, curved bezier edges with labels, 6 Obsidian preset colors, grid snap, and `Ctrl+S` save.
- **Obsidian Core & Project Management**: File Explorer, isolated Split Markdown Editor with `[[Wikilink]]` autocomplete (exiting returns smoothly to the node detail tab), Quick Switcher (`Ctrl+K`), Project Hub, Kanban Task Board synced to Markdown checkboxes, `Active_Context.md` Switcher, and Session Log Creator.
- **AI Memory Power-Ups**: Time-Travel Memory Playback, 1-Click AI Context Pack Builder (Markdown/JSON), Shortest Path Finder, Orphan and Broken Link Detector, Live `fsnotify` File Watcher, Camera Bookmarks, Cinematic Tour, and Local MCP Bridge.
- **Integrated System Shell Terminal**: Dockable `xterm.js` terminal (`Ctrl+\``) backed by a real Go PTY (`creack/pty`) that automatically detects and launches the user's default system shell (`$SHELL` / `/etc/passwd`: `fish`, `zsh`, `bash`, or `sh`), with quick directory switching to the Vault or active project.

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` | Open Quick Switcher |
| `Ctrl+\`` | Toggle Integrated System Terminal |
| `Ctrl+S` | Save active Markdown note or `.canvas` file |
| `Esc` / `Click Empty Space` | Return from Split Editor to node detail tab, or zoom out and clear focus |
| `Del` / `Backspace` | Delete selected card or edge in Canvas tab |
| `Click Node` | Smooth camera focus zoom-in and branch pulse cascade |
| `Scroll / Pinch` | Zoom 3D memory graph (UI chrome zoom stays locked) |

## Local MCP and REST API

When running in either Desktop or `--web` mode, NeuroVault exposes localhost endpoints for AI agent integration:

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Health check, active vault path, detected system shell path/name, and `wsBase` |
| `GET` | `/api/graph` | Full parsed nodes, semantic edges, projects, tasks, and analytics |
| `GET` | `/api/context-pack?node=<id>&depth=1&format=markdown` | Build 1-hop or 2-hop AI Context Pack |
| `GET` | `/api/analytics/path?from=<id>&to=<id>` | Undirected BFS shortest path |
| `GET` | `/api/mcp/tools` | List available MCP bridge tools |
| `POST` | `/api/mcp/call` | Invoke `list_projects`, `search_nodes`, `get_context_pack`, `shortest_path`, or `upsert_relation` |

## Build and Run (Arch Linux / Wayland)

Prerequisites: Go 1.24+, Rust (`wasm32-unknown-unknown` target), Node.js 20+, `webkit2gtk-4.1`, `gtk3`.

```bash
# Install frontend dependencies
cd frontend && npm install && cd ..

# Build Rust WASM layout engine, frontend, and Wails v2 production binary
make build

# Run native Desktop App (auto-loads ~/Documents/Obsidian Vault/AI_Memory)
./neurovault

# Run local web / API server mode
./neurovault --web --port 7420

# Open a custom Markdown vault
./neurovault --vault "/path/to/vault"

# Run Go & Rust tests
make test
cd rust/neurovault-layout-wasm && cargo test

# Install binary, icons, and desktop entry
make install
```

## Project Layout

```text
NeuroVault/
├── assets/                   # Monochrome digital SVG/PNG icon, .desktop, & README visual previews
├── cmd/neurovault/           # Main entrypoint (Wails v2 desktop + --web server)
├── frontend/                 # React 19 + TypeScript + Tailwind v4 + Three.js + xterm.js
├── rust/
│   └── neurovault-layout-wasm/  # Zero-dependency Rust WASM 3D force-layout solver
└── internal/
    ├── server/               # REST API, WebSocket events, and Local MCP bridge
    ├── terminal/             # Go PTY system shell WebSocket handler
    ├── vault/                # Markdown/Wikilink/Canvas parser, emoji sanitizer, analytics
    └── webview/              # Wails v2 desktop window shell
```

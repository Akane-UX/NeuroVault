package terminal

import (
	"bufio"
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"strings"
	"sync"

	"github.com/creack/pty"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  4096,
	WriteBufferSize: 4096,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

type controlMessage struct {
	Type string `json:"type"`
	Cols uint16 `json:"cols"`
	Rows uint16 `json:"rows"`
	Data string `json:"data"`
}

// ResolveUserShell detects the user's default system login shell ($SHELL -> /etc/passwd -> fallbacks).
func ResolveUserShell() string {
	if sh := strings.TrimSpace(os.Getenv("SHELL")); sh != "" {
		if st, err := os.Stat(sh); err == nil && !st.IsDir() {
			return sh
		}
	}
	if sh := passwdLoginShell(); sh != "" {
		if st, err := os.Stat(sh); err == nil && !st.IsDir() {
			return sh
		}
	}
	for _, candidate := range []string{"fish", "zsh", "bash", "sh"} {
		if p, err := exec.LookPath(candidate); err == nil {
			return p
		}
	}
	return "/bin/sh"
}

func ResolveShellName() string {
	base := filepath.Base(ResolveUserShell())
	if base == "" || base == "." || base == "/" {
		return "shell"
	}
	return base
}

func passwdLoginShell() string {
	u, err := user.Current()
	if err != nil {
		return ""
	}
	f, err := os.Open("/etc/passwd")
	if err != nil {
		return ""
	}
	defer f.Close()
	sc := bufio.NewScanner(f)
	prefix := u.Username + ":"
	for sc.Scan() {
		line := sc.Text()
		if strings.HasPrefix(line, prefix) {
			parts := strings.Split(line, ":")
			if len(parts) >= 7 {
				return strings.TrimSpace(parts[6])
			}
		}
	}
	return ""
}

func HandleWebSocket(defaultCwd func() string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()

		cwd := r.URL.Query().Get("cwd")
		if cwd == "" {
			cwd = defaultCwd()
		}
		if st, err := os.Stat(cwd); err != nil || !st.IsDir() {
			cwd, _ = os.UserHomeDir()
		}

		shell := ResolveUserShell()
		shellBase := filepath.Base(shell)
		var cmd *exec.Cmd
		if shellBase == "sh" {
			cmd = exec.Command(shell)
		} else {
			cmd = exec.Command(shell, "-i")
		}
		cmd.Dir = cwd
		cmd.Env = append(os.Environ(),
			"TERM=xterm-256color",
			"COLORTERM=truecolor",
			"NEUROVAULT_TERMINAL=1",
		)

		ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Rows: 24, Cols: 100})
		if err != nil {
			_ = conn.WriteMessage(websocket.TextMessage, []byte("Failed to start shell PTY ("+shell+"): "+err.Error()+"\r\n"))
			return
		}
		defer func() {
			_ = ptmx.Close()
			if cmd.Process != nil {
				_ = cmd.Process.Kill()
			}
			_, _ = cmd.Process.Wait()
		}()

		var writeMu sync.Mutex
		done := make(chan struct{})

		// PTY -> WebSocket
		go func() {
			defer close(done)
			buf := make([]byte, 4096)
			for {
				n, err := ptmx.Read(buf)
				if n > 0 {
					writeMu.Lock()
					wErr := conn.WriteMessage(websocket.BinaryMessage, buf[:n])
					writeMu.Unlock()
					if wErr != nil {
						return
					}
				}
				if err != nil {
					return
				}
			}
		}()

		// WebSocket -> PTY
		for {
			msgType, payload, err := conn.ReadMessage()
			if err != nil {
				return
			}
			if msgType == websocket.TextMessage {
				var ctrl controlMessage
				if json.Unmarshal(payload, &ctrl) == nil && ctrl.Type != "" {
					switch ctrl.Type {
					case "resize":
						if ctrl.Cols > 0 && ctrl.Rows > 0 {
							_ = pty.Setsize(ptmx, &pty.Winsize{Rows: ctrl.Rows, Cols: ctrl.Cols})
						}
					case "input":
						_, _ = ptmx.Write([]byte(ctrl.Data))
					}
					continue
				}
			}
			_, _ = ptmx.Write(payload)
		}
	}
}

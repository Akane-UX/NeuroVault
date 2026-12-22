package terminal

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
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

func ResolveFishShell() string {
	for _, p := range []string{"/usr/bin/fish", "/usr/local/bin/fish"} {
		if _, err := os.Stat(p); err == nil {
			return p
		}
	}
	if p, err := exec.LookPath("fish"); err == nil {
		return p
	}
	if sh := os.Getenv("SHELL"); sh != "" {
		return sh
	}
	return "/bin/bash"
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

		shell := ResolveFishShell()
		cmd := exec.Command(shell, "-i")
		cmd.Dir = cwd
		cmd.Env = append(os.Environ(),
			"TERM=xterm-256color",
			"COLORTERM=truecolor",
			"NEUROVAULT_TERMINAL=1",
		)

		ptmx, err := pty.StartWithSize(cmd, &pty.Winsize{Rows: 24, Cols: 100})
		if err != nil {
			_ = conn.WriteMessage(websocket.TextMessage, []byte("Failed to start fish PTY: "+err.Error()+"\r\n"))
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

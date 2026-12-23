.PHONY: wasm build frontend test install clean

wasm:
	cd rust/neurovault-layout-wasm && cargo build --target wasm32-unknown-unknown --release
	install -Dm644 rust/neurovault-layout-wasm/target/wasm32-unknown-unknown/release/neurovault_layout_wasm.wasm frontend/public/layout_engine.wasm

frontend: wasm
	cd frontend && npm run build

build: frontend
	go build -tags "webkit2_41 production" -ldflags="-s -w" -o neurovault ./cmd/neurovault

test:
	go test -tags webkit2_41 -v ./...

install: build
	install -Dm755 neurovault ~/.local/bin/neurovault
	install -Dm644 assets/neurovault.desktop ~/.local/share/applications/neurovault.desktop
	install -Dm644 assets/neurovault.svg ~/.local/share/icons/hicolor/scalable/apps/neurovault.svg
	install -Dm644 assets/neurovault.png ~/.local/share/icons/hicolor/256x256/apps/neurovault.png

clean:
	rm -f neurovault

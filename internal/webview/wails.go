package webview

import (
	"io/fs"
	"net/http"

	"github.com/Akane-UX/NeuroVault/assets"
	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/linux"
)

type Options struct {
	Title   string
	Width   int
	Height  int
	Assets  fs.FS
	Handler http.Handler
	Debug   bool
}

func Run(opts Options) error {
	if opts.Title == "" {
		opts.Title = "NeuroVault"
	}
	if opts.Width <= 0 {
		opts.Width = 1480
	}
	if opts.Height <= 0 {
		opts.Height = 920
	}

	return wails.Run(&options.App{
		Title:            opts.Title,
		Width:            opts.Width,
		Height:           opts.Height,
		MinWidth:         960,
		MinHeight:        640,
		BackgroundColour: &options.RGBA{R: 6, G: 8, B: 15, A: 255},
		AssetServer: &assetserver.Options{
			Assets:  opts.Assets,
			Handler: opts.Handler,
		},
		Linux: &linux.Options{
			Icon:                assets.IconPNG,
			ProgramName:         "neurovault",
			WindowIsTranslucent: false,
			WebviewGpuPolicy:    linux.WebviewGpuPolicyAlways,
		},
	})
}

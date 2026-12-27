package utils

import (
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/assert"
	"golang.org/x/image/bmp"
	"golang.org/x/image/tiff"
)

func Test_ImageMetaFormats(t *testing.T) {
	img := image.NewRGBA(image.Rect(0, 0, 40, 30))
	encoders := map[string]func(io.Writer) error{
		"png":  func(w io.Writer) error { return png.Encode(w, img) },
		"jpeg": func(w io.Writer) error { return jpeg.Encode(w, img, nil) },
		"gif":  func(w io.Writer) error { return gif.Encode(w, img, nil) },
		"bmp":  func(w io.Writer) error { return bmp.Encode(w, img) },
		"tiff": func(w io.Writer) error { return tiff.Encode(w, img, nil) },
	}
	for format, encode := range encoders {
		srcFile := filepath.Join(t.TempDir(), "img."+format)
		f, err := os.Create(srcFile)
		assert.NoError(t, err)
		assert.NoError(t, encode(f))
		assert.NoError(t, f.Close())

		meta, corrupt := GetImageMeta(srcFile)
		assert.False(t, corrupt, format)
		assert.Equal(t, `{"width": 40, "height": 30}`, meta, format)
	}
}

func Test_ResizeToWidth(t *testing.T) {
	sizes := map[image.Point]image.Point{
		{X: 1280, Y: 720}: {X: 640, Y: 360},
		{X: 320, Y: 200}:  {X: 640, Y: 400},
		{X: 5000, Y: 1}:   {X: 640, Y: 1}, // Never rounds down to an empty image
	}
	for src, expected := range sizes {
		resized := ResizeToWidth(image.NewRGBA(image.Rectangle{Max: src}), 640)
		assert.Equal(t, expected, resized.Bounds().Size())
	}
}

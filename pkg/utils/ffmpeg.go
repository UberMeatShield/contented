package utils

/**
 * Thin wrappers for running the ffmpeg and ffprobe binaries, which must be on the PATH.
 */
import (
	"bytes"
	"fmt"
	"io"
	"log"
	"os/exec"
	"strings"
)

// ffmpeg explains a failure at the end of stderr, after the banner and stream information.
const maxFfmpegErrorBytes = 2000

// RunFfmpeg runs ffmpeg with exactly the args provided. Use "pipe:" as the output file to
// have the result written to stdout, otherwise stdout can be nil.
func RunFfmpeg(stdout io.Writer, args ...string) error {
	log.Printf("ffmpeg command: ffmpeg %s", strings.Join(args, " "))

	stderr := &bytes.Buffer{}
	cmd := exec.Command("ffmpeg", args...)
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("ffmpeg failed: %w: %s", err, tail(stderr.String(), maxFfmpegErrorBytes))
	}
	return nil
}

// ProbeVideo returns the ffprobe format and stream information as a JSON string.
func ProbeVideo(srcFile string) (string, error) {
	stdout, stderr := &bytes.Buffer{}, &bytes.Buffer{}
	cmd := exec.Command("ffprobe", "-of", "json", "-show_format", "-show_streams", srcFile)
	cmd.Stdout = stdout
	cmd.Stderr = stderr
	if err := cmd.Run(); err != nil {
		return "", fmt.Errorf("[%s] %w", stderr.String(), err)
	}
	return stdout.String(), nil
}

func tail(s string, max int) string {
	s = strings.TrimSpace(s)
	if len(s) > max {
		return s[len(s)-max:]
	}
	return s
}

# Contented follow-up plan

This is the handoff plan after the docs, tests, setup, and local-permissions pass. Read it first after a clean session restart.

## Current state

Contented is a Gin/GORM media browser plus an Angular 19 NgModule SPA. It can run from memory or Postgres via `USE_DATABASE`. ffmpeg handles previews and H.265 encoding. Duplicate detection pairs `*_h265.mp4` with the original, compares duration, samples frames, and uses `images4.Similar`.

See [docs/architecture.md](../architecture.md) and [README.md](../../README.md) for the current runtime map.

The first cleanup pass (docs, setup fixes, shared Memory/DB tests, `test-fast` / `test-media` split) is merged to `main` in PR #610.

The Go modernization pass is on the `upgrade_golang` branch, one commit per step:

- Go 1.27 (`toolchain go1.27.5`) and every Go dependency at its latest version, including Gin 1.12, GORM 1.31, and pgx 5.13. CI reads the Go version from `go.mod`, and Docker uses `golang:1.27-alpine`.
- `x/exp/maps`, `pkg/errors`, and `lib/pq` replaced with the standard library and GORM.
- `ffmpeg-go` replaced with `pkg/utils/ffmpeg.go`. This also removed the AWS SDK. The media tests run the same ffmpeg commands as before, apart from `-loglevel error` on encodes.
- `imaging` and `nfnt/resize` replaced with `golang.org/x/image/draw`. `pkg/utils/content.go` registers the image formats explicitly.
- Postgres 18 in CI and docker-compose. An existing Postgres 13 container has to be recreated: `docker compose up -d -V db`, then `USE_DATABASE=true make db-reset db-populate`.

Run `make vulncheck` to check for reachable Go vulnerabilities.

Do not commit unless asked. Leave these untracked local files alone: `notes`, `Nubulock`, `DEFIANT.txt`. Do not edit the original Cursor plan file from the first session.

## Preferences

- Keep RxJS Observables for HTTP, search debounce, and router/form streams.
- Signals are optional later. They are not required for the Angular upgrade.
- Keep the existing real-manager test style. Tests use fixtures, Postgres, and ffmpeg. They do not use mock managers.
- `t.Parallel()` stays off until globals are isolated.
- Develop and test on the local Mac (Go, Node/yarn, ffmpeg). Only Postgres runs in a container day to day. Building and checking the Docker image is always the last step of a piece of work.

## Next session

Start from this file. Confirm the branch and working tree, then pick the next slice.

Suggested order:

1. Review and merge `upgrade_golang`.
2. Angular 19 to 22, one major at a time, keeping Observables. Move Node past 20 in CI and Docker as part of this.
3. Isolate globals enough for limited parallel tests, if that is still wanted.

Small items found during the Go pass:

- NVIDIA encoding now decodes on the GPU too, and retries with CPU decode if that fails. It still has to be checked on a Linux machine with an NVIDIA card: `make test-nvidia`.
- `ReadFrameAsJpeg` panics when ffmpeg fails instead of returning an error.
- `.webp` images are marked corrupt because no webp decoder is registered.

## Deferred

Leave these for later unless a follow-up session explicitly takes them:

- Angular rewrite
- Signals migration
- RxJS replacement
- Global-state refactor
- Auth
- Restoring libvmaf

Known leftovers that are documented rather than rewritten: per-request manager construction, in-process task queue lost on restart, and Ansible/Vagrant files that still mention Buffalo.

## Verification

```bash
docker compose up -d db
make test-fast
make ngtest
```

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed. Go tests need Postgres, ffmpeg, `GO_ENV=test`, and `DIR` pointing at the fixture tree. Packages run sequentially, and `test-fast` and `test-media` cannot run at the same time because they share the fixture tree.

## Permissions after restart

This project uses Allowlist mode. Terminal commands come from `.cursor/permissions.json` and `~/.cursor/permissions.json`. Git inspection commands such as `git status`, `git diff`, and `git log` are on that allowlist and should run without a prompt after restart.

Document fetches use the Agents **Fetch Domain Allowlist**. That setting is separate from `permissions.json`. If the list is empty, fetches such as `https://docs...` still prompt. Add `*` in Grok Build Settings under **Fetch Domain Allowlist** to allow any public docs page.

TUI fetch is already allowed via `~/.grok/config.toml` (`web_fetch = true` and `WebFetch` / `WebSearch`). This Agents Window session still needs the Fetch Domain Allowlist.

## Planning location

Write future planning documents under `docs/planning/`. `docs/planning` is the chosen folder; do not also create `docs/plan`.

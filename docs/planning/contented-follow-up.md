# Contented follow-up plan

This is the handoff plan after the docs, tests, setup, and local-permissions pass. Read it first after a clean session restart.

## Current state

Contented is a Gin/GORM media browser plus an Angular 19 NgModule SPA. It can run from memory or Postgres via `USE_DATABASE`. ffmpeg handles previews and H.265 encoding. Duplicate detection pairs `*_h265.mp4` with the original, compares duration, samples frames, and uses `images4.Similar`.

See [docs/architecture.md](../architecture.md) and [README.md](../../README.md) for the current runtime map.

The first cleanup pass is done in the working tree and is still uncommitted:

- README, `.env`, Makefile, and devops notes match the current Gin/GORM/Angular 19 app.
- Setup and runtime bugs were fixed: Makefile `setup`/`install`, env name aliases, CLI memory mode, single worker start, `ADDR`, Docker ffmpeg/Monaco, tag search parsing, and tag create `READ_ONLY`.
- Manager and HTTP tests follow the dual Memory/DB `Validate*` path in `pkg/managers/shared_manager_test.go` and the action tests.
- `make test` is split into `test-fast` and `test-media`. Ordinary Go checks should use `make test-fast` unless media code changed.
- Local agent permissions were expanded for normal coding, tests, git inspection, and scripts.

Do not commit unless asked. Leave these untracked local files alone: `notes`, `Nubulock`, `DEFIANT.txt`. Do not edit the original Cursor plan file from the first session.

## Preferences

- Keep RxJS Observables for HTTP, search debounce, and router/form streams.
- Signals are optional later. They are not required for the Angular upgrade.
- Keep the existing real-manager test style. Tests use fixtures, Postgres, and ffmpeg. They do not use mock managers.
- `t.Parallel()` stays off until globals are isolated.

## Next session

Start from this file. Confirm the working tree, then pick the next slice.

Suggested order:

1. Review the uncommitted docs, setup, and test changes. Commit only if asked.
2. Conservative Go dependency bumps: Gin, GORM, testify. Align CI/Docker Go with `go.mod` (`1.25`), then consider Go 1.27.
3. Angular 19 to 22, one major at a time, keeping Observables.
4. Isolate globals enough for limited parallel tests, if that is still wanted.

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

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed. Go tests need Postgres, ffmpeg, `GO_ENV=test`, and `DIR` pointing at the fixture tree. Packages run sequentially.

## Permissions after restart

This project uses Allowlist mode. Terminal commands come from `.cursor/permissions.json` and `~/.cursor/permissions.json`. Git inspection commands such as `git status`, `git diff`, and `git log` are on that allowlist and should run without a prompt after restart.

Document fetches use the Agents **Fetch Domain Allowlist**. That setting is separate from `permissions.json`. If the list is empty, fetches such as `https://docs...` still prompt. Add `*` in Grok Build Settings under **Fetch Domain Allowlist** to allow any public docs page.

TUI fetch is already allowed via `~/.grok/config.toml` (`web_fetch = true` and `WebFetch` / `WebSearch`). This Agents Window session still needs the Fetch Domain Allowlist.

## Planning location

Write future planning documents under `docs/planning/`. `docs/planning` is the chosen folder; do not also create `docs/plan`.

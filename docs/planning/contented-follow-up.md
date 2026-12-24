# Contented follow-up plan

This is the handoff plan. Read it first in a clean session. Last updated 2026-12-24, after the Go modernization pass and before the Angular upgrade.

## Current state

Contented is a Gin/GORM media browser plus an Angular 19 NgModule SPA. It can run from memory or Postgres via `USE_DATABASE`. ffmpeg handles previews and H.265 encoding. Duplicate detection pairs `*_h265.mp4` with the original, compares duration, samples frames, and uses `images4.Similar`.

See [docs/architecture.md](../architecture.md) and [README.md](../../README.md) for the current runtime map.

The first cleanup pass (docs, setup fixes, shared Memory/DB tests, `test-fast` / `test-media` split) is merged to `main` in PR #610.

The Go modernization pass is finished on the `upgrade_golang` branch, one commit per step. It is not merged yet:

- Go 1.27 (`toolchain go1.27.5`) and every Go dependency at its latest version, including Gin 1.12, GORM 1.31, and pgx 5.13. CI reads the Go version from `go.mod`, and Docker uses `golang:1.27-alpine`.
- `x/exp/maps`, `pkg/errors`, and `lib/pq` replaced with the standard library and GORM.
- `ffmpeg-go` replaced with `pkg/utils/ffmpeg.go`. This also removed the AWS SDK. The media tests run the same ffmpeg commands as before, apart from `-loglevel error` on encodes.
- `imaging` and `nfnt/resize` replaced with `golang.org/x/image/draw`. `pkg/utils/content.go` registers the image formats explicitly.
- Postgres 18 in CI and docker-compose. An existing Postgres 13 container has to be recreated: `docker compose up -d -V db`, then `USE_DATABASE=true make db-reset db-populate`.
- NVIDIA encoding puts the GPU decode options before the input, where ffmpeg uses them, and retries with CPU decode if that fails. This has not been run on NVIDIA hardware yet.

Results on that branch: all Go tests pass locally, and `make vulncheck` went from 13 reachable vulnerabilities to none. The Docker image was built and checked before the last small dependency bumps and the NVIDIA change.

Do not commit unless asked. Leave these untracked local files alone: `notes`, `Nubulock`, `DEFIANT.txt`. Do not edit the original Cursor plan file from the first session.

## Preferences

- Keep RxJS Observables for HTTP, search debounce, and router/form streams.
- Signals are optional later. They are not required for the Angular upgrade.
- Keep the existing real-manager test style. Tests use fixtures, Postgres, and ffmpeg. They do not use mock managers.
- `t.Parallel()` stays off until globals are isolated.
- Develop and test on the local Mac (Go, Node/yarn, ffmpeg). Only Postgres runs in a container day to day. Building and checking the Docker image is always the last step of a piece of work.

## Next session: Angular 19 to 22

Before starting:

1. Push `upgrade_golang`, check that CI passes, and merge it to `main`.
2. Run `make test-nvidia` on the Linux machine with an NVIDIA card. This does not block the Angular work.
3. Start a new branch from `main` for the Angular work.

Go one major at a time with `ng update`, one commit per major. Run `yarn run ng test --watch=false`, `yarn run lint`, and `make typescript` after each, and open the app with `make dev` to check browse, search, video, and the Monaco editor. Keep the NgModule and Observable structure.

### Starting point

Checked on 2026-12-24: 73 UI tests pass (1 skipped, 22 spec files) and lint is clean. Local Node is 22.14.0. CI and Docker use Node 20.

### Versions needed for each major

| | Angular 20 | Angular 21 | Angular 22 |
|---|---|---|---|
| Latest patch | 20.3.36 | 21.2.28 | 22.3.4 |
| TypeScript | 5.8 or 5.9 | 5.9 | 6.0 |
| Node | 20.19+, 22.12+, 24+ | 20.19+, 22.12+, 24+ | 22.22.3+, 24.15+, 26+ |
| ESLint, for angular-eslint | 8.57 or 9 | 8.57, 9, or 10 | 9 or 10 |
| Vitest, for `@angular/build` | 3 | 4 | 4 or 5 |
| `ngx-monaco-editor-v2` | 20.x | 21.x | 22.x |
| `monaco-editor` | 0.52 | 0.55 | 0.56 to 0.58 |
| `@analogjs/*` | 1.x works | 2.x or 3.x | 2.x or 3.x |

### Where the trouble is likely

- **Test tooling.** Analog, Vite (now 5), and Vitest (now 3) have to move together. Angular 21 is the first major that Analog 1.x does not support, so this lands there at the latest. All 22 spec files run through it.
- **Monaco.** `make monaco-copy` copies named files out of `monaco-editor/min/vs`. Check those paths still exist after 0.52, at the Angular 21 step. Also check `tagging_syntax.ts` and `vscode_editor.spec.ts`.
- **Node and ESLint.** Angular 22 needs a newer local Node than 22.14, plus Node changes in `.github/workflows/ci.yml` and the `Dockerfile`. It also needs ESLint 9, which uses a new config file format.
- **Zone.js.** The app uses `zone.js`, and 22 files use `fakeAsync` or `waitForAsync`. Check the update guide for zoneless defaults, and keep zone.js on for this upgrade.
- **Older APIs in the code.** `TestBed.get` (8 files), `HttpClientTestingModule` (21), `RouterTestingModule` (13), animations modules (17), and `platformBrowserDynamic` (2). Check each against the update guide. `ng update` may migrate some of them.
- **Templates.** `*ngIf` is in 21 files and `*ngFor` in 12, with no `@if` or `@for` yet. Do the control flow migration as its own commit, separate from a version bump.

### Quick cleanup first

These packages have no references outside `package.json` and `yarn.lock`: `@nx/vite`, `@analogjs/platform`, `monaco-languages`, `prettier-eslint`, `vite-tsconfig-paths`, `@babel/runtime`, and `path`. Try removing them before the upgrade, so there are fewer peer dependency conflicts. Confirm the build, tests, and lint still pass.

## After Angular

- Isolate globals enough for limited parallel Go tests, if that is still wanted.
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
yarn run ng test --watch=false
make vulncheck
```

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed. Go tests need Postgres, ffmpeg, `GO_ENV=test`, and `DIR` pointing at the fixture tree. Packages run sequentially, and `test-fast` and `test-media` cannot run at the same time because they share the fixture tree.

## Permissions after restart

This project uses Allowlist mode. Terminal commands come from `.cursor/permissions.json` and `~/.cursor/permissions.json`. Git inspection commands such as `git status`, `git diff`, and `git log` are on that allowlist and should run without a prompt after restart.

Document fetches use the Agents **Fetch Domain Allowlist**. That setting is separate from `permissions.json`. If the list is empty, fetches such as `https://docs...` still prompt. Add `*` in Grok Build Settings under **Fetch Domain Allowlist** to allow any public docs page.

TUI fetch is already allowed via `~/.grok/config.toml` (`web_fetch = true` and `WebFetch` / `WebSearch`). This Agents Window session still needs the Fetch Domain Allowlist.

## Planning location

Write future planning documents under `docs/planning/`. `docs/planning` is the chosen folder; do not also create `docs/plan`.

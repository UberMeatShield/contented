# Contented

Contented is a local media browser and video-encoding app. Point it at a directory tree, and it treats subdirectories as **containers** and files as **contents** (images, video, text, PDF). A Gin server exposes a JSON API and serves an Angular 19 single-page UI so you can browse, search, tag, preview, download, and queue background work.

The current focus is web-oriented video work:

- ffmpeg re-encodes video to H.265 (`libx265` in software, or `hevc_nvenc` when an NVIDIA GPU is available).
- Preview generation creates resized images and video screens, GIFs, or PNG frames.
- Duplicate detection pairs an encoded `*_h265.mp4` file with its original, compares duration, samples frames, and uses perceptual hashes (`images4.Similar`) to decide whether the two files look like the same video.

The UI and CLI can both run against Postgres or purely in memory. Memory mode scans `DIR` and needs no database.

This project started as a GoBuffalo/Pop learning app and was later ported to Gin and GORM. Buffalo, Gulp, and grifts are gone.

See [docs/architecture.md](docs/architecture.md) for packages, managers, API groups, workers, and how the frontend is served.

## Requirements

- Go (this module currently declares `1.25`)
- Node.js and Yarn
- ffmpeg on `PATH` (previews, screens, encoding, duplicate checks)
- Optional: Docker, for Postgres
- A content directory with fixture or real media

Go tests also need Postgres. `make test-fast` is the usual check and uses the fixture tree at `mocks/content/` unless you override `DIR`. Run `make test-media` as well when media code changed.

## Configuration

Copy or edit `.env`. The important settings:

| Variable | Purpose |
|---|---|
| `DIR` or `CONTENT_DIR` | Fully qualified content root. Required. |
| `USE_DATABASE` | `true` for Postgres, `false` for in-memory. Default is `false`. |
| `GO_ENV` | Selects the database name `content_<env>` when `DB_NAME` is unset. |
| `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_PORT`, `DB_NAME` | Postgres connection. |
| `STATIC_RESOURCE_PATH` | Angular build output. Default `./public/build`. |
| `STATIC_LIBRARY_PATH` | Monaco and other static libraries. Default `./public/static`. |
| `READ_ONLY` | When `true`, create/update/delete APIs return 501. |
| `START_QUEUE_WORKERS` | Start the in-process task workers. Tests set this to `false`. |
| `ADDR` | Optional bind address. `0.0.0.0` listens on all interfaces, port 8080. |

Include/exclude regexes, preview settings, and encoding options are documented in `.env`.

`.env` historically used `EXCLUDE_EMPTY_CONTAINERS` and `ENCODING_FILENAME_MOD`. The Go config also accepts those aliases, plus the original names `EXCLUDE_EMPTY_CONTAINER` and `ENCODING_FILENAME_MODIFIER`.

## Database (optional)

Memory mode is the default. To use Postgres:

```bash
docker compose up -d db
```

Then set `USE_DATABASE="true"` in `.env` (or the environment) and populate from `DIR`:

```bash
export DIR="/full/path/"
make db-reset
make db-populate
```

Useful data commands, all of which honor `USE_DATABASE`:

```bash
export DIR="/full/path/"
make db-reset       # rebuild the Postgres schema; no-op in memory mode
make db-populate    # load containers and content
make tags           # import TAG_FILE and assign tags
make preview        # create image/video previews
make encode         # re-encode matching videos to H.265
make find-dupes     # write likely duplicate encoded files
```

`TAG_FILE` defaults to `mocks/content/dir2/tags.txt`.

## Running the app

```bash
make install        # go mod download && yarn install
make monaco-copy    # copy the Monaco editor assets used by tagging
make typescript     # production Angular build into public/build
make dev            # run the Gin server
```

Open `http://localhost:8080`. The default Makefile `DIR` is `./mocks/content/`.

For UI work, run the Angular watch build and the Go server in separate terminals:

```bash
make ngdev
make dev
```

Angular tests and lint:

```bash
make ngtest
make lint
```

Frontend tests use AnalogJS + Vitest (`yarn run ng test`). There is no Gulp pipeline.

## Docker

```bash
docker build -f Dockerfile -t contented .
docker compose up -d
```

Compose mounts `./mocks/content` at `/content` and starts Postgres. The image builds the Angular app, copies Monaco assets, and installs ffmpeg in the runtime image.

## Tests

Go tests need `DIR`, `GO_ENV=test`, Postgres, ffmpeg, and the fixture tree:

```bash
docker compose up -d db
make test-fast
```

Prefer `make test-fast` for ordinary Go checks. It runs worker, models, managers, and actions. Run `make test-media` as well when media code changed: `pkg/utils` preview, encode, ffmpeg, and duplicate detection. `make test` runs `test-fast` and then `test-media`.

Encoding-queue tests are currently disabled (`Xest*`) because they perform a full H.265 encode.

Tests share global config, the memory store, the GORM connection, and the fixture directory, so they run sequentially. `t.Parallel()` is not used.

## Keyboard shortcuts

These work in the browse UI when focus is not in an input:

| Key | Action |
|---|---|
| `w` / `s` | Previous / next container |
| `a` / `d` | Previous / next content |
| `f` | Load more contents in the current container |
| `x` | Download the current content |
| `e` | Fullscreen |
| `q` or Escape | Close fullscreen |
| `t` | Toggle favorite |

## Later work

The current follow-up plan is in [docs/planning/contented-follow-up.md](docs/planning/contented-follow-up.md).

The module is on Go 1.25 while current Go is 1.27. Gin, GORM, and related libraries can be bumped in a later pass. The UI is Angular 19 with NgModules and RxJS Observables. A later Angular upgrade can stay on Observables for HTTP, search debounce, and router/form streams; signals are optional.

Known leftovers that are documented rather than rewritten here: the manager is constructed per request, the task queue is in-process and is lost on restart, and some Ansible/Vagrant files still mention Buffalo.

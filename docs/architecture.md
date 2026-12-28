# Contented architecture

This is a map of the current Gin/GORM + Angular 22 app. It describes what the code does now, not the older Buffalo layout.

## Runtime shape

```mermaid
flowchart LR
  Browser[AngularSPA] --> Gin[GinServer]
  Gin --> Manager[ContentManager]
  Manager --> Memory[MemoryStorage]
  Manager --> Postgres[Postgres]
  Gin --> Queues[InProcessTaskQueues]
  Queues --> FFmpeg[ffmpeg]
  CLI[cmdScripts] --> Manager
```

`cmd/app/main.go` loads config, optionally initializes Postgres, registers Gin routes, starts workers once, and serves on `ADDR` or `:8080`.

`cmd/scripts/main.go` runs the same manager for `reset`, `populate`, `preview`, `encode`, `tags`, and `duplicates`.

## Packages

| Path | Role |
|---|---|
| `pkg/config` | Singleton `DirConfigEntry`, `.env` / environment loading, include/exclude matchers |
| `pkg/models` | GORM structs and Postgres init/migrate |
| `pkg/managers` | `ContentManager` interface, DB and memory implementations, preview/encode/duplicate helpers |
| `pkg/actions` | Gin handlers, route table, static UI serving, worker wrappers |
| `pkg/utils` | Filesystem discovery, ffmpeg preview/encode, in-memory store |
| `pkg/worker` | In-process `TaskQueue` channels |
| `pkg/test_common` | Shared test setup and fixture helpers |
| `src/` | Angular 22 NgModule SPA |

## Memory vs database

`USE_DATABASE` selects the manager:

- `false`: `ContentManagerMemory` backed by `utils.MemoryStorage`. Startup walks `DIR` to `MAX_SEARCH_DEPTH`.
- `true`: `ContentManagerDB` using GORM and Postgres. Populate with `make db-populate` / `CreateInitialStructure`.

Both implementations share `ContentManager`. Tests that care about behavior should initialize each backend and run the same `Validate*` function, as in `Test_ContainerDuplicateRemovalMemory` and `Test_ContainerDuplicateRemovalDB`.

There is no SQLite path. `database.yml` is a Buffalo leftover and is unused.

## HTTP API

Routes live in `pkg/actions/app.go`. The Angular client maps them in `src/contented/api_def.ts`.

- Health and SPA shells: `/status`, `/`, `/ui/*`, `/admin_ui/*`
- Files: `/api/preview/:id`, `/api/view/:id`, `/api/download/:id`, `/api/splash`
- Search: `/api/search/contents`, `/api/search/containers`
- CRUD: containers, contents, screens, tags
- Tasks: list and cancel `task_requests`
- Queues: `/api/editing_queue/:content_id/...` and `/api/editing_container_queue/:container_id/...`

`READ_ONLY=true` blocks API mutations before their handlers run and prevents direct access to Admin pages. It does not filter the readable library or provide authentication; a public deployment should serve a curated snapshot and permit only the required read routes.

Tag search accepts a JSON array (`["a","b"]`) or a comma-separated list (`a,b`). The UI currently sends comma-separated tags.

## Workers

Two in-process queues start when `START_QUEUE_WORKERS` is true:

- `ENCODING_QUEUE`: one concurrent H.265 encode
- `TASK_QUEUE`: up to ten concurrent screen, WebP, tagging, and duplicate jobs

The API creates a `TaskRequest`, then enqueues the task ID. Restarting the process drops in-flight queue work. There is no Redis worker.

## Media pipeline

- Image previews: resize files larger than `CREATE_PREVIEW_SIZE` into `<container>/container_previews/`.
- Video previews: `png`, `gif`, or `screens` (`PREVIEW_VIDEO_TYPE`).
- Encoding: skip files already in the target codec or listed in `CODECS_TO_IGNORE`; otherwise write `<name>_h265.mp4`.
- Duplicate encoded videos: require matching duration, extract frames, compare `images4` icons.

ffmpeg must be installed. libvmaf and 1-second SSIM hashing are not used.

## Frontend

The Angular app is an NgModule SPA under `src/`. It uses RxJS Observables and `HttpClient`, not signals or NgRx. `make typescript` writes `public/build`. The build includes the Monaco tagging editor as a separate chunk that loads when an editor is shown. Gin serves `public/build` and returns `index.html` for UI routes.

Dev loop: `make ngdev` watches the Angular build; `make dev` runs Gin.

## Tests

Go tests use real managers, fixture files, Postgres, and ffmpeg. They do not use mock managers.

Preferred pattern: `test_common.InitFakeApp(false|true)`, then `GetManagerTestSuite` or `InitFakeRouterApp`, then a shared `Validate*` helper.

Current isolation limits: global config, memory store, GORM connection, and writes into `DIR`. Packages run sequentially. Utils tests are the slow ffmpeg group.

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed.

Planning documents live in [docs/planning](planning/).

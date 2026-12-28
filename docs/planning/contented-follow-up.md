# Contented follow-up plan

This is the handoff plan. Read it first in a clean session. Last updated after the Angular 22 upgrade on the `upgrade_to_angular_20` branch. The next step is the public site, see "UI toolkit and the public site".

## Current state

Contented is a Gin/GORM media browser plus an Angular 22 NgModule SPA. It can run from memory or Postgres via `USE_DATABASE`. ffmpeg handles previews and H.265 encoding. Duplicate detection pairs `*_h265.mp4` with the original, compares duration, samples frames, and uses `images4.Similar`.

See [docs/architecture.md](../architecture.md) and [README.md](../../README.md) for the current runtime map.

The first cleanup pass (docs, setup fixes, shared Memory/DB tests, `test-fast` / `test-media` split) is merged to `main` in PR #610.

The Go modernization pass is merged to `main` in PR #611:

- Go 1.27 (`toolchain go1.27.5`) and every Go dependency at its latest version, including Gin 1.12, GORM 1.31, and pgx 5.13. CI reads the Go version from `go.mod`, and Docker uses `golang:1.27-alpine`.
- `x/exp/maps`, `pkg/errors`, and `lib/pq` replaced with the standard library and GORM.
- `ffmpeg-go` replaced with `pkg/utils/ffmpeg.go`. This also removed the AWS SDK. The media tests run the same ffmpeg commands as before, apart from `-loglevel error` on encodes.
- `imaging` and `nfnt/resize` replaced with `golang.org/x/image/draw`. `pkg/utils/content.go` registers the image formats explicitly.
- Postgres 18 in CI and docker-compose. An existing Postgres 13 container has to be recreated: `docker compose up -d -V db`, then `USE_DATABASE=true make db-reset db-populate`.
- NVIDIA encoding puts the GPU decode options before the input, where ffmpeg uses them, and retries with CPU decode if that fails. This has not been run on NVIDIA hardware yet.

Results before the merge: all Go tests pass locally, and `make vulncheck` went from 13 reachable vulnerabilities to none. The Docker image was built and checked before the last small dependency bumps and the NVIDIA change.

Do not commit unless asked. Never push without asking. Leave these untracked local files alone: `notes`, `Nubulock`, `DEFIANT.txt`. Do not edit the original Cursor plan file from the first session.

## Preferences

- Keep RxJS Observables for HTTP, search debounce, and router/form streams.
- Signals are optional later. They are not required for the Angular upgrade.
- Keep the existing real-manager test style. Tests use fixtures, Postgres, and ffmpeg. They do not use mock managers.
- `t.Parallel()` stays off until globals are isolated.
- Develop and test on the local Mac (Go, Node/yarn, ffmpeg). Only Postgres runs in a container day to day. Building and checking the Docker image is always the last step of a piece of work.

## Angular 19 to 22 (done)

The work is in local commits on `upgrade_to_angular_20`, one per step. Now in use: Angular and Material 22, TypeScript 6.0, Vite 8, Vitest 4, Analog 3, ESLint 10 with `eslint.config.mjs`, Monaco 0.58, and Node 26 from `.nvmrc` (also in CI and Docker).

Checked at the end: 77 UI tests pass, lint is clean, `make typescript` builds, and `make ui-check` passes against both the local app and the Docker image. `main.js` went from 3.55 MB to 1.31 MB.

Still to do from this work: run `make test-nvidia` on the Linux machine with an NVIDIA card.

### How to check UI changes

Run `yarn run ng test --watch=false`, `yarn run lint`, and `make typescript`. Then, with `make dev` running, run `make ui-check`. It drives headless Chrome with real key presses and covers the Monaco editor and a load of every page. It intercepts writes, so it does not change app data. Set `SHOTS=/some/dir` to save screenshots. The tag checks need the app to have tags, which `make dev` loads from `TAG_FILE`. To check a container, set `TAG_FILE=/content/dir2/tags.txt` on it and `APP_URL` on the script, and wait until `/api/containers` returns content.

If a shell reports Node 20, it is using the old nodejs.org install in `/usr/local/bin`. Run `source ~/.nvm/nvm.sh && nvm use`.

### Things to know

- **`ng update` picks mismatched versions here.** Set the versions in `package.json`, run `yarn install`, then run the migrations per package: `NG_DISABLE_VERSION_CHECK=1 npx ng update @angular/core --migrate-only --from 21 --to 22 --allow-dirty`. Without that variable it uses the newest CLI and can skip migrations.
- **Keep one Vite version.** If Vitest resolves a different Vite than the project, Yarn 1 fails with "could not find a copy of vite to link".
- **Zone.js stays on explicitly.** Angular is zoneless by default since 21, so `main.ts` and `src/test-setup.ts` call `provideZoneChangeDetection()`.
- **Components are marked `ChangeDetectionStrategy.Eager`.** OnPush is the default since 22, and the migration kept the old behaviour. HTTP also stays on XHR through `withXhr()`.
- **Lint rules turned off:** `prefer-inject`, `prefer-standalone`, and `prefer-on-push-component-change-detection`. Each would be its own refactor.
- **`fakeAsync` cannot advance router navigation** since 21. Await `router.navigate()` in an async test.

### Optional cleanup

- Deprecated but still working: `@angular/animations`, `@angular/platform-browser-dynamic`, `HttpClientTestingModule`, and `RouterTestingModule`.
- Newer majors not taken: Vitest 5, jsdom 31, zod 4, jquery 4, eslint-config-prettier 10. RxJS is held at 7.5 and 7.8 is available. TypeScript 7 is not supported by Angular 22.
- The spec files do not pass a plain `tsc` check. They use Jasmine-style calls such as `withContext` and `toBe(value, message)`, which Vitest runs but does not type.

### Package cleanup (done)

- Removed: `@nx/vite`, `@analogjs/platform`, `monaco-languages`, `prettier-eslint`, `vite-tsconfig-paths`, `@babel/runtime`, `path`, `jasmine-core`, `@types/jasmine`, `@types/lodash-es`.
- Added `lodash` and `@types/lodash`. The code imports `lodash` but only got it through two of the removed packages. It moved from 4.17.23 to 4.18.1, the only runtime package whose version changed.
- Moved `jquery` to `dependencies`, because `tagging_syntax.ts` uses it at runtime.
- Kept `@vitest/ui` and `@vitest/coverage-v8`. Nothing references them, but they are optional command-line tools.
- `yarn.lock` went from 9801 to 5231 lines and `node_modules` from 703 MB to 499 MB.

## Monaco editor (done)

`ngx-monaco-editor-v2` and `make monaco-copy` are gone. Monaco is part of the Angular build and loads only when an editor is shown.

- `monaco_loader.ts` imports Monaco and all its editor features, without the bundled languages. It starts the worker, loads the CSS, sets `window.monaco`, and registers the `tagging` language.
- `monaco_editor.cmp.ts` creates the editor outside the Angular zone and emits `valueChange` and `ready` inside it.
- `vscode_editor.cmp.ts` keeps our behaviour: tags, placeholder, height, and Escape. Keep its 20 ms delay before reading tokens, because the change event can fire before the model is updated.
- `monaco.css` is a separate entry in `angular.json`, because the CLI does not link CSS from a dynamic import.
- `src/test-setup.ts` replaces the loader in unit tests, since jsdom cannot render Monaco. `tagging_syntax.spec.ts` still runs the real tokenizer.
- Monaco is about 840 KB gzipped of JavaScript. Importing only some of `monaco-editor/features/*` in the loader would make it smaller.

### Tag detection notes

- Fixed: a line starting with a capital letter lost every tag before its last full stop. The section name rule in `tagging_syntax.ts` now matches only a line that is one capitalized word and a period, such as `Experience.`, and a tag wins over a section name.
- Not changed: `typeKeywords` tags such as Angular and Google Earth are highlighted but not listed under Tags, because `getTokens()` only looks for `keyword` tokens by default. Decide whether that is intended.

## UI toolkit and the public site

The goal is for part of this app to be a public resume site that looks current to recruiters and marketing people.

**Recommendation:** keep Angular Material for the app and admin screens. Add Tailwind for the public pages only.

### Why not replace Material

- It is maintained by the Angular team and released with each Angular major, so it is the lowest-risk toolkit to keep.
- 20 of 25 templates use it, including menus, dialogs, tables, paginators, and autocomplete. Tailwind only provides styling, so those would need a second library or our own code.
- Recruiters will see the home page and a few content pages, not the admin tables.

### Why it looks dated now

Most of this is our setup, not Material. Checked in a browser on 2026-12-27:

- **Fonts never load.** The theme asks for Open Sans and Roboto, but `src/index.html` only loads the icon font and there is no fallback, so text renders in Times.
- **No viewport tag.** At a 390 px phone width, the page still lays out about 1000 px wide.
- **No page description or link preview tags**, and the home page title is just "Home".
- Density is -4, card headers are solid blue bars, and the home page shows raw file names as headings.
- The home page downloads all of `main.js`, including the admin screens. Monaco is no longer in it.

### Steps

1. **Small fixes, any time.** Load the fonts (self-hosted if possible) with a `sans-serif` fallback, and add the viewport tag, page title, description, and link preview tags. Expect some layout fixes on phones once the viewport tag is in.
2. **Add Tailwind 4** for the public pages:
   - Keep it in its own `.css` file. Tailwind 4 is not meant to run through Sass, and the current styles are SCSS.
   - Leave out its base reset (Preflight) at first, because it can change how Material components look.
   - Share colours and fonts through the `--sys-*` variables the Material theme already sets.
3. **Build a proper resume page:** name and role, short summary, experience, projects, contact, and a PDF download. Use real HTML text, not text inside Monaco or an image. Keep the media browser and editor as linked project demos.
4. **Lazy-load the admin and editor routes**, so visitors do not download them.

### Alternatives checked

| Option | Notes |
|---|---|
| Spartan (`@spartan-ng/brain`, shadcn style) | MIT, Tailwind 4, needs Angular 21 or later. The best candidate if Material is ever dropped. |
| PrimeNG | Large component set, supports Angular 22. Now a commercial product with a free community license for individuals and small organizations, so not plain open source. |
| daisyUI or Flowbite | MIT. Useful for ready-made public page sections alongside Tailwind. |

### Before the site is public

- **`READ_ONLY=true` does not protect the task queue.** The `/api/editing_queue/*` and `/api/editing_container_queue/*` handlers and the task request delete use `GetManager`, not `ManagerCanCUD`. From reading the code, anyone could still queue encoding, tagging, or duplicate removal, and duplicate removal deletes content records. There is no login. Fix this and add tests before hosting it publicly.
- Hide the Admin menu when the site is read-only.

## Other follow-ups

- Isolate globals enough for limited parallel Go tests, if that is still wanted.
- `ReadFrameAsJpeg` panics when ffmpeg fails instead of returning an error.
- `.webp` images are marked corrupt because no webp decoder is registered.

## Deferred

Leave these for later unless a follow-up session explicitly takes them:

- Angular rewrite
- Replacing Angular Material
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
make typescript
make ui-check   # needs make dev running
make vulncheck
```

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed. Go tests need Postgres, ffmpeg, `GO_ENV=test`, and `DIR` pointing at the fixture tree. Packages run sequentially, and `test-fast` and `test-media` cannot run at the same time because they share the fixture tree.

## Permissions after restart

This project uses Allowlist mode. Terminal commands come from `.cursor/permissions.json` and `~/.cursor/permissions.json`. Git inspection commands such as `git status`, `git diff`, and `git log` are on that allowlist and should run without a prompt after restart.

Document fetches use the Agents **Fetch Domain Allowlist**. That setting is separate from `permissions.json`. If the list is empty, fetches such as `https://docs...` still prompt. Add `*` in Grok Build Settings under **Fetch Domain Allowlist** to allow any public docs page.

TUI fetch is already allowed via `~/.grok/config.toml` (`web_fetch = true` and `WebFetch` / `WebSearch`). This Agents Window session still needs the Fetch Domain Allowlist.

## Planning location

Write future planning documents under `docs/planning/`. `docs/planning` is the chosen folder; do not also create `docs/plan`.

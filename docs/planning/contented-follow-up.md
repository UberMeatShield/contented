# Contented follow-up plan

This is the handoff plan. Read it first in a clean session. Last updated 2026-12-27, after the npm package cleanup and the tag detection fix, and before the first Angular version bump. The next step is the type-only Monaco import, then Angular 20.

## Current state

Contented is a Gin/GORM media browser plus an Angular 19 NgModule SPA. It can run from memory or Postgres via `USE_DATABASE`. ffmpeg handles previews and H.265 encoding. Duplicate detection pairs `*_h265.mp4` with the original, compares duration, samples frames, and uses `images4.Similar`.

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

Do not commit unless asked. Leave these untracked local files alone: `notes`, `Nubulock`, `DEFIANT.txt`. Do not edit the original Cursor plan file from the first session.

## Preferences

- Keep RxJS Observables for HTTP, search debounce, and router/form streams.
- Signals are optional later. They are not required for the Angular upgrade.
- Keep the existing real-manager test style. Tests use fixtures, Postgres, and ffmpeg. They do not use mock managers.
- `t.Parallel()` stays off until globals are isolated.
- Develop and test on the local Mac (Go, Node/yarn, ffmpeg). Only Postgres runs in a container day to day. Building and checking the Docker image is always the last step of a piece of work.

## Next session: Angular 19 to 22

Work happens on the `upgrade_angular` branch, created from `main` after PR #611. Run `git status` first: the package cleanup, the tag fix, and this plan were not committed when this was written. If they still show as changes, get them committed before starting.

Order of work:

1. Remove unused npm packages and fix tag detection in capitalized sentences. Done.
2. Make the Monaco import type-only (step 1 of the Monaco section).
3. Angular 20, keeping the current Monaco packages.
4. Replace the Monaco wrapper (step 2 of the Monaco section), before Angular 21.
5. Angular 21, then Angular 22. Angular Material moves with each major.
6. Public site look, see "UI toolkit and the public site". Not during the version bumps.

Separately, run `make test-nvidia` on the Linux machine with an NVIDIA card. This does not block the Angular work.

Go one major at a time with `ng update`, one commit per major. Run `yarn run ng test --watch=false`, `yarn run lint`, and `make typescript` after each, and open the app with `make dev` to check browse, search, video, and the Monaco editor. Keep the NgModule and Observable structure.

### Starting point

Checked on 2026-12-27 with Node 26.15.1, after the package cleanup and the tag fix: 77 UI tests pass (1 skipped, 23 spec files), lint is clean, and `make typescript` builds with `main.js` at 3.55 MB.

Node 26 satisfies every Angular version in this plan. CI and Docker still use Node 20, which has to change by Angular 22. Local Node comes from `.nvmrc` (26), and the nvm default alias is also 26. If a shell still reports Node 20, it is using the old nodejs.org install in `/usr/local/bin`; run `source ~/.nvm/nvm.sh && nvm use`.

### Versions needed for each major

| | Angular 20 | Angular 21 | Angular 22 |
|---|---|---|---|
| Latest patch | 20.3.36 | 21.2.28 | 22.3.4 |
| TypeScript | 5.8 or 5.9 | 5.9 | 6.0 |
| Node | 20.19+, 22.12+, 24+ | 20.19+, 22.12+, 24+ | 22.22.3+, 24.15+, 26+ |
| ESLint, for angular-eslint | 8.57 or 9 | 8.57, 9, or 10 | 9 or 10 |
| Vitest, for `@angular/build` | 3 | 4 | 4 or 5 |
| `ngx-monaco-editor-v2`, if kept | 20.x | 21.x | 22.x |
| `monaco-editor`, if the wrapper is kept | 0.52 | 0.55 | 0.56 to 0.58 |
| `@analogjs/*` | 1.x works | 2.x or 3.x | 2.x or 3.x |

### Where the trouble is likely

- **Test tooling.** Analog, Vite (now 5), and Vitest (now 3) have to move together. Angular 21 is the first major that Analog 1.x does not support, so this lands there at the latest. All 23 spec files run through it.
- **Monaco.** `make monaco-copy` breaks at the version Angular 21 needs. See the Monaco section.
- **Node and ESLint.** Angular 22 needs Node changes in `.github/workflows/ci.yml` and the `Dockerfile`. It also needs ESLint 9, which uses a new config file format.
- **Zone.js.** The app uses `zone.js`, and 22 files use `fakeAsync` or `waitForAsync`. Check the update guide for zoneless defaults, and keep zone.js on for this upgrade.
- **Older APIs in the code.** `TestBed.get` (8 files), `HttpClientTestingModule` (21), `RouterTestingModule` (13), animations modules (17), and `platformBrowserDynamic` (2). Check each against the update guide. `ng update` may migrate some of them.
- **Templates.** `*ngIf` is in 21 files and `*ngFor` in 12, with no `@if` or `@for` yet. Do the control flow migration as its own commit, separate from a version bump.

### Package cleanup (done)

- Removed: `@nx/vite`, `@analogjs/platform`, `monaco-languages`, `prettier-eslint`, `vite-tsconfig-paths`, `@babel/runtime`, `path`, `jasmine-core`, `@types/jasmine`, `@types/lodash-es`.
- Added `lodash` and `@types/lodash`. The code imports `lodash` but only got it through two of the removed packages. It moved from 4.17.23 to 4.18.1, the only runtime package whose version changed.
- Moved `jquery` to `dependencies`, because `tagging_syntax.ts` uses it at runtime.
- Kept `@vitest/ui` and `@vitest/coverage-v8`. Nothing references them, but they are optional command-line tools.
- `yarn.lock` went from 9801 to 5231 lines and `node_modules` from 703 MB to 499 MB.

## Monaco editor: upgrade or swap

**Recommendation:** keep Monaco, drop `ngx-monaco-editor-v2`, and load Monaco's ESM build from a small component in this repo. Do it between Angular 20 and 21. The tag highlighting, completion, and token code stays as it is.

### What we have

- `ngx-monaco-editor-v2` is a thin wrapper. It loads Monaco's AMD build from `/public/static/monaco/min/vs`, creates the editor outside the Angular zone, and passes content changes back inside the zone.
- `vscode_editor.cmp.ts` holds our behaviour, and `tagging_syntax.ts` holds the `tagging` language and completion list. Both mostly use the plain Monaco API through `window.monaco`.
- **Monaco is loaded twice.** The import marked as types only in `vscode_editor.cmp.ts` also uses `KeyCode` and `ContentWidgetPositionPreference` as values. That puts 2.2 MB of Monaco in `main.js`, and the 3.6 MB AMD copy is loaded as well.

### Why the current setup cannot just be bumped

- Monaco deprecated the AMD build in 0.53 and no longer supports it. Every version of the wrapper up to 22.0.6 still loads it.
- From 0.55, `workerMain.js` and `codicon.ttf` are gone from `min/vs`, and `editor.main.js` is a small file that loads other files with hashed names. `make monaco-copy` would have to copy the whole folder (15 to 17 MB, against 4.2 MB now).
- Each wrapper major is tied to one Angular major and a range of Monaco versions, so all three have to move together.

### Options

| Option | Work | Result |
|---|---|---|
| Upgrade the wrapper with each Angular major | Small at first: new copy step, retest at 21 and 22 | Still on the unsupported AMD build |
| **In-repo component with Monaco ESM (recommended)** | One component, a worker setup, and changes to loading in `contented_module.ts` | Monaco and Angular upgrade independently, and `make monaco-copy` goes away |
| Switch to CodeMirror 6 | Rewrite the tokenizer, completion, placeholder, and tag detection | Probably smaller, but redoes the part that was hardest to get right |

Trial esbuild bundles of Monaco 0.58 ESM: 750 KB gzipped for the core editor plus suggestions, or 1209 KB with everything. The AMD file we load today is 931 KB gzipped, plus the copy in `main.js`. These were built outside the app, so building it through Angular and running the worker are still untested.

### Steps

1. **Type-only import.** Use `import type`, with constants for `KeyCode.Escape` (9) and `ContentWidgetPositionPreference.EXACT` (0). Tried and reverted: `main.js` drops from 3.55 MB to 1.25 MB, and tests pass. Check Escape and the placeholder in a browser, since tests do not cover them.
2. **Replace the wrapper**, still on Monaco 0.52, so only one thing changes at a time:
   - Load Monaco with a dynamic `import()`, so it stays out of `main.js`.
   - Create the editor outside the zone. Run both the content changes and the "ready" event inside `zone.run`. The wrapper emits "ready" outside the zone, which is the likely reason `monacoDigestHackery()` polls. Keep the polling until a browser check shows it is not needed.
   - Keep the 20 ms delay before reading tokens. It is there because the change event can fire before the model is updated.
   - The component calls `registerOnChange` on the wrapper, which replaces the callback `ngModel` registered. Use one explicit change output instead.
   - Set `MonacoEnvironment.getWorker` for the editor worker. The `tagging` language needs no other worker.
   - Set `window.monaco`, or pass the instance to `TagLang` and `getTokens()`.
3. **Move Monaco to 0.58** and import `monaco-editor/editor` plus only the features we use. Then remove `make monaco-copy` from the Makefile, `Dockerfile`, and CI. `tagging_syntax.spec.ts` imports `monaco-editor/esm/vs/editor/editor.api`, and that path changes too.

If step 2 goes badly, fall back to the first option. It still works through Angular 22.

### Behaviour to preserve

`tagging_syntax.spec.ts` runs the real Monaco tokenizer and `getTokens()`, so tag detection is covered. Rendering, typing, events, suggestions, and focus are not, and the older test in `vscode_editor.spec.ts` is still skipped. Before step 2, turn this list into a browser test if practical. Otherwise check it by hand after every step.

Checked in a browser on 2026-12-27 (Angular 19, Monaco 0.52), using Monaco's `type` command rather than physical key presses:

| Where | Action | Expected |
|---|---|---|
| `/admin_ui/editor_content/:id` | Type `notes on EC2 with GitLab and python ` | Words are highlighted, and Tags shows EC2, GitLab, python |
| Same | Type `Uses python and aws. Then ruby ` | Tags shows python, aws, ruby |
| Same | Clear the text | Tags is empty |
| Same | Type `Ang` | Suggestions show Angular and Angular.io |
| Same | Press Escape | The editor loses focus |
| `/ui/search` | Open the page | The placeholder shows, and disappears on typing |
| Same | Type `large aws ` quickly | One search request, with the full text |

Not checked yet: physical typing, saving a description, the read-only text view, and window resize.

### Tag detection notes

- Fixed: a line starting with a capital letter lost every tag before its last full stop. The section name rule in `tagging_syntax.ts` now matches only a line that is one capitalized word and a period, such as `Experience.`, and a tag wins over a section name.
- Not changed: `typeKeywords` tags such as Angular and Google Earth are highlighted but not listed under Tags, because `getTokens()` only looks for `keyword` tokens by default. Decide whether that is intended.

## UI toolkit and the public site

The goal is for part of this app to be a public resume site that looks current to recruiters and marketing people.

**Recommendation:** keep Angular Material for the app and admin screens. After Angular 22, add Tailwind for the public pages only. Do not swap toolkits during the version bumps.

### Why not replace Material

- It is maintained by the Angular team and released with each Angular major, so it is the lowest-risk toolkit for this upgrade.
- 20 of 25 templates use it, including menus, dialogs, tables, paginators, and autocomplete. Tailwind only provides styling, so those would need a second library or our own code.
- Recruiters will see the home page and a few content pages, not the admin tables.

### Why it looks dated now

Most of this is our setup, not Material. Checked in a browser on 2026-12-27:

- **Fonts never load.** The theme asks for Open Sans and Roboto, but `src/index.html` only loads the icon font and there is no fallback, so text renders in Times.
- **No viewport tag.** At a 390 px phone width, the page still lays out about 1000 px wide.
- **No page description or link preview tags**, and the home page title is just "Home".
- Density is -4, card headers are solid blue bars, and the home page shows raw file names as headings.
- The home page downloads all of `main.js`, including Monaco.

### Steps

1. **Small fixes, any time.** Load the fonts (self-hosted if possible) with a `sans-serif` fallback, and add the viewport tag, page title, description, and link preview tags. Expect some layout fixes on phones once the viewport tag is in.
2. **After Angular 22, add Tailwind 4** for the public pages:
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

## After Angular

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
make vulncheck
```

Prefer `make test-fast` for ordinary Go checks. Run `make test-media` as well when media code changed. Go tests need Postgres, ffmpeg, `GO_ENV=test`, and `DIR` pointing at the fixture tree. Packages run sequentially, and `test-fast` and `test-media` cannot run at the same time because they share the fixture tree.

## Permissions after restart

This project uses Allowlist mode. Terminal commands come from `.cursor/permissions.json` and `~/.cursor/permissions.json`. Git inspection commands such as `git status`, `git diff`, and `git log` are on that allowlist and should run without a prompt after restart.

Document fetches use the Agents **Fetch Domain Allowlist**. That setting is separate from `permissions.json`. If the list is empty, fetches such as `https://docs...` still prompt. Add `*` in Grok Build Settings under **Fetch Domain Allowlist** to allow any public docs page.

TUI fetch is already allowed via `~/.grok/config.toml` (`web_fetch = true` and `WebFetch` / `WebSearch`). This Agents Window session still needs the Fetch Domain Allowlist.

## Planning location

Write future planning documents under `docs/planning/`. `docs/planning` is the chosen folder; do not also create `docs/plan`.

// Browser checks for the parts jsdom cannot cover: Monaco typing, tag detection, focus and page loads.
//
// Needs the app running with the mock content (make dev), a production build (make typescript),
// and Google Chrome. Uses real key events. Writes are intercepted, so no app data is changed.
//
//   make ui-check
//   APP_URL=http://localhost:8080 CHROME=/path/to/chrome SHOTS=/tmp/shots node devops/ui-check.mjs
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const APP = process.env.APP_URL || 'http://localhost:8080';
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const SHOTS = process.env.SHOTS;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const results = [];
function check(name, ok, detail) {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  got: ${JSON.stringify(detail)}`}`);
}

async function startChrome() {
  const profile = mkdtempSync(join(tmpdir(), 'ui-check-'));
  const proc = spawn(CHROME, [
    '--headless=new',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--window-size=1400,1000',
    'about:blank',
  ]);
  const wsUrl = await new Promise((resolve, reject) => {
    let log = '';
    proc.on('error', reject);
    proc.on('exit', code => reject(new Error(`Chrome exited with ${code}\n${log}`)));
    proc.stderr.on('data', data => {
      log += data;
      const match = log.match(/DevTools listening on (ws:\S+)/);
      if (match) resolve(match[1]);
    });
  });
  const stop = async () => {
    const exited = new Promise(resolve => proc.once('exit', resolve));
    proc.kill();
    await exited;
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  return { wsUrl, stop };
}

async function openPage(wsUrl) {
  const { host } = new URL(wsUrl);
  const targets = await (await fetch(`http://${host}/json`)).json();
  const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });

  let nextId = 0;
  const pending = new Map();
  const page = { errors: [], requests: [], writes: [] };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });

  ws.onmessage = ({ data }) => {
    const msg = JSON.parse(data);
    if (msg.id) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      return msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
    }
    const p = msg.params;
    if (msg.method === 'Runtime.exceptionThrown') {
      page.errors.push(p.exceptionDetails.exception?.description || p.exceptionDetails.text);
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const text = p.args.map(a => a.value ?? a.description).join(' ');
      // Monaco only warns when its worker does not start, and then runs that code on the page.
      if (p.type === 'error' || (p.type === 'warning' && /web ?worker/i.test(text))) page.errors.push(text);
    } else if (msg.method === 'Network.requestWillBeSent') {
      page.requests.push(p.request.url);
    } else if (msg.method === 'Fetch.requestPaused') {
      const { method, url, postData } = p.request;
      if (method === 'GET') {
        send('Fetch.continueRequest', { requestId: p.requestId });
      } else {
        page.writes.push({ method, url, body: postData });
        send('Fetch.fulfillRequest', {
          requestId: p.requestId,
          responseCode: 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from(postData || '{}').toString('base64'),
        });
      }
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: '*/api/*' }] });

  page.eval = async expression => {
    const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description);
    return res.result.value;
  };
  // Returns the last value either way, so a failed check can report what it saw.
  page.waitFor = async (expression, test = Boolean, timeout = 8000) => {
    const end = Date.now() + timeout;
    let value;
    do {
      value = await page.eval(expression);
      if (test(value)) break;
      await sleep(50);
    } while (Date.now() < end);
    return value;
  };
  page.goto = async path => {
    page.errors.length = 0;
    page.requests.length = 0;
    page.writes.length = 0;
    await send('Page.navigate', { url: APP + path });
    await sleep(300);
    await page.waitFor(`document.readyState === 'complete'`);
  };
  page.click = async selector => {
    const box = await page.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) return null;
      el.scrollIntoView({ block: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    })()`);
    if (!box) throw new Error(`Nothing to click at ${selector}`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await send('Input.dispatchMouseEvent', { type, ...box, button: 'left', clickCount: 1 });
    }
  };
  page.key = async (key, keyCode, extra = {}) => {
    const event = { key, code: extra.code || key, windowsVirtualKeyCode: keyCode, ...extra };
    await send('Input.dispatchKeyEvent', { type: extra.text ? 'keyDown' : 'rawKeyDown', ...event });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  };
  page.type = async text => {
    for (const char of text) {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: char, text: char });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: char });
    }
  };
  page.clear = async () => {
    await page.key('a', 65, { code: 'KeyA', modifiers: 4, commands: ['selectAll'] });
    await page.key('Backspace', 8, { commands: ['deleteBackward'] });
  };
  page.resize = (width, height) =>
    send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  page.shot = async name => {
    if (!SHOTS) return;
    mkdirSync(SHOTS, { recursive: true });
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  };
  return page;
}

const LINES = `document.querySelector('.monaco-editor .view-lines')`;
const TEXT = `(${LINES}?.innerText || '').replace(/\\u00a0/g, ' ').trim()`;
const FOCUSED = `!!document.activeElement?.closest('.monaco-editor')`;
const TAGS = `[...document.querySelectorAll('.vs-code-tagging .content-tag')].map(e => e.textContent.trim()).sort().join()`;
const HIGHLIGHTED = `(() => {
  const spans = [...document.querySelectorAll('.monaco-editor .view-line span span')];
  const color = word => {
    const span = spans.find(s => s.textContent.trim() === word);
    return span && getComputedStyle(span).color;
  };
  return { tag: color('python'), plain: getComputedStyle(${LINES}.querySelector('.view-line > span')).color,
    words: spans.map(s => s.textContent) };
})()`;
const SUGGESTIONS = `[...document.querySelectorAll('.suggest-widget.visible .monaco-list-row .label-name')].map(e => e.textContent).join()`;

async function checkEditor(page, ids) {
  await page.goto(`/admin_ui/editor_content/${ids.image}`);
  check('editor renders', await page.waitFor(`!!${LINES}`));
  await page.waitFor(`!!document.querySelector('.vs-code-tagging')`);
  await sleep(500);

  await page.click('vscode-editor-cmp .monaco-editor .view-lines');
  check('editor takes focus on click', await page.waitFor(FOCUSED));
  await page.clear();
  await page.type('notes on EC2 with GitLab and python ');
  let tags = await page.waitFor(TAGS, v => v === 'EC2,GitLab,python');
  check('typed tags are listed', tags === 'EC2,GitLab,python', tags);
  const colors = await page.eval(HIGHLIGHTED);
  check('tags are highlighted', colors.tag && colors.tag !== colors.plain, colors);
  await page.shot('editor');

  await page.clear();
  tags = await page.waitFor(TAGS, v => v === '');
  check('clearing the text clears the tags', tags === '', tags);

  await page.type('Uses python and aws. Then ruby ');
  tags = await page.waitFor(TAGS, v => v === 'aws,python,ruby');
  check('tags in a capitalized sentence are listed', tags === 'aws,python,ruby', tags);

  await page.click('button[title="Save the description"]');
  await sleep(300);
  const saved = page.writes.find(w => w.method === 'PUT');
  check('save sends the typed description', saved?.body?.includes('Uses python and aws. Then ruby'), page.writes);

  await page.click('vscode-editor-cmp .monaco-editor .view-lines');
  await page.clear();
  const height = `document.querySelector('.monaco-editor').getBoundingClientRect().height`;
  const before = await page.eval(height);
  for (let i = 0; i < 12; i++) {
    await page.type('x');
    await page.key('Enter', 13, { text: '\r' });
  }
  const after = await page.waitFor(height, v => v > before);
  check('editor grows with the text', after > before, { before, after });

  await page.clear();
  await page.type('Ang');
  const suggestions = await page.waitFor(SUGGESTIONS, v => v.includes('Angular.io'));
  check('suggestions list Angular and Angular.io', /Angular(,|$)/.test(suggestions) && suggestions.includes('Angular.io'), suggestions);
  await page.shot('suggestions');
  const workers = `performance.getEntriesByType('resource').filter(r => /worker/i.test(r.name)).map(r => r.name)`;
  check('Monaco worker is loaded', (await page.eval(workers)).length > 0);

  await page.key('Escape', 27);
  await sleep(200);
  if (await page.eval(FOCUSED)) await page.key('Escape', 27); // The first one can close the suggestions
  check('Escape leaves the editor', !(await page.waitFor(FOCUSED, v => !v, 2000)));
  check('no errors in the editor page', page.errors.length === 0, page.errors);
}

async function checkSearch(page) {
  await page.goto('/ui/search');
  const search = '.search-cmp input[type=search]';
  const tile = '.search-results .preview-content';
  check('search opens with media tiles and without Monaco', (await page.waitFor(`!!document.querySelector('${tile}')`)) &&
    !page.requests.some(url => url.includes('monaco')));
  const firstTile = await page.eval(`document.querySelector('${tile} .tile-label')?.textContent.trim()`);
  await page.eval(`document.querySelector('${tile}')?.focus()`);
  await page.key('Enter', 13, { text: '\r' });
  check('search tile opens a dialog with the selected filename',
    await page.waitFor(`document.querySelector('[role=dialog] h2')?.textContent.trim() === ${JSON.stringify(firstTile)}`));
  await page.key('Escape', 27);
  check('search dialog returns focus to its tile', await page.waitFor(`document.activeElement?.matches('${tile}')`));
  await page.waitFor('!document.querySelector(".cdk-overlay-backdrop")');
  await page.click(search);
  check('search field takes focus', await page.waitFor(`document.activeElement?.matches('${search}')`));
  page.requests.length = 0;
  await page.type('large aws ');
  await page.waitFor(`new URLSearchParams(location.search).get('searchText') === 'large aws ' &&
    document.querySelector('.search-results')?.getAttribute('aria-busy') === 'false'`);
  const searches = page.requests.filter(u => u.includes('/api/search')).map(u => new URL(u).searchParams.get('search'));
  check('fast typing sends one search with the full text', searches.length === 1 && searches[0].trim() === 'large aws', searches);
  await page.shot('search');
  check('no errors in the search page', page.errors.length === 0, page.errors);

  await page.goto('/ui/search?searchText=large');
  const text = await page.waitFor(`document.querySelector('${search}')?.value`, v => v === 'large');
  check('search text from the URL is shown', text === 'large', text);

  await page.goto('/ui/search?mode=tags&searchText=Angular,Python&page=2&size=24');
  const tags = await page.waitFor(`document.querySelector('${search}')?.value`, v => v === 'Angular,Python');
  const tagRequest = page.requests.find(url => url.includes('/api/search') && new URL(url).searchParams.has('tags'));
  const params = tagRequest && new URL(tagRequest).searchParams;
  check('tag and page parameters survive a direct link',
    tags === 'Angular,Python' && params?.get('tags') === tags && params.get('page') === '2' && params.get('per_page') === '24');

  const next = '.search-bottom-paginator .mat-mdc-paginator-navigation-next';
  await page.goto('/ui/search?size=24');
  if (await page.waitFor(`!!document.querySelector('${next}:enabled')`, Boolean, 2000)) {
    await page.click(next);
    check('bottom pager changes the URL and returns focus to results',
      await page.waitFor(`new URLSearchParams(location.search).get('page') === '2' &&
        new URLSearchParams(location.search).get('size') === '24' &&
        document.activeElement?.matches('.search-heading h1')`));
  }
}

async function checkReadOnlyText(page, ids) {
  await page.goto(`/ui/content/${ids.text}`);
  const before = await page.waitFor(TEXT, v => v.length > 0);
  check('text content is shown', before.length > 0, before);
  await page.shot('text');
  await page.resize(900, 800);
  await sleep(500);
  check('text is still shown after a resize', (await page.eval(TEXT)).length > 0);
  await page.resize(1400, 1000);
  check('no errors in the text page', page.errors.length === 0, page.errors);
}

async function checkPages(page, ids) {
  const pages = {
    splash: ['/ui/splash', '.splash-cmp .splash-links a'],
    browse: ['/ui/browse/0/0', 'container-cmp img, contented-view img'],
    content: [`/ui/content/${ids.image}`, 'contented-view img'],
    video: ['/ui/video', 'video-preview-cmp'],
    'video edit': [`/admin_ui/editor_content/${ids.video}`, 'video-preview-cmp'],
    containers: ['/admin_ui/containers', '.admin-cnt .collection-actions'],
    tasks: ['/admin_ui/tasks', 'task-request-cmp'],
    'admin search': ['/admin_ui/search', '.search-duplicates input'],
  };
  for (const [name, [path, selector]] of Object.entries(pages)) {
    await page.goto(path);
    check(`${name} page renders`, await page.waitFor(`!!document.querySelector(${JSON.stringify(selector)})`), path);
    await sleep(700);
    check(`${name} page has no errors`, page.errors.length === 0, page.errors);
    await page.shot(name.replace(' ', '-'));
  }
}

async function checkCompactPages(page, ids) {
  const tile = '.search-results .preview-content';
  const visibleTiles = `(() => {
    const tiles = [...document.querySelectorAll('${tile}')].map(el => el.getBoundingClientRect());
    return tiles.filter(r => r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth).length;
  })()`;
  const noOverflow = 'document.documentElement.scrollWidth <= document.documentElement.clientWidth';
  await page.goto('/ui/search');
  await page.waitFor(`!!document.querySelector('${tile}')`);
  const desktop = await page.eval(visibleTiles);
  check('desktop Search fits at least 12 complete tiles', desktop >= 12, desktop);
  await page.shot('search-desktop');

  await page.resize(390, 844);
  for (const [name, path, selector] of [
    ['Search', '/ui/search', tile],
    ['Browse', '/ui/browse/0/0', '.cnt-contents .preview-content'],
    ['Home', '/ui/splash', '.splash-links a'],
    ['Media admin', '/admin_ui/search', '.search-duplicates input'],
    ['Media editor', `/admin_ui/editor_content/${ids.video}`, 'video-preview-cmp'],
    ['Collections admin', '/admin_ui/containers', '.collection-actions'],
    ['Tasks admin', '/admin_ui/tasks', '.task-table'],
  ]) {
    await page.goto(path);
    const ready = await page.waitFor(`!!document.querySelector('${selector}')`);
    check(`${name} renders and fits a 390px viewport`, ready && (await page.eval(noOverflow)));
    if (name === 'Search') {
      const tiles = await page.eval(visibleTiles);
      check('phone Search fits at least 9 complete tiles', tiles >= 9, tiles);
      console.log(`Search tiles fully visible: ${desktop} desktop, ${tiles} phone`);
    }
    await page.shot(`${name.toLowerCase().replace(' ', '-')}-phone`);
  }
  await page.resize(1400, 1000);
}

async function checkBrowseCollections(page) {
  const { results: collections } = await json('/api/containers');
  if (collections.length < 5) {
    console.log('SKIP  Browse paging: fewer than five fixture collections');
    return;
  }
  const panels = 'document.querySelectorAll(".contented-cnt")';
  await page.resize(1920, 1080);
  await page.goto('/ui/browse/0/0');
  check('wide Browse opens four collections', await page.waitFor(`${panels}.length === 4`));
  await page.waitFor('!document.querySelector(".contented-cnt mat-progress-bar")');
  check('wide Browse fits four full-width collections under one pager', await page.eval(`(() => {
    const stack = document.querySelector('.browse-collections').getBoundingClientRect();
    const bounds = [...${panels}].map(panel => panel.getBoundingClientRect());
    return bounds.length === 4 && bounds[3].bottom <= innerHeight && bounds.every((rect, i) =>
      rect.width === stack.width && (!i || rect.top >= bounds[i - 1].bottom)) &&
      document.querySelectorAll('.browse-pager').length === 1 &&
      !document.querySelector('.contented-cnt [aria-label="Next collections"]');
  })()`));
  const requests = page.requests.filter(url => /\/api\/containers\/\d+\/contents(?:\?|$)/.test(url));
  check('wide Browse fetches each visible collection just once', requests.length === 4 && new Set(requests).size === 4, requests);
  await page.shot('browse-collections-wide');

  const itemNext = '.contented-cnt:nth-child(2) .nav-content-next';
  if (await page.waitFor(`!!document.querySelector('${itemNext}:enabled')`, Boolean, 2500)) {
    await page.click(itemNext);
    check('item navigation stays in its collection and does not shift the page',
      await page.waitFor(`location.pathname === '/ui/browse/1/1' &&
        document.querySelector('.contented-cnt:nth-child(2)').matches('.active-collection') &&
        document.querySelector('.collection-range').textContent.includes('1–4')`));
  }

  await page.click('.browse-pager [aria-label="Next collections"]');
  check('next collection page stays within the available collections',
    await page.waitFor(`location.pathname.startsWith('/ui/browse/4/') &&
      ${panels}.length === ${Math.min(collections.length - 4, 4)}`));
  await page.click('.browse-pager [aria-label="Previous collections"]');
  check('previous collection page restores the first group',
    await page.waitFor(`location.pathname.startsWith('/ui/browse/0/') && ${panels}.length === 4`));

  await page.resize(1536, 864);
  check('shorter desktop Browse fits three collections with one row of previews each',
    await page.waitFor(`(() => {
      if (${panels}.length !== 3 || ${panels}[2].getBoundingClientRect().bottom > innerHeight) return false;
      const grids = [...document.querySelectorAll('.contented-cnt .media-grid')];
      return grids.length > 0 && grids.every(grid => {
        const tiles = [...grid.children].map(tile => tile.getBoundingClientRect());
        return tiles.length > 0 && tiles.every(tile => tile.top === tiles[0].top);
      });
    })()`));

  await page.resize(390, 844);
  check('Browse returns to two collections on phones',
    await page.waitFor(`${panels}.length === 2 && document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await page.resize(1400, 1000);
}

async function checkBrowsePreviewSize(page) {
  const toggle = '.preview-size-toggle';
  const tile = '.contented-cnt .tile-media';
  const selection = `document.querySelector('.contented-cnt .preview-content[aria-current="true"] .tile-label')?.textContent`;
  const pressed = value => `document.querySelector('${toggle}')?.getAttribute('aria-pressed') === '${value}'`;
  const measure = `Array.from(document.querySelectorAll('${tile}'), el => [el.clientWidth, el.clientHeight])[0]`;
  const contentRequests = () => page.requests.filter(url => /\/api\/containers\/\d+\/contents(?:\?|$)/.test(url)).length;
  const path = '/ui/browse/0/3';
  await page.resize(1920, 1080);
  await page.goto(path);
  const compact = await page.waitFor(measure);
  check('Browse defaults to compact previews', !!compact && await page.eval(pressed(false)));
  const selected = await page.eval(selection);
  const before = contentRequests();

  await page.click(toggle);
  check('Large previews double tile dimensions without changing the selected item or requesting collections again',
    !!compact && !!selected && await page.waitFor(`(() => {
      const size = ${measure};
      return ${pressed(true)} && size?.[0] >= ${compact[0] * 2} && size[1] >= ${compact[1] * 2} &&
        ${selection} === ${JSON.stringify(selected)} && location.pathname === '${path}';
    })()`) && contentRequests() === before);
  await page.shot('browse-large-previews');

  await page.goto('/ui/search');
  await page.goto(path);
  check('Browse remembers large previews after returning to the page', await page.waitFor(pressed(true)));

  await page.resize(390, 844);
  check('Large previews on phones keep the selected tile in view without horizontal overflow',
    await page.waitFor(`${pressed(true)} && ${selection} === ${JSON.stringify(selected ?? null)} &&
      document.querySelectorAll('.contented-cnt .preview-content').length <= 4 &&
      document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await page.click(toggle);
  check('Browse can switch back to compact previews', await page.waitFor(pressed(false)));
  await page.resize(1400, 1000);
}

async function checkFilmGallery(page) {
  await page.goto('/ui/video');
  check(
    'film library opens without Monaco',
    (await page.waitFor('!!document.querySelector("input[type=search]")')) &&
      !page.requests.some(url => url.includes('monaco'))
  );
  const still = '.screen-still';
  const hasStills = await page.waitFor(`!!document.querySelector('${still}')`, Boolean, 2500);
  if (hasStills) {
    await page.click(still);
    check(
      'view still opens a labeled dialog',
      await page.waitFor('document.querySelector("[role=dialog] h2")?.textContent.includes("Still at")')
    );
    await page.key('Escape', 27);
    check(
      'closing the still restores keyboard focus',
      await page.waitFor('document.activeElement?.matches(".screen-still")')
    );
  }
  await page.resize(390, 844);
  await page.goto('/ui/video');
  await page.waitFor('!!document.querySelector("video-preview-cmp")');
  check(
    'film library fits a 390px viewport',
    await page.eval(
      '!!document.querySelector("meta[name=viewport]") && document.documentElement.scrollWidth <= document.documentElement.clientWidth'
    )
  );
  if (hasStills) {
    const firstRow = await page.waitFor(
      `(() => {
      const tiles = [...document.querySelectorAll('screens-cmp .screen')].map(el => el.getBoundingClientRect());
      return tiles.filter(r => r.top === tiles[0]?.top && r.right <= innerWidth).length;
    })()`,
      count => count > 0
    );
    check('phone contact sheet fits multiple stills per row', firstRow >= 2, firstRow);
  }
  await page.resize(1400, 1000);
}

async function findBrowseVideo(contents) {
  const { results: collections } = await json('/api/containers');
  for (const film of contents.filter(c => !c.corrupt && c.content_type === 'video/mp4')) {
    const collectionIndex = collections.findIndex(c => c.id === film.container_id);
    if (collectionIndex < 0) continue;
    const { total: stills } = await json(`/api/contents/${film.id}/screens?per_page=1`);
    if (!stills) continue;
    const { results } = await json(`/api/containers/${film.container_id}/contents?per_page=200`);
    const itemIndex = results.findIndex(c => c.id === film.id);
    if (itemIndex >= 0) return { url: `/ui/browse/${collectionIndex}/${itemIndex}`, title: film.src, stills };
  }
}

async function checkVideoViewers(page, film) {
  if (!film) {
    console.log('SKIP  Browse and Search video layout: no MP4 fixture with stills');
    return;
  }
  const views = [
    { name: 'Browse', url: film.url, tiles: 'container-cmp', shell: '.content-browser-cmp',
      close: '.compact-video .close-icon', dialogs: 0 },
    { name: 'Search', url: `/ui/search?searchText=${encodeURIComponent(film.title)}`, tiles: '.search-results',
      shell: 'search-dialog', close: '[aria-label="Close preview"]', dialogs: 1 },
  ];
  for (const { name, url, tiles, shell, close, dialogs } of views) {
    const trigger = `Array.from(document.querySelectorAll('${tiles} .preview-content'))
      .find(tile => tile.querySelector('.tile-label')?.textContent.trim() === ${JSON.stringify(film.title)})`;
    const viewer = `${shell} .compact-video`;
    const still = `${viewer} .screen-still`;
    for (const [width, height] of [[1400, 900], [390, 844]]) {
      await page.resize(width, height);
      await page.goto(url);
      const tileReady = await page.waitFor(`!!(${trigger})`);
      check(`${name} has a video tile at ${width}px`, tileReady);
      if (!tileReady) continue;
      await page.eval(`(${trigger}).focus()`);
      await page.key('Enter', 13, { text: '\r' });
      const layout = await page.waitFor(`(() => {
        const region = document.querySelector('${viewer}');
        const dialog = region?.closest('mat-dialog-container');
        if (dialog && !dialog.matches('.mdc-dialog--open:not(.mdc-dialog--opening)')) return null;
        const player = region?.querySelector('video')?.getBoundingClientRect();
        const gallery = region?.querySelector('.content-video-screens')?.getBoundingClientRect();
        if (!player || !gallery) return null;
        const dialogBody = region.closest('.mat-mdc-dialog-content');
        const clip = dialogBody?.getBoundingClientRect();
        const stills = [...region.querySelectorAll('.screen')].map(el => el.getBoundingClientRect());
        const visible = stills.filter(r => r.top >= Math.max(0, clip?.top ?? 0) &&
          r.bottom <= Math.min(innerHeight, clip?.bottom ?? innerHeight) && r.right <= innerWidth).length;
        return {
          visible,
          arranged: ${width === 1400} ? player.right <= gallery.left + 1 : player.bottom <= gallery.top + 1,
          fits: document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
            (!dialogBody || (dialogBody.scrollTop === 0 && dialogBody.scrollWidth <= dialogBody.clientWidth))
        };
      })()`, result => result?.visible >= Math.min(film.stills, 3) && result.arranged && result.fits);
      check(`${name} opens the player with complete stills in view at ${width}px`,
        layout?.visible >= Math.min(film.stills, 3) && layout.arranged && layout.fits, layout);
      await page.shot(`${name.toLowerCase()}-video-${width}`);

      if (width === 1400 && layout?.visible) {
        await page.click(still);
        const count = 'document.querySelectorAll("[role=dialog]").length';
        check(`${name} still opens a larger view`, await page.waitFor(`${count} === ${dialogs + 1}`));
        await page.key('Escape', 27);
        check(`Closing the still keeps the ${name} player open`,
          await page.waitFor(`${count} === ${dialogs} && document.activeElement?.matches('${still}')`));
        await page.waitFor(`document.querySelectorAll('.cdk-overlay-backdrop').length === ${dialogs}`);
        const time = `${viewer} .screen:first-child .screen-time`;
        const label = await page.eval(`document.querySelector('${time}')?.textContent.trim()`);
        const seconds = label?.split(':').reduce((total, part) => total * 60 + Number(part), 0);
        if (seconds > 0) {
          await page.click(time);
          check(`${name} timestamp seeks the video`, await page.waitFor(`(() => {
            const video = document.querySelector('${viewer} video');
            return video?.readyState >= 1 && video.currentTime >= Math.min(${seconds}, video.duration) - 0.1;
          })()`, Boolean, 2500));
        }
      }

      if (layout) {
        await page.click(`${shell} ${close}`);
        check(`Closing ${name} video at ${width}px returns focus to its tile`,
          await page.waitFor(`!document.querySelector('${viewer}') && document.activeElement === (${trigger})`));
      }
    }
  }
  await page.resize(1400, 1000);
}

async function checkSearchTextPreview(page, text) {
  const tile = `Array.from(document.querySelectorAll('.search-result .preview-content'))
    .find(el => el.querySelector('.tile-label')?.textContent.trim() === ${JSON.stringify(text.src)})`;
  await page.resize(390, 844);
  await page.goto(`/ui/search?searchText=${encodeURIComponent(text.src)}`);
  if (await page.waitFor(`!!(${tile})`)) {
    await page.eval(`(${tile}).focus()`);
    await page.key('Enter', 13, { text: '\r' });
    check('Search still renders text previews on phones', await page.waitFor(`!!document.querySelector('search-dialog') && (${TEXT}).length > 0`));
  } else {
    check('Search still renders text previews on phones', false, text.src);
  }
  await page.resize(1400, 1000);
}

const json = async path => (await fetch(APP + path)).json();
const contents = (await json('/api/contents?per_page=200')).results;
const byType = type => contents.find(c => c.content_type.startsWith(type) && !c.corrupt)?.id;
const ids = {
  image: byType('image/png'),
  video: byType('video/'),
  text: byType('text/'),
};

const chrome = await startChrome();
try {
  const page = await openPage(chrome.wsUrl);
  await page.resize(1400, 1000);
  await checkEditor(page, ids);
  await checkSearch(page);
  await checkReadOnlyText(page, ids);
  await checkPages(page, ids);
  await checkCompactPages(page, ids);
  await checkBrowseCollections(page);
  await checkBrowsePreviewSize(page);
  await checkFilmGallery(page);
  await checkVideoViewers(page, await findBrowseVideo(contents));
  await checkSearchTextPreview(page, contents.find(c => c.id === ids.text));
} finally {
  await chrome.stop();
}
const failed = results.filter(ok => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;

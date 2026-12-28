import { fakeAsync, tick, TestBed, waitForAsync } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpParams } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { FormsModule } from '@angular/forms';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { RouterTestingHarness } from '@angular/router/testing';
import { provideRouter } from '@angular/router';

import { ContentBrowserCmp } from '../contented/content_browser.cmp';
import { ContentedService } from '../contented/contented_service';
import { ContentedModule } from '../contented/contented_module';
import { Container } from '../contented/container';
import { Content } from '../contented/content';
import { ApiDef } from '../contented/api_def';
import { GlobalNavEvents } from '../contented/nav_events';

import _ from 'lodash';
import $ from 'jquery';
import { MockData } from '../test/mock/mock_data';
import { describe, vi } from 'vitest';

describe('TestingContentBrowserCmp', () => {
  let service: ContentedService;
  let comp: ContentBrowserCmp;
  let el: HTMLElement;

  let httpMock: HttpTestingController;
  let harness: RouterTestingHarness;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FormsModule, ContentedModule, HttpClientTestingModule, NoopAnimationsModule],
      providers: [ContentedService, provideRouter([{ path: 'ui/browse/:idx/:rowIdx', component: ContentBrowserCmp }])],
      teardown: { destroyAfterEach: true },
    }).compileComponents();

    harness = await RouterTestingHarness.create();
    comp = await harness.navigateByUrl('/ui/browse/0/0', ContentBrowserCmp);
    service = TestBed.inject(ContentedService);
    httpMock = TestBed.inject(HttpTestingController);
    el = harness.fixture.debugElement.nativeElement;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('restores the requested collection and item from the route', async () => {
    comp = await harness.navigateByUrl('/ui/browse/2/3', ContentBrowserCmp);
    const items = MockData.getContentsResponse(5).results;
    httpMock.expectOne(ApiDef.contented.containers).flush({
      results: [
        { id: 10, total: 0 },
        { id: 11, total: 0 },
        { id: 2, total: items.length },
      ],
    });
    const url = ApiDef.contented.containerContent.replace('{cId}', '2');
    httpMock.expectOne(req => req.url === url).flush({ results: items, total: items.length });
    harness.detectChanges();

    expect(comp.getCurrentContainer()?.id).toBe(2);
    expect(comp.getCurrentContainer()?.getContent()?.id).toBe(items[3].id);
  });

  it('loads the remaining batches for a requested item beyond the first batch', fakeAsync(() => {
    service.LIMIT = 2;
    comp.setPosition(2, 3);
    const items = MockData.getContentsResponse(5).results.map((item, idx) => ({ ...item, idx }));
    httpMock.expectOne(ApiDef.contented.containers).flush({
      results: [
        { id: 10, total: 0 },
        { id: 11, total: 0 },
        { id: 2, total: items.length },
      ],
    });

    const url = ApiDef.contented.containerContent.replace('{cId}', '2');
    const page = (number: number) =>
      httpMock.expectOne(req => req.url === url && req.params.get('page') === String(number));
    page(1).flush({ results: items.slice(0, 2), total: items.length });
    page(2).flush({ results: items.slice(2, 4), total: items.length });
    page(3).flush({ results: items.slice(4), total: items.length });
    tick(1500);
    harness.detectChanges();

    expect(comp.getCurrentContainer()?.getContent()?.id).toBe(items[3].id);
  }));

  it('Should create a contented component', async () => {
    harness.detectChanges();
    const el = harness.fixture.debugElement.query(By.css('.content-browser-cmp'));
    expect(comp).toBeDefined('We should have the Contented comp');
    expect(el).toBeDefined('We should have a top level element');
    httpMock.expectOne(ApiDef.contented.containers).flush({ results: [] });
  });

  it('Should be able to load up the basic data and render an image for each', fakeAsync(() => {
    harness.detectChanges();
    MockData.handleCmpDefaultLoad(httpMock, harness);
    tick(2000);
    expect(comp.allCnts.length).withContext('We should have 4 containers set').toBe(6);

    let dirs = comp.getVisibleContainers();
    expect(dirs.length).toBe(comp.collectionLimit, 'Should only have the max visible containers present.');
    expect(dirs.length <= comp.allCnts.length).toBe(true, 'It should never have more data than we asked for.');

    harness.detectChanges();
    let dirEls = $('.contented-cnt', el);
    expect(dirEls.length).toBe(comp.collectionLimit, 'We should have the elements rendered.');
    expect($('.current-content-cnt').length).toBe(1, 'We should only have 1 selected cnt');
  }));

  it('loads one page of collections at a time and does not shift it when selecting an item', fakeAsync(() => {
    comp.updateLayout(1920, 1080);
    const containers = MockData.handleContainerLoad(httpMock);
    const load = (collections: Container[]) => {
      for (const cnt of collections) {
        const url = ApiDef.contented.containerContent.replace('{cId}', cnt.id.toString());
        httpMock.expectOne(req => req.url === url).flush(MockData.getContent(cnt.id, 2));
      }
    };
    load(containers.slice(0, 4));
    tick();
    harness.detectChanges();
    expect(comp.getVisibleContainers().map(cnt => cnt.id)).toEqual(containers.slice(0, 4).map(cnt => cnt.id));

    comp.selectContainer(comp.allCnts[2]);
    tick();
    harness.detectChanges();
    expect(comp.collectionStart).toBe(0);
    expect(comp.getCurrentContainer()?.id).toBe(containers[2].id);

    comp.moveCollectionPage(1);
    load(containers.slice(4));
    tick();
    harness.detectChanges();
    expect(comp.collectionStart).toBe(4);
    expect(comp.collectionEnd).toBe(containers.length);

    comp.moveCollectionPage(-1);
    tick();
    expect(comp.collectionStart).toBe(0);
    httpMock.expectNone(req => req.url.startsWith('/api/containers/') && req.url.endsWith('/contents'));
  }));

  it('sizes the collection page and its preview rows to the viewport', () => {
    httpMock.expectOne(ApiDef.contented.containers).flush({ results: [] });
    comp.updateLayout(3840, 2160);
    expect(comp.collectionLimit).toBe(4);
    expect(comp.previewColumns).toBe(14);

    comp.updateLayout(1536, 864);
    expect(comp.collectionLimit).toBe(3);
    expect(comp.previewColumns).toBe(9);

    comp.updateLayout(390, 844);
    expect(comp.collectionLimit).toBe(2);
    expect(comp.previewColumns).toBeUndefined();
  });

  it('switches to larger previews without changing collection paging when storage is disabled', () => {
    httpMock.expectOne(ApiDef.contented.containers).flush({ results: [] });
    const storage = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('Storage is disabled', 'SecurityError');
    });
    try {
      comp.updateLayout(1920, 1080);
      comp.togglePreviewSize();
      expect(comp.previewColumns).toBe(6);
      expect(comp.previewLimit).toBe(6);
      expect(comp.collectionLimit).toBe(4);

      comp.updateLayout(390, 844);
      expect(comp.previewLimit).toBe(2);
      expect(comp.collectionLimit).toBe(2);

      comp.togglePreviewSize();
      expect(comp.previewLimit).toBe(12);
    } finally {
      storage.mockRestore();
    }
  });

  it('Should be able to tell you that nothing was loaded up', fakeAsync(() => {
    expect(comp.emptyMessage).toBe(undefined);
    expect($('.no-content').length).toBe(0, 'Nothing is loaded.');
    harness.detectChanges();

    let containersReq = httpMock.expectOne(req => req.url === ApiDef.contented.containers);
    containersReq.flush([]);
    tick(1000);
    harness.detectChanges();

    expect(comp.emptyMessage).not.toBe(undefined, 'Now we should have an error message');
    expect($('.no-content').length).toBe(1, 'We should now have a visible UI msg');
  }));

  it('Should handle a click event to show a particular image.', fakeAsync(() => {
    harness.detectChanges();
    tick(2000);

    MockData.getPreview();
    MockData.handleCmpDefaultLoad(httpMock, harness);
    expect($('.content-full-view').length).withContext('It should not have a view').toBe(0);
    tick(10000);
    harness.detectChanges();
    tick(10000);
    harness.detectChanges();

    let cnt = comp.getCurrentContainer();
    expect(cnt).toBeDefined();
    if (!cnt) {
      throw new Error('no current test container.');
    }
    expect(cnt).withContext('There should be a current container').toBeDefined();
    const arr = MockData.getContentArr(cnt?.id, cnt?.total);
    cnt?.addContents(arr);

    let cl = cnt?.getContentList() || [];
    expect(cl).withContext('We should have a content list').toBeDefined();
    expect(cl.length).withContext('And we should have content').toEqual(cnt?.total);

    harness.detectChanges();
    let imgs = $('.preview-img');
    expect(imgs.length).withContext('A bunch of images should be visible').toBeGreaterThan(2);
    expect($('.content-full-view').length).withContext('It should not have a view').toBe(0);

    const tile = imgs[2].closest('button');
    expect(tile).toBeTruthy();
    tile?.click();
    tick(100);
    harness.detectChanges();

    let currLoc = $('.preview-content[aria-current="true"] img');
    let fullView = $('.full-view-img');
    expect(currLoc.length).withContext('It should be selected still').toBe(1);
    expect(fullView.length).withContext('It should now have a view').toBe(1);

    const previewUrl = currLoc.prop('src').replace('preview', 'view');
    expect(previewUrl).withContext('The full view should be /view/selectedId').toContain(fullView.prop('src'));
    tick(1000);
    harness.detectChanges();
  }));

  it('shows collection counts and can load the rest of a partial collection', () => {
    // Kick off a load and use the http controller mocks to return our containers
    harness.detectChanges();

    let cntRes = MockData.getPreview();
    let containers = cntRes.results;
    MockData.handleCmpDefaultLoad(httpMock, harness);

    expect(comp.loading).toBe(false, 'It should be fine with loading the containers');
    expect(comp.allCnts.length).toBeGreaterThan(0, 'There should be a number of containers');
    harness.detectChanges();

    expect(comp.idx).toBe(0, 'It should be on the default page');
    let dirs = $('.cnt-name');
    expect(dirs.length).toBe(2, 'There should be two containers present');
    expect(_.get(containers, '[0].name')).toBe($(dirs[0]).text(), 'It should have the dir id');
    expect(_.get(containers, '[1].name')).toBe($(dirs[1]).text(), 'It should have the dir name');

    const partial = $('.collection-meta').first();
    expect(Number(partial.find('.cnt-max-count').text())).toBeLessThan(Number(partial.find('.cnt-total').text()));
    expect($('.contented-cnt').first().find('.btn-full-load-ctn').length).toBe(1);
  });

  it('Pull in more contents in a dir', fakeAsync(() => {
    harness.detectChanges();
    MockData.handleCmpDefaultLoad(httpMock, harness);
    harness.detectChanges();
    tick(1000);

    let cnt: Container | undefined = comp.getCurrentContainer();
    expect(cnt).not.toBe(undefined);
    if (!cnt) {
      throw new Error('no current test container.');
    }
    cnt.contents = [];
    cnt.total = 4;
    cnt.count = 0;

    expect(cnt.total).withContext('There should be more to load').toBeGreaterThan(3);
    expect(cnt.count).withContext('The default count should be empty').toEqual(0);
    cnt.addContents(MockData.getContentArr(cnt.id, 2));
    expect(cnt.count).withContext('Added some default data').toEqual(2);

    service.LIMIT = 1;
    comp.loadMore();
    let url = ApiDef.contented.containerContent.replace('{cId}', cnt.id.toString());
    let loadReq = httpMock.expectOne(req => req.url === url);
    let checkParams: HttpParams = loadReq.request.params;
    expect(checkParams.get('per_page')).withContext('We set a different limit').toBe('1');

    let page = parseInt(checkParams.get('page') || '0', 10);
    let offset = page * service.LIMIT;
    expect(page).withContext('It should load more, not the beginning').toBeGreaterThan(0);
    expect(offset).withContext('Calculating the offset should be more than the current count').toEqual(3);
    tick(100);
    harness.detectChanges();

    const contentsAll = MockData.getContent(cnt.id, cnt.total);
    const results = contentsAll.results;
    contentsAll.results = results.slice(cnt.count, cnt.count + 1);

    loadReq.flush(contentsAll);
    harness.detectChanges();
    tick(100);
    expect(cnt.count).withContext('Now we should have loaded more based on the limit').toEqual(3);
    harness.detectChanges();
  }));

  it('Ensure indexing works at least somewhat and loads the last selected', fakeAsync(() => {
    harness.detectChanges();
    MockData.handleCmpDefaultLoad(httpMock, harness);
    harness.detectChanges();
    tick(10000); // Important to let the paged loading finish

    expect(_.isEmpty(comp.allCnts)).withContext('We should have content').toBe(false);
    expect(comp.allCnts.length).withContext('We should have containers').toBeGreaterThan(4);

    let lastIdx = comp.allCnts.length - 1;
    let cnt = comp.allCnts[lastIdx];
    expect(comp.idx).withContext('We should be at index 0').toEqual(0);

    console.log('Attempting to select', cnt.id);
    GlobalNavEvents.selectContainer(cnt);
    tick(1000);
    harness.detectChanges();
    tick(10000);
    expect(comp.idx).withContext('We should now be on the last index').toEqual(lastIdx);
    //console.log("Current", comp.getCurrentContainer(), cnt.id);
    harness.detectChanges();
    MockData.handleContainerContentLoad(httpMock, comp.getVisibleContainers(), 3);
    tick(1000);
    harness.detectChanges();
  }));

  it('Can handle rendering a text element into the page', waitForAsync(async () => {
    let containerId = 3;
    let container = new Container({
      id: containerId,
      total: 1,
      count: 0,
      contents: null,
    });

    let contentId = 42;
    let content = {
      id: contentId,
      content_type: 'text/plain; charset=utf-8',
      container_id: containerId,
      src: '/ab',
    };

    comp = await harness.navigateByUrl('/ui/browse/0/1', ContentBrowserCmp);
    let checkContent = new Content(content);
    expect(checkContent.shouldUseTypedPreview()).toEqual('article');

    harness.detectChanges();
    const cntReq = httpMock.expectOne(ApiDef.contented.containers);
    cntReq.flush({ results: [container] });
    harness.detectChanges();
    expect(comp.allCnts.length).toEqual(1);
    expect(comp.getVisibleContainers().length).toEqual(1);

    let url = ApiDef.contented.containerContent.replace('{cId}', containerId.toString());
    const contentReq = httpMock.match(r => r.url.includes(url));
    contentReq.forEach(r => r.flush({ results: [content] }));
    harness.detectChanges();
    expect($('.contented-cnt').length).withContext('We should have a container').toEqual(1);
    harness.detectChanges();

    harness.detectChanges();
    let contentDom = $('.preview-content');
    expect(contentDom.length).withContext("We don't have some sort of item").toEqual(1);

    /*  TODO: Currently the monaco editor does NOT play nice with the new route testing harness.
    contentDom.trigger('click');
    harness.detectChanges();
    await harness.fixture.whenRenderingDone();
    harness.detectChanges();

    httpMock.expectOne(ApiDef.contented.download.replace('{mcID}', contentId)).flush('What');
    harness.detectChanges();
    expect($('.preview-isarticle .tile-placeholder').length).withContext('Text media has a tile placeholder').toEqual(1);
    harness.detectChanges();

    httpMock.expectOne(r => r.url.includes(ApiDef.contented.tags)).flush(MockData.tags());
    expect($('vscode-editor-cmp').length).withContext('Text should load the editor').toEqual(1);
    */
  }));
});

import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';

import { FormsModule } from '@angular/forms';

import { provideRouter } from '@angular/router';

import { SearchCmp } from '../contented/search.cmp';
import { ContentedService } from '../contented/contented_service';
import { ContentedModule } from '../contented/contented_module';
import { ApiDef } from '../contented/api_def';

import { MockData } from '../test/mock/mock_data';
import { RouterTestingHarness } from '@angular/router/testing';
import { Content, VideoCodecInfoSchema } from './content';

describe('TestingSearchCmp', () => {
  let httpMock: HttpTestingController;
  let harness: RouterTestingHarness;
  const search = (params = '') => harness.navigateByUrl('/ui/search' + params, SearchCmp);
  const request = () => httpMock.expectOne(req => req.url === ApiDef.contented.searchContents);

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [FormsModule, ContentedModule, HttpClientTestingModule, NoopAnimationsModule],
      providers: [provideRouter([{ path: 'ui/search', component: SearchCmp }]), ContentedService],
      teardown: { destroyAfterEach: true },
    }).compileComponents();

    harness = await RouterTestingHarness.create();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads a shareable name search on entry', async () => {
    const comp = await search('?searchText=Cthulhu&page=2&size=24');
    const req = request();
    expect(req.request.params.get('search')).toBe('Cthulhu');
    expect(req.request.params.get('page')).toBe('2');
    expect(req.request.params.get('per_page')).toBe('24');
    req.flush(MockData.getSearch());
    harness.detectChanges();
    expect(comp.query.value).toBe('Cthulhu');
    expect(comp.loading).toBe(false);
    expect(harness.fixture.debugElement.query(By.css('.search-results button'))).toBeTruthy();
  });

  it('Should be able to create content for all search results without error', () => {
    let sr = MockData.getSearch();

    const first = sr.results[0];
    expect(first.content_type).toBe('video/mp4');
    const meta = JSON.parse(first.meta);
    expect(() => VideoCodecInfoSchema.parse(meta)).not.toThrow();

    for (const r of sr.results) {
      expect(() => new Content(r)).not.toThrow();
    }
  });

  it('preserves tag filters while paging and cancels superseded requests', async () => {
    const comp = await search('?mode=tags&searchText=comedy,%20film,%20comedy');
    httpMock.expectOne(req => req.url === ApiDef.contented.tags).flush({ results: [], total: 0 });
    const first = request();
    expect(first.request.params.get('tags')).toBe('comedy,film');
    expect(first.request.params.has('search')).toBe(false);
    first.flush(MockData.getSearch());
    const results = comp.content;

    await comp.navigate(2);
    const second = request();
    expect(second.request.params.get('page')).toBe('2');
    expect(second.request.params.get('tags')).toBe('comedy,film');
    expect(comp.content).toBe(results);
    await search('?searchText=another');
    expect(second.cancelled).toBe(true);
    request().flush({ results: [], total: 0 });
    expect(comp.content).toEqual([]);
    expect(comp.page).toBe(1);
  });

  it('keeps existing results on failure and can retry the same route', async () => {
    const comp = await search();
    request().flush(MockData.getSearch());
    const results = comp.content;
    await search('?page=2');
    request().flush({ error: 'Unavailable' }, { status: 503, statusText: 'Unavailable' });
    await harness.fixture.whenStable();
    expect(comp.failed).toBe(true);
    expect(comp.content).toBe(results);
    comp.retry();
    const retry = request();
    expect(retry.request.params.get('page')).toBe('2');
    retry.flush({ results: [], total: 0 });
    expect(comp.failed).toBe(false);
  });
});

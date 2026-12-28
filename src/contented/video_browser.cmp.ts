import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';

import { OnInit, OnDestroy, Component, ViewChild, Input, ChangeDetectionStrategy } from '@angular/core';
import { ContentedService, ContentSearchSchema, PageResponse } from './contented_service';
import { Content, Tag, VSCodeChange } from './content';
import { Container } from './container';
import { GlobalNavEvents, NavTypes, NavEventMessage } from './nav_events';
import { ActivatedRoute, Router } from '@angular/router';
import { FormBuilder, FormControl, FormGroup } from '@angular/forms';
import { GlobalBroadcast } from './global_message';

import { PageEvent as PageEvent } from '@angular/material/paginator';
import * as _ from 'lodash';
import { MatMenuTrigger } from '@angular/material/menu';

const DEFAULT_PAGE_SIZE = 24;
const PAGE_SIZES = [24, 48, 96];

@Component({
  selector: 'video-browser-cmp',
  templateUrl: './video_browser.ng.html',
  styleUrl: 'video_browser.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class VideoBrowserCmp implements OnInit, OnDestroy {
  @ViewChild(MatMenuTrigger) contextMenu: MatMenuTrigger | undefined;
  @Input() tags: Array<Tag> = [];

  searchText: string = ''; // Initial value
  searchType = new FormControl('text');
  currentTextChange: VSCodeChange = { value: '', tags: [] };
  changedSearch = _.debounce(
    (evt: VSCodeChange) => this.updateURL(1, this.pageSize, evt, this.collectionId, true),
    250
  );
  private readonly subscriptions = new Subscription();
  private searchRequest?: Subscription;
  private collectionId = '';
  private scrollToResults = false;

  options: FormGroup | undefined;
  fb: FormBuilder;

  public selectedContent: Content | undefined; // For keeping track of where we are in the page
  public selectedContainer: Container | undefined; // For filtering
  public content: Array<Content> | undefined;
  public containers: Array<Container> = [];

  public total = 0;
  public page = 1;
  public pageSize = DEFAULT_PAGE_SIZE;
  public readonly pageSizes = PAGE_SIZES;
  public loading: boolean = false;
  public searchFailed = false;

  constructor(
    public _contentedService: ContentedService,
    public route: ActivatedRoute,
    public router: Router,
    fb: FormBuilder
  ) {
    this.fb = fb;
  }

  public ngOnInit() {
    this.options = this.fb.group({ searchType: this.searchType });
    this.setupEvtListener();
    this.loadContainers();

    this.subscriptions.add(
      this.route.queryParamMap.subscribe(params => {
        const page = Number(params.get('page') || 1);
        const pageSize = Number(params.get('size'));
        const text = params.get('searchText') || '';
        const tags = params.getAll('tag');
        this.collectionId = params.get('collection') || '';
        this.selectedContainer = this.getContainer(this.collectionId);
        if (this.searchText !== text) {
          this.searchText = text;
        }
        this.currentTextChange = { value: text, tags };
        this.search(
          text,
          Number.isSafeInteger(page) && page > 0 ? page : 1,
          PAGE_SIZES.includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
          this.collectionId,
          tags
        );
      })
    );
  }

  ngOnDestroy() {
    this.changedSearch.cancel();
    this.searchRequest?.unsubscribe();
    this.subscriptions.unsubscribe();
  }

  public contextMenuPosition = { x: '0px', y: '0px' };
  onContextMenu(event: MouseEvent, content: Content) {
    event.preventDefault();
    if (!this.contextMenu) {
      return;
    }
    this.contextMenuPosition.x = event.clientX + 'px';
    this.contextMenuPosition.y = event.clientY + 'px';
    this.contextMenu.menuData = { content: content };
    this.contextMenu.menu?.focusFirstItem('mouse');
    this.contextMenu.openMenu();
  }

  addFavorite(content: Content) {
    GlobalNavEvents.favoriteContent(content);
  }

  public toggleDuplicate(content: Content) {
    if (this.allowEditing) {
      GlobalNavEvents.toggleDuplicate(content);
    }
  }

  get allowEditing() {
    return this._contentedService.allowEditing;
  }

  public loadContainers() {
    this.subscriptions.add(
      this._contentedService.getContainers().subscribe({
        next: (cnts: PageResponse<Container>) => {
          this.containers = cnts.results || [];
          this.selectedContainer = this.getContainer(this.collectionId);
        },
        error: err => {
          GlobalBroadcast.error('Containers could not load', err);
        },
      })
    );
  }

  // This will listen to nav events.
  public setupEvtListener() {
    this.subscriptions.add(
      GlobalNavEvents.navEvts.subscribe({
        next: (evt: NavEventMessage) => {
          switch (evt.action) {
            case NavTypes.NEXT_MEDIA:
              this.next();
              break;
            case NavTypes.PREV_MEDIA:
              this.prev();
              break;
            case NavTypes.HIDE_FULLSCREEN:
              if (this.selectedContent) {
                this.scrollFilm(this.selectedContent);
              }
              break;
            case NavTypes.LOAD_MORE:
              // this.loadMore();
              // It might not be TOO abusive to override this and make it page next?
              break;
            case NavTypes.SELECT_MEDIA:
              this.selectContent(evt.content);
              break;
            case NavTypes.SELECT_CONTAINER:
              this.selectContainer(evt.cnt);
              break;
            case NavTypes.VIEW_FULLSCREEN:
              if (!evt.content && this.selectedContent) {
                GlobalNavEvents.viewFullScreen(this.selectedContent);
              }
              break;
            default:
              break;
          }
        },
      })
    );
  }

  public selectContainer(cnt: Container | undefined) {
    this.updateURL(1, this.pageSize, this.currentTextChange, cnt ? String(cnt.id) : '');
  }

  public next() {
    // It should have a jump to scroll location for the currently selected item
    if (this.selectedContent && this.content) {
      let idx = _.findIndex(this.content, { id: this.selectedContent.id });
      if (idx + 1 < this.content.length) {
        let m = this.content[idx + 1];
        if (m.id != this.selectedContent.id) {
          GlobalNavEvents.selectContent(m, new Container({ id: m.container_id }));
        }
      } else if (this.page * this.pageSize < this.total) {
        this.updateURL(this.page + 1);
      }
    }
  }

  public prev() {
    if (this.selectedContent && this.content) {
      let idx = _.findIndex(this.content, { id: this.selectedContent.id });
      if (idx - 1 >= 0) {
        let m = this.content[idx - 1];
        if (m.id != this.selectedContent.id) {
          GlobalNavEvents.selectContent(m, new Container({ id: m.container_id }));
        }
      } else if (this.page - 1 >= 1) {
        this.updateURL(this.page - 1);
      }
    }
  }

  public selectContent(content: Content | undefined) {
    const changed = this.selectedContent?.id !== content?.id;
    this.selectedContent = content;
    if (content && changed) {
      this.scrollFilm(content);
    }
  }

  private scrollFilm(content: Content) {
    document.getElementById(`view_content_${content.id}`)?.scrollIntoView?.({ block: 'nearest' });
  }

  getValues() {
    return this.options?.value;
  }

  pageEvt(evt: PageEvent) {
    this.scrollToResults = true;
    this.updateURL(evt.pageSize === this.pageSize ? evt.pageIndex + 1 : 1, evt.pageSize);
  }

  goToFirstPage() {
    this.updateURL(1);
  }

  private updateURL(
    page: number,
    size = this.pageSize,
    search = this.currentTextChange,
    collection = this.collectionId,
    replaceUrl = false
  ) {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParamsHandling: 'merge',
      queryParams: {
        searchText: search.value || null,
        tag: search.tags.length ? search.tags : null,
        collection: collection || null,
        page: page === 1 ? null : page,
        size: size === DEFAULT_PAGE_SIZE ? null : size,
      },
      replaceUrl,
    });
  }

  retrySearch() {
    const params = this.route.snapshot.queryParamMap;
    const page = Number(params.get('page') || 1);
    this.search(
      this.currentTextChange.value,
      Number.isSafeInteger(page) && page > 0 ? page : 1,
      this.pageSize,
      this.collectionId,
      this.currentTextChange.tags
    );
  }

  public search(
    search: string = '',
    page: number = 1,
    perPage: number = DEFAULT_PAGE_SIZE,
    cntId: string = '',
    tags: Array<string> = []
  ) {
    this.searchRequest?.unsubscribe();
    this.loading = true;
    this.searchFailed = false;
    this.pageSize = perPage;

    const cs = ContentSearchSchema.parse({
      search,
      cId: cntId,
      page,
      per_page: perPage,
      contentType: 'video',
      tags,
    });

    this.searchRequest = this._contentedService
      .searchContent(cs)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: res => {
          let content = res.results;
          let total = res.total || 0;

          this.page = page;
          this.content = content;
          this.total = total;
          this.selectedContent = content.find(film => film.id === this.selectedContent?.id) ?? content[0];
          GlobalNavEvents.selectContent(this.selectedContent, undefined);
          if (this.scrollToResults) {
            this.scrollToResults = false;
            document.getElementById('film-results')?.focus({ preventScroll: true });
            document.getElementById('film-results')?.scrollIntoView?.({ block: 'start' });
          }
        },
        error: err => {
          this.searchFailed = true;
          GlobalBroadcast.error('Failed to search for video content.', err);
        },
      });
  }

  public getContainer(cId: string) {
    return this.containers.find(container => String(container.id) === cId);
  }
}

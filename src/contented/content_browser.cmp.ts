import { Subscription } from 'rxjs';
import {
  OnInit,
  OnDestroy,
  Component,
  Input,
  HostListener,
  ChangeDetectionStrategy,
  DOCUMENT,
  inject,
} from '@angular/core';
import { ContentedService } from './contented_service';
import { Container, LoadStates } from './container';
import { Content } from './content';
import { finalize } from 'rxjs/operators';

import { ActivatedRoute, Router, ParamMap } from '@angular/router';
import { GlobalNavEvents, NavTypes, NavEventMessage } from './nav_events';

import { GlobalBroadcast } from './global_message';
import _ from 'lodash';

const PREVIEW_SIZE_KEY = 'contented.browse.preview-size';

@Component({
  selector: 'content-browser',
  templateUrl: 'content_browser.ng.html',
  styles: `
    .browse-collections {
      display: grid;
      align-items: start;
      gap: 8px;
    }
    .browse-wide-page {
      max-inline-size: 144rem;
    }
    .browse-large-previews {
      --media-grid-min: 302px;
    }
    @media (max-width: 560px) {
      .browse-large-previews {
        --media-grid-min: 222px;
      }
    }
    .browse-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
    }
    .preview-size-toggle {
      --mat-outlined-button-container-height: 36px;
    }
    .preview-size-toggle[aria-pressed='true'] {
      background: var(--sys-primary-container, #e1ebff);
      color: var(--sys-on-primary-container, #192237);
    }
    .contented-cnt {
      padding: 6px;
    }
    .active-collection {
      border-color: var(--sys-primary, #2257aa);
    }
    .browse-pager {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 0.875rem;
    }
    .browse-pager button {
      --mdc-icon-button-state-layer-size: 36px;
      --mat-icon-button-touch-target-size: 36px;
    }
    .collection-range {
      color: var(--sys-on-surface-variant, #455065);
    }
  `,
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContentBrowserCmp implements OnInit, OnDestroy {
  @Input() maxVisible?: number;
  @Input() perRow: number = 6; // How many items per row should we be viewing
  @Input() rowIdx: number = 0; // Which row (content item) are we on
  @Input() idx: number = 0; // Which item within the container are we viewing

  public loading: boolean = false;
  public emptyMessage: string | undefined;
  public largePreviews = false;
  private compactPreviewColumns?: number;
  private phoneLayout = false;
  private collectionRows = 2;
  private readonly document = inject(DOCUMENT);
  private readonly subscriptions = new Subscription();
  private readonly loadingDeepLinks = new Set<number>();

  // TODO: Remove this listener
  public fullScreen: boolean = false; // Should we view fullscreen the current item
  public containers: Array<Container> = []; // Current set of visible containers
  public allCnts: Array<Container> = []; // All the containers we have loaded

  constructor(
    public _contentedService: ContentedService,
    public route: ActivatedRoute,
    public router: Router
  ) {}

  public ngOnInit() {
    try {
      this.largePreviews = this.document.defaultView?.localStorage.getItem(PREVIEW_SIZE_KEY) === 'large';
    } catch {
      // Storage may be disabled; compact is still the default.
    }
    this.updateLayout();
    this.setupEvtListener();
    this.subscriptions.add(
      this.route.paramMap.subscribe({
        next: (res: ParamMap) => {
          this.setPosition(
            res.get('idx') ? parseInt(res.get('idx') || '0', 10) : this.idx,
            res.get('rowIdx') ? parseInt(res.get('rowIdx') || '0', 10) : this.rowIdx
          );
        },
        error: err => {
          GlobalBroadcast.error('Failed to set position using route', err);
        },
      })
    );

    if (_.isEmpty(this.allCnts)) {
      this.loadContainers(); // Do this after the param map load potentially
    }
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  @HostListener('window:resize')
  public updateLayout(width = document.documentElement.clientWidth || window.innerWidth, height = window.innerHeight) {
    const wide = width >= 1500 && height >= 800;
    const previousLimit = this.collectionLimit;
    this.phoneLayout = width <= 560;
    // Reserve room for gutters and keep the preview window on a single row.
    // The column cap matches the wide page's max width at the default font size.
    this.compactPreviewColumns = wide ? Math.min(14, Math.floor(width / 160)) : undefined;
    this.collectionRows = wide ? (height >= 960 ? 4 : 3) : 2;
    if (this.collectionLimit !== previousLimit) {
      this.loadVisibleCollections();
    }
  }

  get previewColumns() {
    if (this.compactPreviewColumns === undefined) return undefined;
    return this.largePreviews ? Math.floor(this.compactPreviewColumns / 2) : this.compactPreviewColumns;
  }

  get previewLimit() {
    if (this.previewColumns !== undefined) return this.previewColumns;
    if (!this.largePreviews) return this.perRow * 2;
    return this.phoneLayout ? 2 : this.perRow;
  }

  public togglePreviewSize() {
    this.largePreviews = !this.largePreviews;
    try {
      this.document.defaultView?.localStorage.setItem(PREVIEW_SIZE_KEY, this.largePreviews ? 'large' : 'compact');
    } catch {
      // Keep using the selected size for this visit when storage is disabled.
    }
  }

  get collectionLimit() {
    return Math.max(1, this.maxVisible ?? this.collectionRows);
  }

  get collectionStart() {
    const idx = Math.max(0, Math.min(this.idx, this.allCnts.length - 1));
    return Math.floor(idx / this.collectionLimit) * this.collectionLimit;
  }

  get collectionEnd() {
    return Math.min(this.collectionStart + this.collectionLimit, this.allCnts.length);
  }

  public moveCollectionPage(step: -1 | 1) {
    const target = this.allCnts[this.collectionStart + step * this.collectionLimit];
    if (target) {
      GlobalNavEvents.hideFullScreen();
      this.selectContainer(target);
    }
  }

  public setupEvtListener() {
    this.subscriptions.add(
      GlobalNavEvents.navEvts.subscribe({
        next: (evt: NavEventMessage) => {
          switch (evt.action) {
            case NavTypes.NEXT_CONTAINER:
              this.next();
              break;
            case NavTypes.PREV_CONTAINER:
              this.prev();
              break;
            case NavTypes.LOAD_MORE:
              this.loadMore();
              break;
            case NavTypes.SELECT_MEDIA:
              if (evt.content) {
                this.selectedContent(evt.content, evt.cnt);
              }
              break;
            case NavTypes.SELECT_CONTAINER:
              this.selectContainer(evt.cnt);
              break;
            default:
              break;
          }
        },
      })
    );
  }

  public loadMore() {
    const current = this.getCurrentContainer();
    if (current) {
      this.loadMoreInDir(current);
    }
  }

  // Mostly for tests since testing full routing params is a god damn pain.
  public setPosition(idx: number, rowIdx: number) {
    this.loadView(idx, rowIdx);
  }

  public loadContainers() {
    this.loading = true;
    this.subscriptions.add(
      this._contentedService
        .getContainers()
        .pipe(
          finalize(() => {
            this.loading = false;
          })
        )
        .subscribe({
          next: res => {
            this.previewResults(res.results);
          },
          error: err => {
            console.error(err);
          },
        })
    );
  }

  public loadMoreInDir(cnt: Container) {
    if (cnt.count < cnt.total && cnt.loadState === LoadStates.Partial) {
      this.loading = true;
      this.subscriptions.add(
        this._contentedService
          .loadMoreInDir(cnt)
          .pipe(
            finalize(() => {
              this.loading = false;
            })
          )
          .subscribe({
            next: res => {
              this.cntResults(cnt, res);
            },
            error: err => {
              console.error(err);
            },
          })
      );
    }
  }

  public cntResults(cnt: Container, response: { total: number; results: Array<Content> }) {
    // console.log("Results loading, what is in the results?", response);
    cnt.addContents(response?.results);
  }

  public reset() {
    this.idx = 0;
    this.allCnts = [];
    this.emptyMessage = undefined;
  }

  public getVisibleContainers() {
    return this.allCnts.slice(this.collectionStart, this.collectionEnd);
  }

  private loadVisibleCollections() {
    for (const cnt of this.getVisibleContainers()) {
      const request = this._contentedService.initialLoad(cnt);
      if (request) {
        this.subscriptions.add(
          request.subscribe({
            next: () => {
              if (cnt === this.getCurrentContainer()) {
                this.selectLoadedItem(cnt);
              }
            },
            error: err => {
              cnt.loadState = LoadStates.NotLoaded;
              console.error(err);
            },
          })
        );
      }
    }
  }

  public selectContainer(cnt: Container | undefined) {
    if (!cnt) {
      return;
    }
    let idx = _.findIndex(this.allCnts, { id: cnt.id });
    if (idx >= 0) {
      this.idx = idx;
      console.log('This idx', this.idx);
      this.selectionEvt();
    }
  }

  // Ensure the route is set and if we moved containers it should show
  // what has been selected.
  public selectionEvt() {
    let cnt = this.getCurrentContainer();
    if (cnt) {
      this.rowIdx = cnt.rowIdx;
      this.loadVisibleCollections();
      if (!cnt.getContent()) this.updateRoute();
      this.selectLoadedItem(cnt);
    }
  }

  public getCurrentContainer(): Container | undefined {
    if (this.idx < this.allCnts.length && this.idx >= 0) {
      return this.allCnts[this.idx];
    }
    return undefined;
  }

  public updateRoute() {
    let cnt = this.allCnts[this.idx];
    this.router.navigate([`/ui/browse/${this.idx}/${cnt.rowIdx}`]);
  }

  public next(selectFirst: boolean = true) {
    if (this.allCnts && this.idx + 1 < this.allCnts.length) {
      this.idx++;
      this.selectionEvt();
    }
  }

  public prev(selectLast: boolean = false) {
    if (this.idx > 0) {
      this.idx--;
      this.selectionEvt();
    }
  }

  public previewResults(containers: Array<Container>) {
    // console.log("Results returned from the preview results.", containers);
    this.allCnts = containers || [];
    if (_.isEmpty(containers)) {
      this.emptyMessage = 'No Directories found, did you load the DB?';
    } else {
      // Maybe just read the current param from the route
      this.loadView(this.idx, this.rowIdx, true);
    }
    return this.allCnts;
  }

  public fullLoadDir(cnt: Container) {
    if (this.loadingDeepLinks.has(cnt.id)) return;
    this.loadingDeepLinks.add(cnt.id);
    this.subscriptions.add(
      this._contentedService
        .fullLoadDir(cnt)
        .pipe(finalize(() => this.loadingDeepLinks.delete(cnt.id)))
        .subscribe({
          next: () => {
            if (cnt === this.getCurrentContainer() && cnt.getContent()) {
              GlobalNavEvents.selectContent(cnt.getContent(), cnt);
            }
          },
          error: err => console.error('Failed to load', err),
        })
    );
  }

  public loadView(idx: number, rowIdx: number, triggerSelect: boolean = false) {
    const previous = this.getCurrentContainer();
    this.idx = Math.max(0, Number.isInteger(idx) ? idx : 0);
    if (this.allCnts.length) this.idx = Math.min(this.idx, this.allCnts.length - 1);
    const current = this.getCurrentContainer();
    const nextRow = Number.isInteger(rowIdx) && rowIdx >= 0 && (!current || rowIdx < current.total) ? rowIdx : 0;
    const changed = current !== previous || current?.rowIdx !== nextRow;
    this.rowIdx = nextRow;
    if (current) current.rowIdx = nextRow;
    this.loadVisibleCollections();
    if (current && (triggerSelect || changed)) {
      this.selectLoadedItem(current);
    }
  }

  private selectLoadedItem(cnt: Container) {
    const item = cnt.getContent();
    if (item) {
      GlobalNavEvents.selectContent(item, cnt);
    } else if (cnt.loadState === LoadStates.Partial && cnt.count > 0 && cnt.rowIdx < cnt.total) {
      this.fullLoadDir(cnt);
    }
  }

  // Could probably move this into a saner location
  public selectedContent(content: Content | undefined, cnt: Container | undefined) {
    if (!cnt) {
      return;
    }
    //console.log("Click event, change currently selected indexes, container etc", content, cnt);
    let idx = _.findIndex(this.allCnts, { id: cnt ? cnt.id : -1 });
    if (idx >= 0) {
      this.idx = idx;
      this.rowIdx = cnt.rowIdx;
      this.updateRoute();
    } else {
      console.error('Should not be able to click an item we cannot find.', cnt, content);
    }
  }
}

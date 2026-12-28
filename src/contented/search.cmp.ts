import { Subscription } from 'rxjs';
import { finalize, debounceTime } from 'rxjs/operators';

import {
  Input,
  OnInit,
  AfterViewInit,
  Component,
  ViewChild,
  Inject,
  ElementRef,
  OnDestroy,
  ChangeDetectionStrategy,
} from '@angular/core';
import { ContentedService, ContentSearchSchema } from './contented_service';
import { Content, Tag } from './content';
import { ActivatedRoute, Router, ParamMap } from '@angular/router';
import { FormControl } from '@angular/forms';

import { PageEvent } from '@angular/material/paginator';
import { MatDialog, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { MatMenuTrigger } from '@angular/material/menu';
import { GlobalNavEvents } from './nav_events';

const PAGE_SIZES = [24, 48, 96];
const DEFAULT_PAGE_SIZE = 48;

@Component({
  selector: 'search-cmp',
  templateUrl: './search.ng.html',
  styleUrl: './search.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SearchCmp implements OnInit, OnDestroy {
  @ViewChild(MatMenuTrigger) contextMenu: MatMenuTrigger | undefined;
  @Input() tags: Array<Tag> = [];
  @Input() showToggleDuplicate: boolean = false;

  content: Content[] = [];
  total = 0;
  page = 1;
  pageSize = DEFAULT_PAGE_SIZE;
  readonly pageSizes = PAGE_SIZES;
  loading = false;
  failed = false;
  contextMenuPosition = { x: '0px', y: '0px' };
  readonly query = new FormControl('', { nonNullable: true });
  readonly searchType = new FormControl<'text' | 'tags'>('text', { nonNullable: true });
  readonly duplicateFilterState = new FormControl(false, { nonNullable: true });
  readonly openFavorite = (item: Content) => this.fullView(item);
  private readonly subscriptions = new Subscription();
  private request?: Subscription;
  private tagsRequested = false;

  constructor(
    public _contentedService: ContentedService,
    public route: ActivatedRoute,
    public router: Router,
    public dialog: MatDialog
  ) {}

  ngOnInit() {
    this.subscriptions.add(this.route.queryParamMap.subscribe(params => this.load(params)));
    this.subscriptions.add(
      this.query.valueChanges.pipe(debounceTime(250)).subscribe(() => {
        if (this.query.value !== (this.route.snapshot.queryParamMap.get('searchText') || '')) {
          this.navigate(1, this.pageSize, true);
        }
      })
    );
    this.subscriptions.add(this.searchType.valueChanges.subscribe(() => this.navigate()));
    this.subscriptions.add(this.duplicateFilterState.valueChanges.subscribe(() => this.navigate()));
  }

  ngOnDestroy() {
    this.request?.unsubscribe();
    this.subscriptions.unsubscribe();
  }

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

  toggleDuplicate(content: Content) {
    if (this._contentedService.allowEditing) {
      GlobalNavEvents.toggleDuplicate(content);
    }
  }

  removeDuplicate(content: Content) {
    // only on admin
    console.log('Remove duplicate only works in admin', content);
  }

  pageEvt(evt: PageEvent) {
    const sameQuery = this.query.value === (this.route.snapshot.queryParamMap.get('searchText') || '');
    this.navigate(sameQuery && evt.pageSize === this.pageSize ? evt.pageIndex + 1 : 1, evt.pageSize);
  }

  navigate(page = 1, size = this.pageSize, replaceUrl = false) {
    return this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {
        searchText: this.query.value || null,
        mode: this.searchType.value === 'tags' ? 'tags' : null,
        duplicates: this.showToggleDuplicate && this.duplicateFilterState.value ? 'true' : null,
        page: page === 1 ? null : page,
        size: size === DEFAULT_PAGE_SIZE ? null : size,
      },
      replaceUrl,
    });
  }

  retry() {
    this.load(this.route.snapshot.queryParamMap);
  }

  addTag(tag: string) {
    if (tag) {
      this.query.setValue([...new Set([...this.parseTags(this.query.value), tag])].join(', '), { emitEvent: false });
      this.navigate();
    }
  }

  private parseTags(text: string) {
    return [
      ...new Set(
        text
          .split(',')
          .map(tag => tag.trim())
          .filter(Boolean)
      ),
    ];
  }

  private load(params: ParamMap) {
    const text = params.get('searchText') || '';
    const mode = params.get('mode') === 'tags' ? 'tags' : 'text';
    const duplicates = this.showToggleDuplicate && params.get('duplicates') === 'true';
    const page = Number(params.get('page') || 1);
    const size = Number(params.get('size'));
    if (this.query.value !== text) {
      this.query.setValue(text, { emitEvent: false });
    }
    this.searchType.setValue(mode, { emitEvent: false });
    this.duplicateFilterState.setValue(duplicates, { emitEvent: false });
    if (mode === 'tags' && !this.tagsRequested && !this.tags.length) {
      this.tagsRequested = true;
      this.subscriptions.add(
        this._contentedService.getTags().subscribe({
          next: ({ results }) => (this.tags = results),
          error: () => (this.tagsRequested = false),
        })
      );
    }
    this.request?.unsubscribe();
    this.loading = true;
    this.failed = false;
    this.page = Number.isSafeInteger(page) && page > 0 ? page : 1;
    this.pageSize = PAGE_SIZES.includes(size) ? size : DEFAULT_PAGE_SIZE;
    const cs = ContentSearchSchema.parse({
      search: mode === 'text' ? text.trim() : '',
      page: this.page,
      per_page: this.pageSize,
      tags: mode === 'tags' ? this.parseTags(text) : [],
      duplicate: duplicates || undefined,
    });

    this.request = this._contentedService
      .searchContent(cs)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: ({ results, total }) => {
          this.content = results;
          this.total = total || 0;
        },
        error: () => (this.failed = true),
      });
  }

  /**
   * Don't really love the dialog, might want to swap this or need to cleanup the dialog
   * @param mc
   */
  public fullView(mc: Content) {
    this.dialog.open(SearchDialog, {
      data: mc,
      width: 'min(94vw, 1100px)',
      height: 'min(94dvh, 850px)',
      maxWidth: '94vw',
    });
  }

  contentClicked(mc: Content) {
    this.fullView(mc);
  }
}

// This just doesn't seem like a great approach :(
@Component({
  selector: 'search-dialog',
  templateUrl: 'search_dialog.ng.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SearchDialog implements AfterViewInit {
  public contentContainer: Content;

  public forceHeight: number = 800;
  public forceWidth: number = 600;
  public sizeCalculated: boolean = false;

  @ViewChild('SearchContent', { static: true }) searchContent: ElementRef | undefined;

  constructor(
    @Inject(MAT_DIALOG_DATA) public mc: Content,
    public _service: ContentedService
  ) {
    // console.log("Mass taker opened with items:", items);
    this.contentContainer = mc;
  }

  ngAfterViewInit() {
    // TODO: Sizing content is a little off and the toolbars are visible based on dialog size
    setTimeout(() => {
      let el = this.searchContent?.nativeElement;
      if (el) {
        this.forceHeight = el.offsetHeight - 40;
        this.forceWidth = el.offsetWidth - 40;
      }
      this.sizeCalculated = true;
    }, 100);
  }
}

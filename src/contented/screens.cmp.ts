import { Subscription } from 'rxjs';
import {
  OnChanges,
  OnDestroy,
  OnInit,
  Component,
  EventEmitter,
  Input,
  Output,
  ChangeDetectionStrategy,
} from '@angular/core';
import { ContentedService } from './contented_service';
import { finalize } from 'rxjs/operators';

import { Screen, ScreenAction, ScreenClickEvent } from './screen';

@Component({
  selector: 'screens-cmp',
  templateUrl: 'screens.ng.html',
  styleUrl: 'screens.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ScreensCmp implements OnInit, OnChanges, OnDestroy {
  @Input() contentId: number = 0;
  @Input() screens: Array<Screen> = [];

  @Output() screensLoaded: EventEmitter<Array<Screen>> = new EventEmitter<Array<Screen>>();
  @Output() screenClick: EventEmitter<ScreenClickEvent> = new EventEmitter<ScreenClickEvent>();

  public loading: boolean = false;
  public loadError = false;
  public total = 0;
  private loadedPage = 0;
  private activeContentId?: number;
  private sub?: Subscription;

  constructor(public _contentedService: ContentedService) {}

  public ngOnInit() {
    this.loadContent();
  }

  public ngOnChanges() {
    this.loadContent();
  }

  public ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  private loadContent() {
    if (this.activeContentId === this.contentId) {
      return;
    }
    this.sub?.unsubscribe();
    this.activeContentId = this.contentId;
    this.loadedPage = 0;
    this.total = 0;
    this.loadError = false;
    if (this.contentId) {
      this.screens = this.screens.filter(screen => screen.content_id === this.contentId);
      this.loadNextPage();
    }
  }

  public loadNextPage() {
    if (this.loading || !this.contentId) {
      return;
    }
    const page = this.loadedPage + 1;
    this.loadError = false;
    this.loading = true;
    this.sub = this._contentedService
      .getScreens(this.contentId, page)
      .pipe(finalize(() => (this.loading = false)))
      .subscribe({
        next: ({ results, total }) => {
          const combined = page === 1 ? results : [...this.screens, ...results];
          this.screens = [...new Map(combined.map(screen => [screen.id, screen])).values()];
          this.total = results.length ? total : this.screens.length;
          this.loadedPage = page;
          this.screensLoaded.emit(this.screens);
        },
        error: () => (this.loadError = true),
      });
  }

  public clickContent(screen: Screen) {
    // Potentially this should just submit the global nav event
    this.screenClick.emit({
      screen: screen,
      screens: this.screens,
      action: ScreenAction.VIEW,
    });
  }

  public clickTime(screen: Screen, evt: Event) {
    evt.preventDefault();
    evt.stopPropagation();

    this.screenClick.emit({
      screen: screen,
      screens: this.screens,
      action: ScreenAction.PLAY_SCREEN,
    });
  }
}

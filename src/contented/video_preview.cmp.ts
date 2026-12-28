import {
  OnDestroy,
  AfterViewInit,
  ChangeDetectorRef,
  Component,
  ElementRef,
  Input,
  Inject,
  ChangeDetectionStrategy,
} from '@angular/core';
import { Content } from './content';
import { Screen, ScreenAction, ScreenClickEvent } from './screen';
import { GlobalNavEvents } from './nav_events';

import { MatDialog, MAT_DIALOG_DATA } from '@angular/material/dialog';

interface ScreenDialogData {
  screen: Screen;
  screens: Screen[];
}

@Component({
  selector: 'video-preview-cmp',
  templateUrl: './video_preview.ng.html',
  styleUrl: 'video_preview.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class VideoPreviewCmp implements AfterViewInit, OnDestroy {
  // Is this preview the selected one
  @Input() selected = false;
  @Input() content?: Content;
  @Input() lazyScreens = false;
  @Input() inlineView = false;

  screensInView = typeof IntersectionObserver === 'undefined';
  private observer?: IntersectionObserver;

  constructor(
    public dialog: MatDialog,
    private host: ElementRef<HTMLElement>,
    private changeDetector: ChangeDetectorRef
  ) {}

  ngAfterViewInit() {
    if (!this.lazyScreens || this.screensInView) {
      return;
    }
    this.observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        this.screensInView = true;
        this.changeDetector.markForCheck();
        this.observer?.disconnect();
      }
    });
    this.observer.observe(this.host.nativeElement);
  }

  ngOnDestroy() {
    this.observer?.disconnect();
  }

  public fullView(mc: Content, screen?: Screen): void {
    GlobalNavEvents.selectContent(mc, undefined);
    GlobalNavEvents.viewFullScreen(mc, screen);
  }

  public screenEvt(evt: ScreenClickEvent): void {
    if (evt.action === ScreenAction.PLAY_SCREEN && this.content) {
      return this.fullView(this.content, evt.screen);
    }

    if (evt.action === ScreenAction.VIEW) {
      this.dialog.open(ScreenDialog, {
        data: { screen: evt.screen, screens: evt.screens ?? [evt.screen] },
        width: 'min(90vw, 1100px)',
        maxWidth: '100vw',
        maxHeight: '90dvh',
      });
    }
  }

  imgClicked(mc: Content): void {
    this.fullView(mc);
  }
}

@Component({
  selector: 'screen-dialog',
  templateUrl: 'screen_dialog.ng.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ScreenDialog {
  public screen: Screen;
  public screens: Screen[];

  constructor(@Inject(MAT_DIALOG_DATA) public data: ScreenDialogData) {
    this.screen = data.screen;
    this.screens = data.screens;
  }

  idx(): number {
    return this.screens.findIndex(screen => screen.id === this.screen.id);
  }

  next(): void {
    let i = this.idx();
    if (i < this.screens.length - 1) {
      this.screen = this.screens[i + 1];
    }
  }

  prev(): void {
    let i = this.idx();
    if (i - 1 >= 0) {
      this.screen = this.screens[i - 1];
    }
  }
}

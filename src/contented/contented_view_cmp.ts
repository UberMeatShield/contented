import {
  OnInit,
  OnDestroy,
  Component,
  Input,
  HostListener,
  ViewChild,
  ElementRef,
  ChangeDetectionStrategy,
  Injector,
  afterNextRender,
  inject,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Content } from './content';
import { GlobalNavEvents, NavTypes, NavEventMessage } from './nav_events';
import { Subscription } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { ContentedService } from './contented_service';
import { GlobalBroadcast } from './global_message';
import { TaskRequest } from './task_request';
import { ScreenAction, ScreenClickEvent, Screen } from './screen';
import { getWindowSizes } from './common';
import { MatDialog, MatDialogRef, MatDialogState } from '@angular/material/dialog';
import { ScreenDialog } from './video_preview.cmp';

@Component({
  selector: 'contented-view',
  templateUrl: './contented_view.ng.html',
  styleUrl: './contented_view.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContentedViewCmp implements OnInit, OnDestroy {
  @Input() content?: Content;
  @Input() forceWidth: number = 0;
  @Input() forceHeight: number = 0;
  @Input() visible: boolean = false;
  @Input() showScreens = true;
  @Input() compactVideo = false;
  @Input() inDialog = false;
  @Input() restrictContentId: number = -1;
  @ViewChild('VIDEOELEMENT') video: ElementRef<HTMLVideoElement> | undefined;
  @ViewChild('viewer') private viewer?: ElementRef<HTMLElement>;

  public maxWidth: number = 800;
  public maxHeight: number = 600;
  public sub: Subscription | undefined;
  public taskLoading = false;
  private pendingSeek?: { url: string; seconds: number };
  private readonly injector = inject(Injector);
  private readonly document = inject(DOCUMENT);
  private opener?: HTMLElement;
  private stillDialog?: MatDialogRef<ScreenDialog>;

  get isCompactVideo(): boolean {
    return this.compactVideo && this.showScreens && !!this.content?.isVideo();
  }

  // This calculation does _not_ work when using a dialog.  Fix?
  // Provide a custom width and height calculation option
  constructor(
    public _service: ContentedService,
    private dialog: MatDialog
  ) {}

  public shouldIgnoreEvt(content: Content | undefined): boolean {
    if (this.restrictContentId > 0) {
      if (!content || content.id !== this.restrictContentId) {
        return true;
      }
    }
    return false;
  }

  public ngOnInit() {
    this.sub = GlobalNavEvents.navEvts.subscribe({
      next: (evt: NavEventMessage) => {
        // Restrict content ID might need to be a bit smarter
        if (this.inDialog || this.shouldIgnoreEvt(evt.content)) {
          return;
        }

        const content = evt.content;
        switch (evt.action) {
          case NavTypes.VIEW_FULLSCREEN:
            if (content) {
              this.selectFullScreenContent(content, evt.screen);
            }
            break;

          case NavTypes.HIDE_FULLSCREEN:
            if (this.stillDialog && this.stillDialog.getState() !== MatDialogState.CLOSED) {
              break;
            }
            if (this.visible && content) {
              GlobalNavEvents.scrollContentView(evt.content);
            }
            this.closeViewer();
            break;
          case NavTypes.SELECT_MEDIA:
            this.content = content;
            break;
        }
      },
      // console.log("Listen for the fullscreen");
    });
    this.calculateDimensions();

    // I don't like this hack but from a visibility standpoint it kinda works.
    if (this.content && this.content.isText() && this.visible) {
      this._service.getTextContent(this.content).subscribe({
        next: (text: string) => {
          if (this.content) {
            this.content.fullText = text;
          }
        },
        error: err => {
          GlobalBroadcast.error('Failed to get description', err);
        },
      });
    }
  }

  public selectFullScreenContent(content: Content, screen?: Screen) {
    if (!content) return;

    this.content = content;
    this.visible = true;
    this.pendingSeek = undefined;

    if (this.isCompactVideo) {
      const active = this.document.activeElement;
      if (active instanceof HTMLElement && !this.viewer?.nativeElement.contains(active)) {
        this.opener = active;
      }
    } else {
      this.opener = undefined;
    }

    afterNextRender(
      {
        write: () => {
          const viewer = this.viewer?.nativeElement;
          if (viewer && this.visible && this.content?.id === content.id) {
            if (this.isCompactVideo) {
              viewer.focus({ preventScroll: true });
            }
            viewer.scrollIntoView?.({ block: 'start' });
          }
        },
      },
      { injector: this.injector }
    );
    this.handleTextContent(content);

    if (screen) {
      this.clickedScreen({ screen, action: ScreenAction.PLAY_SCREEN });
    }
  }

  openWindow(content: Content) {
    if (!content) return;
    window.open(content.fullUrl);
  }

  public ngOnDestroy() {
    this.sub && this.sub.unsubscribe();
  }

  public handleTextContent(content: Content) {
    if (!content) return;

    // This would be better in a method but I would like another example type.
    if (content.isText() && !content.fullText) {
      this._service.getTextContent(content).subscribe({
        next: (text: string) => {
          content.fullText = text;
        },
        error: err => {
          GlobalBroadcast.error('Failed to handle text updates', err);
        },
      });
    }
  }

  @HostListener('window:resize')
  public calculateDimensions() {
    if (this.inDialog) return;

    // Probably should just set it via dom calculation of the actual parent
    // container?  Maybe?  but then I actually DO want scroll in some cases.
    const { width, height } = getWindowSizes();
    if (this.forceWidth > 0) {
      this.maxWidth = this.forceWidth;
    } else {
      this.maxWidth = width - 20 > 0 ? width - 20 : 640;
    }

    if (this.forceHeight > 0) {
      // Probably need to do this off the current overall container
      this.maxHeight = this.forceHeight;
    } else {
      this.maxHeight = height - 20 > 0 ? height - 64 : 480;
    }
  }

  public closeViewer() {
    const opener = this.opener;
    this.opener = undefined;
    this.visible = false;
    this.pendingSeek = undefined;
    if (opener?.isConnected) {
      afterNextRender(
        () => {
          if (!this.visible && opener.isConnected) {
            opener.focus();
          }
        },
        { injector: this.injector }
      );
    }
  }

  public clickedScreen(evt: ScreenClickEvent) {
    if (!this.content) return;

    if (evt.action === ScreenAction.VIEW) {
      this.stillDialog = this.dialog.open(ScreenDialog, {
        data: { screen: evt.screen, screens: evt.screens ?? [evt.screen] },
        width: 'min(90vw, 1100px)',
        maxWidth: '100vw',
        maxHeight: '90dvh',
      });
      return;
    }

    this.pendingSeek = { url: this.content.fullUrl, seconds: evt.screen.timeSeconds };
    if (this.video) {
      this.playPendingScreen(this.video.nativeElement);
    }
  }

  public playPendingScreen(video: HTMLVideoElement) {
    const seek = this.pendingSeek;
    if (!seek || video.getAttribute('src') !== seek.url || video.readyState < 1) {
      return;
    }
    this.pendingSeek = undefined;
    video.currentTime = Number.isFinite(video.duration) ? Math.min(seek.seconds, video.duration) : seek.seconds;
    // Autoplay policy may reject the play once metadata finishes asynchronously.
    // The seek is still applied and the native controls remain available.
    void video.play()?.catch(() => undefined);
  }

  // Kinda just need the ability to get the task info from the server
  screenshot(content: Content) {
    // Determine how to get the current video index, if not defined then just use the default
    console.log(this.video?.nativeElement?.currentTime);

    let ss = this.video?.nativeElement?.currentTime || 0;
    this.taskLoading = true;
    this._service
      .requestScreens(content, 1, ss)
      .pipe(finalize(() => (this.taskLoading = false)))
      .subscribe({
        next: (task: TaskRequest) => {
          console.log('Queued a new task for getting a screen', task);
        },
        error: err => {
          GlobalBroadcast.error(`Could not get a screen at this time ${ss} and ${content.id}`, err);
        },
      });
  }
}

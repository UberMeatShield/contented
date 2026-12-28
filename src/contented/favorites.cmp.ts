import { OnInit, Component, Input, OnDestroy, ViewChild, ChangeDetectionStrategy } from '@angular/core';
import { Content } from './content';
import { ContentedService } from './contented_service';

import { MatMenuTrigger } from '@angular/material/menu';
import { GlobalBroadcast } from './global_message';
import { GlobalNavEvents, NavEventMessage, NavTypes } from './nav_events';
import { Subscription } from 'rxjs';
import { Container, getFavorites } from './container';

import _ from 'lodash';

@Component({
  selector: 'favorites-cmp',
  templateUrl: './favorites.ng.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class FavoritesCmp implements OnInit, OnDestroy {
  @Input() container: Container | undefined;
  @Input() visible: boolean = false;
  @Input() monitorFavorites: boolean = true;
  @Input() openItem?: (content: Content) => void;

  @ViewChild(MatMenuTrigger) contextMenu!: MatMenuTrigger;

  public contextMenuPosition = { x: '0px', y: '0px' };
  public sub: Subscription | undefined;
  public maxWidth: number | undefined;
  public maxHeight: number | undefined;
  public loading: boolean = false;
  public error: string | undefined;
  public active: boolean = false;

  constructor(public _service: ContentedService) {
    this.container = this.container || getFavorites();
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

  public ngOnInit() {
    this.sub = GlobalNavEvents.navEvts.subscribe({
      next: (evt: NavEventMessage) => {
        // This container is not active but it should be monitoring favorites

        switch (evt.action) {
          case NavTypes.FAVORITE_MEDIA:
            evt.content && this.handleFavorite(evt.content);
            break;
          case NavTypes.REMOVE_FAVORITE:
            evt.content && this.removeFavorite(evt.content);
            break;
          case NavTypes.TOGGLE_DUPLICATE:
            evt.content && this.handleToggleDuplicate(evt.content);
            break;
          case NavTypes.TOGGLE_FAVORITE_VISIBILITY:
            this.visible = !this.visible;
            if (this.container) {
              this.container.visible = this.visible;
            }
            break;
        }
      },
    });
  }

  public ngOnDestroy() {
    this.sub?.unsubscribe();
  }

  /**
   * This might be worth a full component with different behaviors (needs a user model to properly handle favorites)
   * @param content
   */
  public handleFavorite(content: Content) {
    if (!this.container) {
      return;
    }
    let idx = _.findIndex(this.container.contents, { id: content.id });
    if (idx >= 0) {
      _.remove(this.container.contents, { id: content.id });
    } else {
      this.container.addContents([content]);
      this.container.total = this.container.contents.length;
    }
  }

  public removeFavorite(content: Content) {
    if (!this.container) {
      return;
    }
    let idx = _.findIndex(this.container.contents, { id: content.id });
    if (idx >= 0) {
      _.remove(this.container.contents, { id: content.id });
    }
  }

  /**
   *
   * @param content
   */
  public toggleDuplicate(content: Content) {
    GlobalNavEvents.toggleDuplicate(content);
  }

  public handleToggleDuplicate(content: Content) {
    if (!this._service.allowEditing) {
      return;
    }
    content.duplicate = !content.duplicate;
    this._service.saveContent(content).subscribe({
      next: (updated: Content) => {
        content.duplicate = updated.duplicate;
      },
      error: err => {
        GlobalBroadcast.error(err);
      },
    });
  }

  public clickContent(content: Content) {
    if (this.openItem) {
      this.openItem(content);
    } else {
      GlobalNavEvents.viewFullScreen(content);
    }
  }
}

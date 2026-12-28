import {
  OnInit,
  Component,
  Input,
  HostListener,
  ViewChild,
  EventEmitter,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { canEdit } from '../app/edit_access';
import { Container, getFavorites } from './container';
import { GlobalNavEvents, NavEventMessage } from './nav_events';
import { MatAutocomplete } from '@angular/material/autocomplete';
import { FormControl } from '@angular/forms';
import type { Observable } from 'rxjs';
import { map, startWith } from 'rxjs/operators';

import _ from 'lodash';

@Component({
  selector: 'contented-nav',
  templateUrl: 'contented_nav.ng.html',
  styleUrl: 'contented_nav.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContentedNavCmp implements OnInit {
  @ViewChild(MatAutocomplete) matAutocomplete: MatAutocomplete | undefined;
  @Input() navEvts: EventEmitter<NavEventMessage> | undefined;
  @Input() loading: boolean = false;
  @Input() containers: Array<Container> = [];
  @Input() noKeyPress = false;
  @Input() title = '';
  @Input() showFavorites = true;

  public containerFilter = new FormControl<string | null>('');
  public filteredContainers: Observable<Container[]>;
  public favoriteContainer: Container | undefined;
  readonly allowEditing = canEdit(inject(DOCUMENT));
  readonly shortcuts = [
    { key: 'w', label: 'Previous collection' },
    { key: 's', label: 'Next collection' },
    { key: 'a', label: 'Previous item' },
    { key: 'd', label: 'Next item' },
    { key: 'e', label: 'Open viewer' },
    { key: 'q', label: 'Close viewer' },
    { key: 'f', label: 'Load more' },
    { key: 'x', label: 'Download selected item' },
  ];

  constructor() {
    this.favoriteContainer = getFavorites();
    this.filteredContainers = this.containerFilter.valueChanges.pipe(
      startWith(''),
      map(value => (value ? this.filter(value) : this.containers))
    );
  }

  ngOnInit() {
    this.navEvts = this.navEvts || GlobalNavEvents.navEvts;
  }

  public toggleFavorites() {
    console.log('Toggle favorites');
    GlobalNavEvents.toggleFavoriteVisibility();
  }

  public filter(value: string) {
    const lcVal = value.toLowerCase();
    return _.filter(this.containers, c => {
      return c.name.toLowerCase().includes(lcVal);
    });
  }

  public displaySelection(id: number) {
    const cnt = _.find(this.containers, { id: id });
    return cnt ? cnt.name : '';
  }

  public selectedContainer(cnt: Container) {
    GlobalNavEvents.selectContainer(cnt);

    // If this is not in a delay it will race condition with the selection opening / closing.
    _.delay(() => {
      const filterEl = document.getElementById('CONTENT_FILTER');
      filterEl?.blur();

      // We want to use the container value setValue to ensure the autocomplete doesn't
      // explode.  Using the dom element itself breaks the dropdown a little bit.
      this.containerFilter.setValue('');
    }, 10);
  }

  // A lot of this stuff is just black magic off stack overflow...
  // it is not obvious it works from the documentation
  public chooseFirstOption() {
    // On enter should turn off focus
    if (this.matAutocomplete?.options.first) {
      this.matAutocomplete.options.first.select();
    }
  }

  // On the document keypress events, listen for them (probably need to set them only to component somehow)
  @HostListener('document:keyup', ['$event'])
  public keyPress(evt: KeyboardEvent) {
    if (evt.defaultPrevented || evt.ctrlKey || evt.metaKey || evt.altKey || evt.isComposing) {
      return;
    }

    if (
      evt.target instanceof HTMLElement &&
      (evt.target.isContentEditable || evt.target.matches('input, textarea, select, video, audio'))
    ) {
      return;
    }
    this.handleKey(evt.key);
  }

  public handleKey(key: string) {
    // console.log("Handle keypress", key);
    switch (key) {
      case 'w':
        GlobalNavEvents.prevContainer();
        break;
      case 's':
        GlobalNavEvents.nextContainer();
        break;
      case 'a':
        GlobalNavEvents.prevContent();
        break;
      case 'd':
        GlobalNavEvents.nextContent();
        break;
      case 'e':
        GlobalNavEvents.viewFullScreen();
        break;
      case 't':
        GlobalNavEvents.toggleFavorite();
        break;
      case 'q':
        GlobalNavEvents.hideFullScreen();
        break;
      case 'Escape':
        // I think it should potentially have a different action for escape vs q
        GlobalNavEvents.hideFullScreen();
        break;
      case 'f':
        GlobalNavEvents.loadMoreContent();
        break;
      case 'x':
        GlobalNavEvents.saveContent();
        break;
      default:
        break;
    }
  }
}

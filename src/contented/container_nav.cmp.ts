import { Subscription } from 'rxjs';
import { OnInit, OnDestroy, OnChanges, Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { ContentedService } from './contented_service';
import { Container, LoadStates } from './container';
import { Content } from './content';

import { GlobalNavEvents } from './nav_events';
import { FormControl } from '@angular/forms';
import { GlobalBroadcast } from './global_message';

@Component({
  selector: 'container-nav',
  templateUrl: 'container_nav.ng.html',
  styleUrl: './container_nav.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class ContainerNavCmp implements OnInit, OnChanges, OnDestroy {
  @Input() cnt!: Container;
  @Input() active = false;
  @Input() rowIdx = 0;
  @Input() idx = 0;
  readonly ContainerLoadStates = LoadStates;
  readonly Math = Math;
  readonly idxControl = new FormControl<number | null>(0);

  private readonly subscriptions = new Subscription();

  constructor(public _contentedService: ContentedService) {}

  get currentContent(): Content | undefined {
    return this.cnt?.getContent();
  }

  ngOnInit() {
    this.ngOnChanges();
    this.subscriptions.add(
      this.idxControl.valueChanges.subscribe(idx => {
        if (idx !== null) this.selectItem(idx);
      })
    );
  }

  ngOnChanges() {
    this.idxControl.setValue(this.cnt?.rowIdx ?? 0, { emitEvent: false });
  }

  ngOnDestroy() {
    this.subscriptions.unsubscribe();
  }

  fullLoadContainer(cnt: Container) {
    this.subscriptions.add(
      this._contentedService.fullLoadDir(cnt).subscribe({
        error: err => {
          GlobalBroadcast.error('Failed to load container', err);
        },
      })
    );
  }

  next() {
    this.selectItem(this.cnt.rowIdx + 1);
  }

  prev() {
    this.selectItem(this.cnt.rowIdx - 1);
  }

  private selectItem(index: number) {
    if (!Number.isInteger(index) || index === this.cnt.rowIdx) return;
    const item = this.cnt.getContent(index);
    if (item) {
      this.cnt.rowIdx = index;
      this.idxControl.setValue(index, { emitEvent: false });
      GlobalNavEvents.selectContent(item, this.cnt);
    }
  }
}

import { SearchCmp } from './search.cmp';
import { Component, Input, ChangeDetectionStrategy } from '@angular/core';
import { Content } from './content';
import { GlobalNavEvents } from './nav_events';
import { GlobalBroadcast } from './global_message';
@Component({
  selector: 'admin-search-cmp',
  templateUrl: './search.ng.html',
  styleUrl: './search.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AdminSearchCmp extends SearchCmp {
  @Input() showToggleDuplicate: boolean = true;

  contentClicked(mc: Content) {
    window.open(`/admin_ui/editor_content/${mc.id}`, '_blank', 'noopener');
  }

  removeDuplicate(mc: Content) {
    if (mc.duplicate && this._contentedService.allowEditing) {
      this._contentedService.removeContent(mc.id).subscribe({
        next: () => {
          GlobalNavEvents.removeDuplicate(mc);
          this.retry();
        },
        error: err => {
          GlobalBroadcast.error('Error removing duplicate', err);
        },
      });
    }
  }
}

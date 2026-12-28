import { Component, Input, Output, EventEmitter, ChangeDetectionStrategy } from '@angular/core';
import { Content } from './content';

@Component({
  selector: 'preview-content-cmp',
  templateUrl: './preview_content.ng.html',
  styleUrl: './preview_content.css',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class PreviewContentCmp {
  @Input() content!: Content;
  @Input() active: boolean = false;

  @Output() clickEvt: EventEmitter<Content> = new EventEmitter<Content>();

  public clickContent(content: Content) {
    this.clickEvt.emit(content);
  }
}

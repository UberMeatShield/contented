import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
  ViewChild,
} from '@angular/core';
import type { editor as MonacoEditor } from 'monaco-editor/esm/vs/editor/editor.api';
import { GlobalBroadcast } from './global_message';
import { loadMonaco } from './monaco_loader';

const DEFAULT_OPTIONS: MonacoEditor.IStandaloneEditorConstructionOptions = {
  wordWrap: 'on',
  minimap: { enabled: false },
  scrollbar: {
    alwaysConsumeMouseWheel: false, // This prevents from intercepting the page scroll
    handleMouseWheel: false, // This prevents it from scrolling and hiding editing
  },
};

/**
 * Creates a Monaco editor. Monaco runs outside the Angular zone, both outputs emit inside it.
 */
@Component({
  selector: 'monaco-editor-cmp',
  template: '<div class="editor-container" #container></div>',
  styles: [':host { display: block; height: 200px; } .editor-container { width: 100%; height: 98%; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: false,
})
export class MonacoEditorCmp implements AfterViewInit, OnChanges, OnDestroy {
  @ViewChild('container', { static: true }) container!: ElementRef<HTMLDivElement>;

  // Read once, when the editor is created.
  @Input() options: object = {};
  @Input() value: string = '';

  @Output() valueChange = new EventEmitter<string>();
  @Output() ready = new EventEmitter<MonacoEditor.IStandaloneCodeEditor>();

  private editor?: MonacoEditor.IStandaloneCodeEditor;
  private destroyed = false;

  constructor(private zone: NgZone) {}

  ngAfterViewInit() {
    this.zone.runOutsideAngular(() => this.createEditor());
  }

  ngOnChanges(changes: SimpleChanges) {
    if (changes['value'] && this.editor && this.editor.getValue() !== (this.value || '')) {
      this.editor.setValue(this.value || '');
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.editor?.dispose();
  }

  @HostListener('window:resize')
  layout() {
    this.editor?.layout();
  }

  private async createEditor() {
    try {
      const monaco = await loadMonaco();
      if (this.destroyed) return;

      const editor = monaco.editor.create(this.container.nativeElement, {
        ...DEFAULT_OPTIONS,
        ...this.options,
        value: this.value || '',
      });
      this.editor = editor;
      editor.onDidChangeModelContent(() => {
        this.zone.run(() => this.valueChange.emit(editor.getValue()));
      });
      this.zone.run(() => this.ready.emit(editor));
    } catch (err) {
      this.zone.run(() => GlobalBroadcast.error('Could not load the editor', err));
    }
  }
}

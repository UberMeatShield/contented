import { FormBuilder, FormControl } from '@angular/forms';
import { Tag } from './content';
import { TagLang } from './tagging_syntax';
import { VSCodeEditorCmp } from './vscode_editor.cmp';

const LANGUAGE = 'tagging';
const KEYWORDS = ['EC2', 'GitLab', 'python', 'aws', 'ruby'];
const TYPE_KEYWORDS = ['Angular'];

// Runs the real Monaco tokenizer (no rendered editor) against the tagging language.
describe('Tagging syntax', () => {
  let monaco: any;
  let originalMonaco: any;
  let originalMatchMedia: any;

  beforeAll(async () => {
    originalMonaco = (window as any).monaco;
    originalMatchMedia = window.matchMedia;

    // Monaco's theme service needs matchMedia, which jsdom does not have.
    (window as any).matchMedia = () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} });

    // It also needs the CSS object, which jsdom does not have either.
    (globalThis as any).CSS ??= { escape: (text: string) => text, supports: () => false };

    monaco = await import('monaco-editor/editor/editor.api');
    (window as any).monaco = monaco;
    new TagLang().setMonacoLanguage(LANGUAGE, KEYWORDS, TYPE_KEYWORDS);
  });

  afterAll(() => {
    (window as any).monaco = originalMonaco;
    (window as any).matchMedia = originalMatchMedia;
  });

  function tagsIn(text: string): Array<string> {
    const cmp = new VSCodeEditorCmp(new FormBuilder(), {} as any);
    const lines = text.split('\n');
    cmp.descriptionControl = new FormControl(text) as FormControl<string>;
    cmp.monacoEditor = { getModel: () => ({ getLineContent: (line: number) => lines[line - 1] }) } as any;
    cmp.assignTagLookup(KEYWORDS.map(id => new Tag({ id, tag_type: 'keywords' })));
    return cmp.getTokens();
  }

  function firstToken(text: string): string {
    return monaco.editor.tokenize(text, LANGUAGE)[0][0].type;
  }

  it('Finds tags in plain text', () => {
    expect(tagsIn('notes on EC2 with GitLab and python')).toEqual(['EC2', 'GitLab', 'python']);
    expect(tagsIn('nothing to see here')).toEqual([]);
  });

  it('Finds tags in sentences that start with a capital letter', () => {
    expect(tagsIn('Uses python and aws. Then ruby')).toEqual(['python', 'aws', 'ruby']);
    expect(tagsIn('Uses python and aws.')).toEqual(['python', 'aws']);
    expect(tagsIn('First line.\nThen python. And ruby.')).toEqual(['python', 'ruby']);
  });

  it('Still highlights a one word section name', () => {
    expect(firstToken('Experience.')).toBe('type.identifier.tagging');
    expect(tagsIn('Experience.\nUsed aws.')).toEqual(['aws']);
  });

  it('Prefers a tag over a section name', () => {
    expect(tagsIn('GitLab.')).toEqual(['GitLab']);
    expect(firstToken('Angular.')).toBe('type.tagging');
  });
});

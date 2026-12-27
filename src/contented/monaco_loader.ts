// Loads Monaco the first time an editor is shown, so it stays out of main.js.
import type * as Monaco from 'monaco-editor/esm/vs/editor/editor.api';
import { TagLang } from './tagging_syntax';

let loading: Promise<typeof Monaco> | undefined;

export function loadMonaco(): Promise<typeof Monaco> {
  loading ??= load().catch(err => {
    loading = undefined; // The next editor can try again
    throw err;
  });
  return loading;
}

async function load(): Promise<typeof Monaco> {
  (window as any).MonacoEnvironment = {
    getWorker: () => new Worker(new URL('./monaco.worker', import.meta.url), { type: 'module' }),
  };

  // All of the editor features without the bundled languages.
  // @ts-expect-error There are no types for this entry point, they are the same as editor.api.
  const [monaco] = await Promise.all([import('monaco-editor/esm/vs/editor/edcore.main'), loadStyles()]);

  // TagLang and VSCodeEditorCmp.getTokens read it from here.
  (window as any).monaco = monaco;
  new TagLang().loadLanguage(monaco, 'tagging');
  return monaco;
}

// The CLI does not link CSS that comes from a dynamic import, so angular.json builds it as monaco.css.
function loadStyles(): Promise<void> {
  return new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'monaco.css';
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error('Could not load monaco.css'));
    };
    document.head.appendChild(link);
  });
}

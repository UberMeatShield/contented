import '@analogjs/vitest-angular/setup-zone';

import { BrowserDynamicTestingModule, platformBrowserDynamicTesting } from '@angular/platform-browser-dynamic/testing';
import { getTestBed } from '@angular/core/testing';
import { vi } from 'vitest';

// analogjs stops an annoying warning about angular material styles in tests
// https://github.com/analogjs/analog/issues/1673
Object.defineProperty(window, 'getComputedStyle', {
  value: () => {
    return {
      display: 'none',
    };
  },
});

(window as any).VITEST = true;

// Rendering Monaco needs a real browser, make ui-check covers that. In tests the editor never finishes loading.
vi.mock('./contented/monaco_loader', () => ({ loadMonaco: () => new Promise(() => {}) }));

getTestBed().initTestEnvironment(BrowserDynamicTestingModule, platformBrowserDynamicTesting());

import '@analogjs/vitest-angular/setup-zone';

import { setupTestBed } from '@analogjs/vitest-angular/setup-testbed';
import { provideZoneChangeDetection } from '@angular/core';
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

// Angular is zoneless by default since version 21, the app and its tests still use zone.js.
setupTestBed({ zoneless: false, providers: [provideZoneChangeDetection()] });

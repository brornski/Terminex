import { expect, it } from 'vitest';

import { withAppName } from './app-name';

it('names this app, and the original only where that is meant', () => {
  expect(withAppName('window.closeHint', 'Termexo keeps running. Open Termexo again.'))
    .toBe('Terminex keeps running. Open Terminex again.');
  expect(withAppName('remote.hint', 'Connect to a Termexo Server')).toBe('Connect to a Termexo Server');
  expect(withAppName('update.available', 'Termexo 0.32.0 is available')).toBe('Termexo 0.32.0 is available');
});

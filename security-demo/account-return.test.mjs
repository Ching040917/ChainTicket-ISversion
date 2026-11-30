import assert from 'node:assert/strict';
import test from 'node:test';
import { safeAccountReturn } from '../src/lib/account-return.ts';

test('sign-in preserves an internal destination including its filter and fragment', () => {
  assert.equal(safeAccountReturn('/events/12?tier=general#tickets'), '/events/12?tier=general#tickets');
});

test('external, malformed and looping sign-in destinations return to the marketplace', () => {
  for (const value of [undefined, 'https://example.org', '//example.org', '/\\example.org', '/x/..//example.org', '/login?returnTo=/login']) {
    assert.equal(safeAccountReturn(value), '/marketplace');
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMapAge } from '../../js/calc.js';

test('old map data is said to be old, and what that means', () => {
  const notes = [];
  globalThis.document = { createElement: () => ({}) };
  const el = { appendChild: n => notes.push(n) }, day = 86400e3;
  renderMapAge(el, null, 'buildings');
  renderMapAge(el, { at: Date.now() - day, stale: false }, 'buildings');
  assert.equal(notes.length, 0);
  renderMapAge(el, { at: Date.now() - 10 * day, stale: false }, 'buildings');
  assert.match(notes[0].textContent, /^ Map data from \d+ \w+ \d{4}\.$/);
  renderMapAge(el, { at: Date.parse('2026-07-24'), stale: true }, 'buildings');
  assert.match(notes[1].textContent, /map data from 24 Jul 2026: buildings added since then aren’t being checked/);
  assert.equal(notes[1].className, 'warning-hint');
});

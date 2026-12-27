// The turn-back table (js/return-table.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.js';
const { levelAt, levelFor, returnTableHtml } = await import('../../js/return-table.js');

const row = (heightM, pct, sport) => ({ heightM, speedMs: sport ? 12 : 8, sport: !!sport, bearing: 90, pct });
const r = { reservePct: 20, distances: [100, 200, 500, 1000], rows: [row(20, [25, 30, 45, 70]), row(30, [26, 32, 50, 80]), row(40, [27, 35, 60, null]), row(50, [28, 38, 70, null])] };

test('levels between the distances and heights are on the safe side', () => {
  assert.equal(levelAt(r, r.rows[0], 40), 25);
  assert.equal(levelAt(r, r.rows[0], 200), 30);
  assert.equal(levelAt(r, r.rows[0], 201), 31);
  assert.equal(levelAt(r, r.rows[3], 500), 70);
  assert.equal(levelAt(r, r.rows[3], 501), null);
  assert.equal(levelAt(r, r.rows[0], 1001), null);
  assert.equal(levelFor(r, -0.4, 78), 25);
  assert.equal(levelFor(r, 35, 500), 60);
  assert.equal(levelFor(r, 90, 500), 70);
});

test('the table: the heights, what is too far, Sport, and the direction', () => {
  const html = returnTableHtml(r).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.match(html, /at 30 m at 50 m/);
  assert.match(html, /500 m 50% 70%/);
  assert.match(html, /1\.00 km 80% too far/);
  assert.match(html, /drone to the east of you/);
  assert.doesNotMatch(html, /Sport/);
  assert.match(returnTableHtml(Object.assign({}, r, { rows: [row(50, [28, 38, 70, null], true)] })), /at 50 m \(Sport\)/);
  assert.equal(returnTableHtml(null), '');
  assert.equal(returnTableHtml(Object.assign({}, r, { rows: [row(50, [null, null, null, null])] })), '');
});

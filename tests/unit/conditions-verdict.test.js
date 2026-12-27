// The color and first line of the "Conditions here" card
// (js/conditions-verdict.js): red for any problem, not only the wind or GPS.
import test from 'node:test';
import assert from 'node:assert/strict';
import { conditionsVerdict } from '../../js/conditions-verdict.js';

const fine = { heights: [20, 21, 120], legalCapM: 50, ceiling: { ceilingM: 50, limit: 'legal' }, sats: { total: 17, missing: 0 }, kp: 2,
  battery: true, rangeExt: {}, gps: { status: 'ok' } };
const v = change => conditionsVerdict(Object.assign({}, fine, change));

test('green only when nothing is wrong', () => {
  assert.equal(v({}).cls, 'cond-go');
  assert.deepEqual(v({}).alerts, []);
  assert.match(v({}).text, /20 m to 50 m$/);
  assert.match(v({ gps: null }).text, /isn’t checked yet/);
});

test('each problem alone makes the card red and marks its row', () => {
  const problems = {
    wind: { ceiling: { ceilingM: null, limit: 'gust' } },
    gps: { gps: { status: 'possible' } },
    sats: { sats: { total: 5, missing: 0 } },
    kp: { kp: 5 },
    range: { rangeExt: null }
  };
  for (const [where, change] of Object.entries(problems)){
    assert.equal(v(change).cls, 'cond-no', where);
    assert.ok(v(change).alerts.includes(where), where);
    assert.match(v(change).text, /^Problem: /);
  }
  assert.match(v({ kp: 6, gps: { status: 'likely' } }).text, /spoofing likely; geomagnetic storm/);
});

test('yellow for a limit, or something that could not be checked', () => {
  [{ ceiling: { ceilingM: 39, limit: 'gust' } }, { kp: 4 }, { ceiling: null, rangeExt: null }, { sats: null }, { kp: null }, { sats: { total: 4, missing: 1 } }]
    .forEach(change => assert.equal(v(change).cls, 'cond-part', JSON.stringify(change)));
});

test('the sites nearby: red inside a keep-out distance or right by a school, yellow when close or not checked', () => {
  const none = { checked: true, inside: [], near: [], on: [] }, s = change => v({ sites: Object.assign({}, none, change) });
  assert.equal(s({}).cls, 'cond-go');
  assert.equal(s({ inside: ['airport/airfield'] }).cls, 'cond-no');
  assert.deepEqual(s({ inside: ['prison'] }).alerts, ['sites']);
  assert.match(s({ inside: ['prison'] }).text, /^Problem: inside the keep-out distance of a no-fly site \(prison\)/);
  assert.equal(s({ on: ['school'] }).cls, 'cond-no');
  assert.equal(s({ near: ['airport/airfield'] }).cls, 'cond-part');
  assert.equal(s({ checked: false }).cls, 'cond-part');
});

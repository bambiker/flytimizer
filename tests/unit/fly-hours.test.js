// "When to fly" and "Sites nearby" in the "Conditions here" card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hourStatus, nextWindow } from '../../js/fly-hours.js';
import { nearbyFacts, nearbyHtml } from '../../js/nearby-sites.js';
import { nextSunChange } from '../../js/sun.js';

const HAIFA = [32.8, 35], near = (ms, iso, minutes) => assert.ok(Math.abs(ms - Date.parse(iso)) < minutes * 60e3, new Date(ms).toISOString() + ' vs ' + iso);

test('sunrise and sunset, against the almanac', () => {
  const set = nextSunChange(Date.parse('2026-06-21T10:00Z'), 51.4779, 0);      // Greenwich, midsummer: 21:21 BST
  assert.equal(set.rises, false);
  near(set.at, '2026-06-21T20:21Z', 4);
  const rise = nextSunChange(Date.parse('2026-03-20T02:00Z'), 0, 0);           // the equator at the equinox: ~06:04
  assert.equal(rise.rises, true);
  near(rise.at, '2026-03-20T06:04Z', 4);
  assert.equal(nextSunChange(Date.parse('2026-06-21T10:00Z'), 80, 0), null);   // midnight sun
});

const START = Date.parse('2026-12-27T08:00Z');   // 10:00 in Haifa; sunset ~14:42 UTC
const hours = change => Array.from({ length: 48 }, (_, i) => Object.assign({ time: new Date(START + i * 3600e3).toISOString().slice(0, 16),
  ceilingM: 50, limit: 'legal', ws80: 5, gust: 6, rainPct: 0, rainMm: 0 }, change && change(i)));

test('an hour is good, limited, bad or without a forecast', () => {
  const s = c => hourStatus(Object.assign(hours()[0], c));
  assert.equal(s({}), 'good');
  assert.equal(s({ limit: 'gust', ceilingM: 35 }), 'fair');
  assert.equal(s({ rainPct: 25 }), 'fair');
  assert.equal(s({ ceilingM: null, limit: 'wind' }), 'bad');
  assert.equal(s({ rainPct: 60 }), 'bad');
  assert.equal(s({ ceilingM: null, limit: 'unknown' }), 'none');
});

test('good now lasts until the sunset, or the wind', () => {
  const now = START + 10 * 60e3, w = nextWindow(hours(), ...HAIFA, now);
  assert.equal(w.now, true);
  near(w.to, '2026-12-27T14:42Z', 6);
  near(nextWindow(hours(i => i >= 3 && { ceilingM: null, limit: 'wind' }), ...HAIFA, now).to, '2026-12-27T11:00Z', 1);
});

test('the next good hours skip the night, and marginal ones are only a fallback', () => {
  const windyToday = i => i < 10 && { ceilingM: null, limit: 'gust' };
  const w = nextWindow(hours(windyToday), ...HAIFA, START);
  assert.equal(w.now, false);
  near(w.from, '2026-12-28T04:40Z', 8);   // sunrise
  const fair = nextWindow(hours(() => ({ rainPct: 30 })), ...HAIFA, START);
  assert.deepEqual([fair.status, fair.now], ['fair', true]);
  assert.equal(nextWindow(hours(() => ({ rainPct: 90 })), ...HAIFA, START), null);
});

const rules = { fallback: false, profile: { country: 'Israel', noFlyNote: {}, checkUrl: 'https://x.test/', checkLabel: 'maps' } };
const site = o => Object.assign({ type: 'school', name: null, noFly: false, buffer: 30, distM: 200, bearing: 90, level: 'around' }, o);
const nearby = o => Object.assign({ checked: true, farChecked: true, withinM: 500, sites: [], zones: [] }, o);

test('the sites: named, with the distance; names can\'t inject markup; chosen kinds left out', () => {
  const n = nearby({ sites: [site({ type: 'airport', noFly: true, buffer: 2000, distM: 1800, bearing: 0, level: 'inside', name: '<b>F' }), site({})] });
  const html = nearbyHtml(n, rules, []);
  assert.match(html, /Airport\/airfield \(&lt;b&gt;F\), about 1\.80 km north — keep-out distance 2\.00 km/);
  assert.match(html, /School, about 200 m east/);
  assert.doesNotMatch(nearbyHtml(n, rules, ['school', 'airport']), /School/);
  assert.match(nearbyHtml(n, rules, ['school', 'airport']), /Airport/);      // a no-fly site always counts
  assert.deepEqual(nearbyFacts(n, []).inside, ['airport/airfield']);
});

test('no-fly sites further out in the drone\'s range: listed apart, and not a warning for this spot', () => {
  const n = nearby({ rangeChecked: true, rangeM: 7000, sites: [site({ type: 'prison', noFly: true, buffer: 1000, distM: 4000, bearing: 180, level: 'range' })] });
  assert.match(nearbyHtml(n, rules, [], true), /No-fly, within the drone’s range<\/strong>: Prison, about 4\.00 km south\..*Marked on the map/s);
  assert.doesNotMatch(nearbyHtml(n, rules, [], false), /Marked on the map/);
  assert.deepEqual([nearbyFacts(n, []).inside, nearbyFacts(n, []).near], [[], []]);
  assert.match(nearbyHtml(nearby({ rangeChecked: false }), rules, []), /wasn’t checked/);
});

test('nothing found says where it looked; not checked never reads as nothing there', () => {
  assert.match(nearbyHtml(nearby(), rules, []), /None found in OpenStreetMap/);
  for (const o of [{ checked: false, farChecked: false }, { farChecked: false }]){
    assert.match(nearbyHtml(nearby(o), rules, []), /weren’t checked/);
    assert.doesNotMatch(nearbyHtml(nearby(o), rules, []), /None found/);
    assert.equal(nearbyFacts(nearby(o), []).checked, false);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { hasRing, keepOutLines, pathDistanceM } from '../../js/site-rings.js';

const at = (east, north) => ({ lat: 32 + north / 110540, lng: 35 + east / (111320 * Math.cos(32 * Math.PI / 180)) });
const PATH = [at(0, 0), at(1000, 0)];
const site = (north, o) => Object.assign({ radius: 40, clearance: 70, noFly: false }, at(500, north), o);

test('how far the path passes: to its middle, past its end, and to a single point', () => {
  assert.ok(Math.abs(pathDistanceM(PATH, at(500, 80).lat, at(500, 80).lng) - 80) < 0.5);
  assert.ok(Math.abs(pathDistanceM(PATH, at(1300, 400).lat, at(1300, 400).lng) - 500) < 1);
  assert.ok(Math.abs(pathDistanceM([PATH[0]], at(30, 40).lat, at(30, 40).lng) - 50) < 0.5);
});

test('a ring only where the route goes round the site or along it; a no-fly site always has one', () => {
  assert.equal(hasRing(site(70), PATH), true);
  assert.equal(hasRing(site(120), PATH), false);
  assert.equal(hasRing(site(70), []), false);        // Conditions here: no route
  assert.equal(hasRing(site(5000, { noFly: true }), PATH), true);
  assert.equal(hasRing(site(5000, { noFly: true }), []), true);
  assert.equal(hasRing(site(0, { clearance: 40 }), PATH), false);
});

const LONG = { lat: 32, lng: 35, radius: 602, buffer: 30, clearance: 632, noFly: false,
  outline: [[at(-600, -50), at(600, -50), at(600, 50), at(-600, 50)]] };

test('a site kept off by its outline: a ring only where the route is by the outline', () => {
  assert.equal(hasRing(LONG, [at(-1000, 85), at(1000, 85)]), true);
  assert.equal(hasRing(LONG, [at(-1000, 300), at(1000, 300)]), false);   // in the circle, far from the walls
  assert.equal(hasRing(LONG, []), false);
  assert.equal(hasRing(Object.assign({}, LONG, { noFly: true }), []), true);
});

test('a site in two parts far apart gets a line round each', () => {
  const part = x => [at(x, -50), at(x + 100, -50), at(x + 100, 50), at(x, 50)];
  assert.equal(keepOutLines(Object.assign({}, LONG, { outline: [part(-600), part(500)] })).length, 2);
});

test('the line round it is at the keep-out distance from its walls, in one closed piece', () => {
  for (const buffer of [30, 2000]){
    const lines = keepOutLines(Object.assign({}, LONG, { buffer }));
    assert.equal(lines.length, 1);
    assert.deepEqual(lines[0][0], lines[0][lines[0].length - 1]);
    for (const [lat, lng] of lines[0]){
      const x = (lng - 35) * 111320 * Math.cos(32 * Math.PI / 180), y = (lat - 32) * 110540;
      const d = Math.hypot(Math.max(0, Math.abs(x) - 600), Math.max(0, Math.abs(y) - 50));
      assert.ok(Math.abs(d - buffer) < 4 + buffer * 0.01, d + ' vs ' + buffer);
    }
  }
});

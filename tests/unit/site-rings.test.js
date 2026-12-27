import test from 'node:test';
import assert from 'node:assert/strict';
import { hasRing, pathDistanceM } from '../../js/site-rings.js';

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

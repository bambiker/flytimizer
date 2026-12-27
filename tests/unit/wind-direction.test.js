// Where the wind blows from, in words and degrees (js/range.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import './load.js';
const { compassWord16, windFromText } = await import('../../js/range.js');

test('sixteen directions, round the whole compass', () => {
  assert.equal(compassWord16(337), 'north-northwest');
  assert.equal(compassWord16(359), 'north');
  assert.equal(compassWord16(-90), 'west');
  assert.equal(compassWord16(12), 'north-northeast');
});

test('said once when about the same at both heights, else for each; not over the legal height', () => {
  const plain = (...a) => windFromText(...a).replace(/<[^>]+>/g, '');
  assert.equal(plain([20, 50, 120], [335, 338, 90], 50), 'From the north-northwest (335°).');
  assert.equal(plain([20, 50, 120], [359.7, 2, 45], 120), 'From the north (0°) at 20 m, from the northeast (45°) at 120 m.');
});

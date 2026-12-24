// Where the wind meets what the drone can take (js/wind-plot.js), and what
// the plot says about it.
import test from 'node:test';
import assert from 'node:assert/strict';

// (the plot looks up the page's light or dark theme)
globalThis.window = { matchMedia: () => ({ matches: false }) };
globalThis.document = { documentElement: { getAttribute: () => null, dataset: {} } };
const { meetsAt, windPlotHtml } = await import('../../js/wind-plot.js');

const heights = [30, 60, 90, 120];

test('meetsAt: between two heights, already at the lowest, or never', () => {
  assert.deepEqual(meetsAt(heights, [6, 8, 12, 14], 10), { h: 75, v: 10 });
  assert.equal(meetsAt(heights, [11, 12, 13, 14], 10).from, true);
  assert.equal(meetsAt(heights, [6, 7, 8, 9], 10), null);
});

test('the plot marks only real crossings and says each in words', () => {
  const html = windPlotHtml({ heights, ws: [6, 8, 12, 14], gust: [9, 11, 12, 12.5], limits: { wind: 10, gust: 13 }, ceilingM: 74, legalCapM: 120 });
  assert.equal(html.match(/wind-meets/g).length, 1);
  assert.equal(html.match(/<rect /g).length, 2, 'green below, red above');
  assert.match(html, /The wind is at the drone’s wind rating at about 75 m; the gusts are under the drone’s gust limit all the way up to 120 m\./);
  const strong = windPlotHtml({ heights, ws: [11, 12, 13, 14], gust: [15, 16, 17, 18], limits: { wind: 10, gust: 13 }, ceilingM: null, legalCapM: 120 });
  assert.doesNotMatch(strong, /wind-meets/);
  assert.match(strong, /over the drone’s wind rating already at 30 m; the gusts are over the drone’s gust limit already at 30 m\./);
});

// Round-trip range on the map: the outline of how far the drone can
// fly from the start and still get back, direction by direction (see
// roundTripRange in calc.js), plus a one-line summary in the result.

import { BATTERY_RESERVE_PCT } from './labels.js';
import { deg2rad } from './core.js';
import { map, rangeLayer } from './map-view.js';
import { fmtDist, fmtLen } from './units.js';

var EARTH_RADIUS_M = 6371000;

// The point distM along bearing (degrees, 0 = north) from lat/lng.
export function destinationPoint(lat, lng, bearing, distM){
  var d = distM / EARTH_RADIUS_M, b = deg2rad(bearing);
  var p1 = deg2rad(lat), l1 = deg2rad(lng);
  var p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  var l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return { lat: p2 * 180 / Math.PI, lng: ((l2 * 180 / Math.PI) + 540) % 360 - 180 };
}

var COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
// The same to the nearest of 16, for where the wind comes from.
var COMPASS_16 = ['north', 'north-northeast', 'northeast', 'east-northeast', 'east', 'east-southeast', 'southeast', 'south-southeast',
  'south', 'south-southwest', 'southwest', 'west-southwest', 'west', 'west-northwest', 'northwest', 'north-northwest'];
export function compassWord16(bearing){
  return COMPASS_16[Math.round(((bearing % 360) + 360) % 360 / 22.5) % 16];
}
// Where the wind blows from, at the lowest height and at the highest one
// allowed: in words and degrees. Once when it's about the same at both.
export function windFromText(heights, wd, legalCapM){
  var last = 0;
  heights.forEach(function(h, i){ if (h <= legalCapM + 0.01) last = i; });
  function from(d){ return 'from the <strong>' + compassWord16(d) + '</strong> (' + (Math.round(d) + 360) % 360 + '°)'; }
  var turn = Math.abs(((wd[last] - wd[0]) % 360 + 540) % 360 - 180);
  var same = turn < 10 && compassWord16(wd[0]) === compassWord16(wd[last]);
  var text = from(wd[0]) + (same ? '' : ' at ' + fmtLen(heights[0]) + ', ' + from(wd[last]) + ' at ' + fmtLen(heights[last]));
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}
export function compassWord(bearing){
  return COMPASS[Math.round(((bearing % 360) + 360) % 360 / 45) % 8];
}

// Farthest and shortest directions, or null if the drone can't make
// a round trip anywhere.
export function rangeExtremes(ranges){
  if (!ranges || !ranges.length) return null;
  var far = ranges[0], near = ranges[0];
  ranges.forEach(function(r){
    if (r.distM > far.distM) far = r;
    if (r.distM < near.distM) near = r;
  });
  return far.distM > 0 ? { far: far, near: near } : null;
}

// Draws the outline (unless the person has switched it off) and fills
// in the summary. fit: zoom the map to it - used when there's only a
// start point, so the range is the main thing to look at.
// windBlocked: no direction is flyable at all in this wind (rather than
// the battery running short).
export function renderRange(lat, lng, ranges, fit, windBlocked){
  var info = document.getElementById('rangeInfo');
  var text = document.getElementById('rangeText');
  rangeLayer.clearLayers();
  if (!ranges){
    info.style.display = 'none';
    return;
  }
  info.style.display = '';
  var ext = rangeExtremes(ranges);
  if (!ext){
    text.textContent = windBlocked
      ? 'Too windy for this drone in every direction right now: in the open the wind or its gusts are over what it can take at every height allowed here.'
      : 'Not enough battery for a round trip in any direction right now, keeping a ' + BATTERY_RESERVE_PCT + '% reserve.';
    return;
  }
  var spread = ext.far.distM - ext.near.distM;
  // The caveats (straight line, no terrain or rules) are in the guide linked next to it.
  text.textContent = 'Round-trip range (' + BATTERY_RESERVE_PCT + '% reserve): up to ' +
    fmtDist(ext.far.distM) + ' toward the ' + compassWord(ext.far.bearing) +
    (spread > 0.05 * ext.far.distM
      ? ', ' + fmtDist(ext.near.distM) + ' toward the ' + compassWord(ext.near.bearing)
      : ' in every direction') + '.';
  drawRangeOutline(lat, lng, ranges, fit);
}

// The dashed outline on the map (replacing any earlier one).
export function drawRangeOutline(lat, lng, ranges, fit){
  rangeLayer.clearLayers();
  if (!rangeExtremes(ranges)) return;
  var pts = ranges.map(function(r){
    var p = destinationPoint(lat, lng, r.bearing, r.distM);
    return [p.lat, p.lng];
  });
  var shape = L.polygon(pts, {
    // Not interactive, so clicks inside it still set points on the map.
    color: '#14b8a6', weight: 2, dashArray: '8 6', fillColor: '#14b8a6', fillOpacity: 0.08, interactive: false
  });
  shape.addTo(rangeLayer);
  syncRangeLayer();
  if (fit) map.fitBounds(shape.getBounds(), { padding: [20, 20] });
}

// The "Show on map" checkbox.
export function syncRangeLayer(){
  var on = document.getElementById('rangeToggle').checked;
  if (on && !map.hasLayer(rangeLayer)) rangeLayer.addTo(map);
  if (!on && map.hasLayer(rangeLayer)) map.removeLayer(rangeLayer);
}

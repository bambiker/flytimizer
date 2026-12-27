// The wind and the gusts by height, with what the drone can take in each
// as dashed lines, for the "Conditions here" card: where a line meets the
// dashed one of its color is as high as that wind lets the drone fly.

import { M_TO_FT, fmtLen, fmtSpeed, lenUnit, unitsImperial } from './units.js';
import { VIZ_COLORS, refreshVizTheme } from './visuals.js';

var GOOD = '#22a06b';

// The first height, from the lowest up, where the values reach the limit:
// { h, v }, null when they stay under it. Straight between the heights.
export function meetsAt(heights, values, limit){
  if (values[0] >= limit) return { h: heights[0], v: values[0], from: true };
  for (var i = 1; i < heights.length; i++){
    if (values[i] >= limit){
      var t = (limit - values[i - 1]) / (values[i] - values[i - 1]);
      return { h: heights[i - 1] + t * (heights[i] - heights[i - 1]), v: limit };
    }
  }
  return null;
}

function meetsText(what, limitName, m, heights){
  return !m ? what + ' under the drone’s ' + limitName + ' all the way up to ' + fmtLen(heights[heights.length - 1])
    : m.from ? what + ' over the drone’s ' + limitName + ' already at ' + fmtLen(heights[0])
    : what + ' at the drone’s ' + limitName + ' at about ' + fmtLen(m.h);
}

// r: { heights, ws, gust (m/s at each height), limits: { wind, gust },
// ceilingM (the highest height the wind allows, or null), legalCapM }
export function windPlotHtml(r){
  refreshVizTheme();
  var hs = r.heights, top = hs[hs.length - 1], bottom = hs[0];
  var W = 420, H = 250, padL = 40, padR = 14, padT = 46, padB = 36;
  var su = unitsImperial ? 2.23694 : 1, hu = unitsImperial ? M_TO_FT : 1;
  var most = Math.max.apply(null, r.ws.concat(r.gust, [r.limits.wind, r.limits.gust])) * 1.08;
  function X(v){ return (padL + v / most * (W - padL - padR)).toFixed(1); }
  function Y(h){ return (H - padB - (h - bottom) / (top - bottom) * (H - padT - padB)).toFixed(1); }
  function text(x, y, s, extra){ return '<text x="' + x + '" y="' + y + '" ' + (extra || '') + ' fill="' + VIZ_COLORS.muted + '">' + s + '</text>'; }
  var grid = '', k, step;
  step = [2, 5, 10, 20, 50].find(function(s){ return most * su / s <= 7; }) || 100;
  for (k = 0; k <= most * su; k += step){
    grid += '<line x1="' + X(k / su) + '" x2="' + X(k / su) + '" y1="' + Y(top) + '" y2="' + Y(bottom) + '" stroke="' + VIZ_COLORS.line + '" stroke-width="0.5"/>' +
      text(X(k / su), H - padB + 14, k, 'text-anchor="middle"');
  }
  step = unitsImperial ? 100 : 20;
  for (k = Math.ceil(bottom * hu / step) * step; k <= top * hu + 1; k += step){
    grid += '<line x1="' + padL + '" x2="' + (W - padR) + '" y1="' + Y(k / hu) + '" y2="' + Y(k / hu) + '" stroke="' + VIZ_COLORS.line + '" stroke-width="0.5"/>' +
      text(padL - 6, Number(Y(k / hu)) + 4, k, 'text-anchor="end"');
  }
  // The heights to fly at in green; over them red (the wind) or gray (the
  // legal limit).
  var fly = r.ceilingM === null ? bottom : Math.min(top, r.ceilingM), legal = r.ceilingM !== null && fly < top && fly >= Math.floor(r.legalCapM);
  function band(from, to, color){
    return to <= from ? '' : '<rect x="' + padL + '" width="' + (W - padL - padR) + '" y="' + Y(to) + '" height="' + (Y(from) - Y(to)).toFixed(1) + '" fill="' + color + '" fill-opacity="0.13"/>';
  }
  var bands = band(bottom, fly, GOOD) + band(fly, top, legal ? VIZ_COLORS.muted : VIZ_COLORS.danger);
  // The forecast's own heights; the curve between them is worked out.
  function dots(values, color){
    return [80, 120].map(function(h){
      var i = hs.indexOf(h);
      return i === -1 ? '' : '<circle cx="' + X(values[i]) + '" cy="' + Y(h) + '" r="3" fill="' + VIZ_COLORS.panel + '" stroke="' + color + '" stroke-width="1.6"/>';
    }).join('');
  }
  var mWind = meetsAt(hs, r.ws, r.limits.wind), mGust = meetsAt(hs, r.gust, r.limits.gust);
  function series(values, limit, m, color){
    return '<line class="wind-limit" x1="' + X(limit) + '" x2="' + X(limit) + '" y1="' + Y(top) + '" y2="' + Y(bottom) + '" stroke="' + color + '" stroke-width="1.6" stroke-dasharray="5 4"/>' +
      '<polyline fill="none" stroke="' + color + '" stroke-width="2.4" stroke-linejoin="round" points="' +
        hs.map(function(h, i){ return X(values[i]) + ',' + Y(h); }).join(' ') + '"/>' +
      (m && !m.from ? '<circle class="wind-meets" cx="' + X(m.v) + '" cy="' + Y(m.h) + '" r="4.5" fill="' + VIZ_COLORS.danger + '" stroke="' + VIZ_COLORS.panel + '" stroke-width="1.5"/>' : '');
  }
  function legend(x, y, color, dash, s){
    return '<line x1="' + x + '" x2="' + (x + 18) + '" y1="' + (y - 4) + '" y2="' + (y - 4) + '" stroke="' + color + '" stroke-width="' + (dash ? 1.6 : 2.4) + '"' + (dash ? ' stroke-dasharray="5 4"' : '') + '/>' + text(x + 24, y, s);
  }
  var says = meetsText('the wind is', 'wind rating', mWind, hs) + '; ' + meetsText('the gusts are', 'gust limit', mGust, hs) + '.';
  says = says.charAt(0).toUpperCase() + says.slice(1);
  return '<figure class="wind-plot"><svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Wind and gusts by height above the ground, and the most this drone can take. ' + says + '">' +
    '<g font-family="JetBrains Mono, monospace" font-size="11">' +
      legend(padL, 14, VIZ_COLORS.accent2, false, 'wind') + legend(padL + 130, 14, VIZ_COLORS.accent2, true, 'drone’s wind rating ' + fmtSpeed(r.limits.wind)) +
      legend(padL, 31, VIZ_COLORS.accent, false, 'gusts') + legend(padL + 130, 31, VIZ_COLORS.accent, true, 'drone’s gust limit ' + fmtSpeed(r.limits.gust)) +
      grid + text((W + padL - padR) / 2, H - 6, 'speed (' + (unitsImperial ? 'mph' : 'm/s') + ')', 'text-anchor="middle"') +
      '<text transform="translate(10,' + (H - padB + padT) / 2 + ') rotate(-90)" text-anchor="middle" fill="' + VIZ_COLORS.muted + '">height (' + lenUnit() + ')</text>' +
    '</g>' + bands +
    series(r.ws, r.limits.wind, mWind, VIZ_COLORS.accent2) + dots(r.ws, VIZ_COLORS.accent2) + series(r.gust, r.limits.gust, mGust, VIZ_COLORS.accent) +
    '</svg><figcaption>' + says + ' In the open; it can be stronger beside tall buildings.' + (legal ? ' Gray: over the legal height limit.' : '') + ' The curve follows the power law through the forecast’s heights (10, 80, 120 and 180 m).</figcaption></figure>';
}

// "Turn back when the battery is at...": the table in the "Conditions here"
// card, from the engine's returnBattery ({ reservePct, distances, rows:
// [{ heightM, speedMs, sport, bearing, pct }] }).

import { compassWord } from './range.js';
import { MILE_M } from './rules.js';
import { fmtDist, fmtLen, fmtSpeed, unitsImperial } from './units.js';

var SHOW_M = [100, 200, 300, 500, 750, 1000, 1500, 2000, 3000];
var SHOW_FT = [300, 500, 1000].map(function(f){ return f / 3.28084; }).concat([0.25, 0.5, 0.75, 1, 1.5, 2].map(function(m){ return m * MILE_M; }));

// The level to turn back at from a distance in a row: straight between the
// engine's distances, rounded up. Nearer than the first, as at the first.
// null when a full battery isn't enough, or farther than the engine went.
export function levelAt(r, row, distM){
  var d = r.distances;
  if (distM <= d[0]) return row.pct[0];
  for (var i = 1; i < d.length; i++){
    if (distM > d[i]) continue;
    if (row.pct[i - 1] === null || (row.pct[i] === null && distM > d[i - 1])) return null;
    return Math.ceil(row.pct[i - 1] + (row.pct[i] - row.pct[i - 1]) * (distM - d[i - 1]) / (d[i] - d[i - 1]) - 1e-9);
  }
  return null;
}

// The level for any height: the higher of the rows around it. Over the
// highest row (the wind or the rules allow no higher) as at the highest.
export function levelFor(r, heightM, distM){
  var rows = r.rows, i = rows.findIndex(function(x){ return x.heightM >= heightM; });
  if (i === -1) i = rows.length - 1;
  var a = levelAt(r, rows[Math.max(0, heightM < rows[i].heightM ? i - 1 : i)], distM), b = levelAt(r, rows[i], distM);
  return a === null || b === null ? null : Math.max(a, b);
}

// Up to three heights: about 30 m, 60 m, and the highest allowed now.
function shownRows(rows){
  var top = rows[rows.length - 1];
  return rows.filter(function(x){ return x === top || ((x.heightM === 30 || x.heightM === 60) && x.heightM <= top.heightM - 15); });
}

// '' when there's nothing to show.
export function returnTableHtml(r){
  if (!r || !r.rows.length) return '';
  var rows = shownRows(r.rows), top = rows[rows.length - 1];
  var lines = (unitsImperial ? SHOW_FT : SHOW_M).map(function(d){ return { d: d, pct: rows.map(function(x){ return levelAt(r, x, d); }) }; });
  // Up to the first distance no height gets back from.
  var end = lines.findIndex(function(l){ return l.pct.every(function(p){ return p === null; }); });
  if (end !== -1) lines = lines.slice(0, end + 1);
  if (lines.length === 1 && end === 0) return '';
  return '<div class="return-table"><table><caption>When to turn back: start flying back when the battery shows</caption>' +
    '<thead><tr><th scope="col">Distance from you</th>' + rows.map(function(x){ return '<th scope="col">at ' + fmtLen(x.heightM) + (x.sport ? ' (Sport)' : '') + '</th>'; }).join('') + '</tr></thead><tbody>' +
    lines.map(function(l){
      return '<tr><th scope="row">' + fmtDist(l.d) + '</th>' + l.pct.map(function(p){
        return p === null ? '<td class="return-no">too far</td>' : '<td' + (p >= 60 ? ' class="return-high"' : '') + '>' + p + '%</td>';
      }).join('') + '</tr>';
    }).join('') + '</tbody></table>' +
    '<p>Lands with ' + r.reservePct + '% left, flying straight back at ' + fmtSpeed((rows.find(function(x){ return !x.sport; }) || top).speedMs) +
    (rows.some(function(x){ return x.sport; }) ? '; in the Sport columns in Sport mode, as the wind hardly lets it back otherwise' : '') +
    '. For the worst direction now, with the drone to the ' + compassWord(top.bearing) + ' of you. An estimate: turn back earlier if you’re unsure, or if the drone app says so.</p></div>';
}

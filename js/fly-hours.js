// "When to fly" in the "Conditions here" card: the next 48 hours at this
// point, from the engine's highest height per hour, the rain and daylight.

import { isDaylight, nextSunChange } from './sun.js';
import { fmtLen, fmtSpeed } from './units.js';
import { forecastTimeLabel } from './weather.js';

var HOUR = 3600e3;

// One hour, as the outlook under a route colors it: 'good', 'fair' (only up
// to some height, or it may rain), 'bad', or 'none' without a forecast.
export function hourStatus(h){
  if (h.limit === 'unknown') return 'none';
  var rain = h.rainPct || 0, mm = h.rainMm || 0;
  if (h.ceilingM === null || rain >= 50 || mm > 0.2) return 'bad';
  if ((h.limit !== 'legal' && h.limit !== 'top') || rain >= 20 || mm > 0) return 'fair';
  return 'good';
}

// The first stretch of daylight hours that are all 'good' (or, when there
// are none, not 'bad'): { from, to (ms), status, now } or null.
export function nextWindow(hours, lat, lng, now){
  function find(ok, status){
    var start = null, end = null;
    for (var i = 0; i < hours.length; i++){
      var t = Date.parse(hours[i].time + 'Z'), a = Math.max(t, now), b = t + HOUR;
      if (b <= now) continue;
      // Part of the hour may be dark: before sunrise, or after sunset.
      if (!isDaylight(a, lat, lng)){ var up = nextSunChange(a, lat, lng); a = up && up.rises && up.at < b ? up.at : null; }
      else { var down = nextSunChange(a, lat, lng); if (down && !down.rises && down.at < b) b = down.at; }
      var fits = a !== null && ok(hourStatus(hours[i]));
      if (fits && start === null){ start = a; end = b; }
      else if (fits && a - end < 1000) end = b;
      else if (start !== null){
        if (end - start >= HOUR / 2) break;
        start = fits ? a : null; end = fits ? b : null;   // too short to be worth saying
      }
    }
    return start !== null && end - start >= HOUR / 2 ? { from: start, to: end, status: status, now: start <= now } : null;
  }
  return find(function(s){ return s === 'good'; }, 'good') || find(function(s){ return s === 'good' || s === 'fair'; }, 'fair');
}

export function flyHoursText(hours, lat, lng, now){
  var w = nextWindow(hours, lat, lng, now), text;
  if (!w) text = 'No suitable daylight hours in the next ' + hours.length + '.';
  else {
    var from = new Date(w.from), to = new Date(w.to), sameDay = from.toDateString() === to.toDateString();
    var until = forecastTimeLabel(to, !sameDay);
    text = (w.status === 'good' ? '' : 'No fully good hours. ') +
      (w.now ? '<strong>' + (w.status === 'good' ? 'Good now' : 'Marginal now') + '</strong>, until about ' + until
        : (w.status === 'good' ? 'Next good hours: ' : 'Marginal: ') + '<strong>' + forecastTimeLabel(from, true) + '–' + until + '</strong>') + '.';
  }
  var sun = nextSunChange(now, lat, lng);
  if (sun) text += ' ' + (sun.rises ? 'It’s dark; sunrise ' : 'Sunset ') + forecastTimeLabel(new Date(sun.at), true).replace(/^T/, 't') + '.';
  return text + ' Wind, gusts, rain and daylight only; times are this device’s.';
}

export function flyHoursHtml(hours, lat, lng, now){
  var max = Math.max.apply(null, hours.map(function(h){ return h.ws80 || 0; }).concat(1));
  var bars = hours.map(function(h){
    var d = new Date(h.time + 'Z'), s = hourStatus(h), dark = !isDaylight(d.getTime() + HOUR / 2, lat, lng);
    var label = forecastTimeLabel(d, true) + ': ' + (s === 'none' ? 'no forecast'
      : (h.ceilingM === null ? 'too windy' : 'up to ' + fmtLen(h.ceilingM)) + ', wind ' + fmtSpeed(h.ws80) + ' at ' + fmtLen(80) + ', gusts ~' + fmtSpeed(h.gust) + ' low down, rain ' + (h.rainPct || 0).toFixed(0) + '%') + (dark ? ', dark' : '');
    var tick = d.getHours() % 6 === 0 ? '<span class="fc-tick">' + (d.getHours() === 0 ? d.toLocaleDateString([], { weekday: 'short' }) : String(d.getHours()).padStart(2, '0')) + '</span>' : '';
    return '<span class="fc-bar fc-' + s + (dark ? ' fc-dark' : '') + '" title="' + label + '"><span class="fc-fill" style="height:' + Math.max(8, Math.round((h.ws80 || 0) / max * 100)) + '%"></span>' + tick + '</span>';
  }).join('');
  return flyHoursText(hours, lat, lng, now) + '<div class="fc-bars" aria-hidden="true">' + bars + '</div>' +
    '<div class="forecast-legend" aria-hidden="true"><span>Next ' + hours.length + ' h &middot; bar = wind at ' + fmtLen(80) + ' &middot; faded = dark</span><span><i style="background:var(--accent-2)"></i>good</span>' +
    '<span><i style="background:#d9a400"></i>marginal</span><span><i style="background:var(--danger)"></i>not recommended</span></div>';
}

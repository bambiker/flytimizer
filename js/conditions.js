// "Conditions here" button: a quick go/no-go for the start point (or,
// with no point on the map yet, the person's current location) right
// now, without planning a route - predicted navigation satellites and
// the Kp index, the restricted sites nearby, the hours ahead worth flying
// in, the highest height today's wind allows for this drone,
// and the round-trip range in every direction. The engine works them
// out (engine-client.js); this draws the card.

import { track } from './analytics.js';
import { readBatteryFields } from './battery.js';
import { readFlightInputs } from './calc.js';
import { lat1, lng1, marker, useCurrentLocationAsStart } from './core.js';
import { compute } from './engine-client.js';
import { BATTERY_RESERVE_PCT, GUST_RATING_FACTOR } from './labels.js';
import { checkGpsCountry, gpsCheckHtml } from './spoof.js';
import { currentMission } from './mission.js';
import { hideNotice, showNotice } from './notice.js';
import { compassWord, windFromText, drawRangeOutline } from './range.js';
import { altitudePermitChecked } from './rules.js';
import { chooseUnits, escapeHtml, fmtDist, fmtLen, fmtSpeed } from './units.js';
import { windPlotHtml } from './wind-plot.js';
import { flyHoursHtml } from './fly-hours.js';
import { renderHazardsAndRoute } from './map-view.js';
import { nearbyFacts, nearbyHtml } from './nearby-sites.js';
import { skippedSiteTypes, splitHazards } from './sites.js';
import { conditionsVerdict } from './conditions-verdict.js';

export function kpLabel(kp){
  if (kp >= 7) return 'severe geomagnetic storm — GPS may be unreliable';
  if (kp >= 5) return 'geomagnetic storm — GPS accuracy may be reduced';
  if (kp >= 4) return 'active — mostly fine, watch the GPS signal';
  return 'quiet — no effect on GPS expected';
}

function whereNow(){
  if (marker !== 0) return Promise.resolve({ lat: lat1, lng: lng1, mine: false });
  return new Promise(function(resolve, reject){
    if (!navigator.geolocation) return reject(new Error('unsupported'));
    navigator.geolocation.getCurrentPosition(function(pos){
      useCurrentLocationAsStart(pos.coords.latitude, pos.coords.longitude);
      resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy, mine: true });
    }, reject, { timeout: 15000 });
  });
}

// of: which check it is, for conditionsVerdict's alerts
function row(label, html, of){
  return '<div class="cond-row"' + (of ? ' data-of="' + of + '"' : '') + '><dt>' + label + '</dt><dd>' + html + '</dd></div>';
}

// Colors the card and its problem rows, and writes its first line.
function paint(card, facts){
  var v = conditionsVerdict(facts);
  card.classList.remove('cond-go', 'cond-part', 'cond-no');
  card.classList.add(v.cls);
  card.querySelector('.cond-verdict').textContent = v.text;
  card.querySelectorAll('.cond-row').forEach(function(el){ el.classList.toggle('cond-alert', v.alerts.indexOf(el.dataset.of) !== -1); });
}

// The GPS check with a start point already on the map: it's about where this
// device says it is, not about that point. Straight away when the site may
// already use the location; else with a button, not to ask out of the blue.
function gpsRowInto(dd, onResult){
  function check(){
    dd.textContent = 'Checking your device’s position…';
    navigator.geolocation.getCurrentPosition(function(pos){
      checkGpsCountry(pos.coords.latitude, pos.coords.longitude).then(function(a){
        dd.innerHTML = gpsCheckHtml(a, pos.coords.accuracy);
        onResult(a);
        track('gps_check', { result: a.status, from: 'conditions' });
      }, function(){ dd.textContent = 'Couldn’t compare your location with your network.'; });
    }, function(){
      dd.textContent = 'Couldn’t get this device’s location (it may be turned off or not allowed for this site).';
    }, { timeout: 15000 });
  }
  if (!navigator.geolocation){ dd.textContent = 'This browser can’t share its location, so it can’t be checked.'; return; }
  function offer(){
    dd.innerHTML = '<button type="button" class="btn btn-ghost cond-gps">Check my GPS</button> Compares where this device says it is with the country of its internet connection, to spot GPS spoofing.';
    dd.querySelector('button').addEventListener('click', check);
  }
  if (!navigator.permissions || !navigator.permissions.query) return offer();
  navigator.permissions.query({ name: 'geolocation' }).then(function(p){ if (p.state === 'granted') check(); else offer(); }, offer);
}

export function hideConditions(){
  var card = document.getElementById('conditionsCard');
  if (card) card.hidden = true;
}

export async function checkConditions(){
  var btn = document.getElementById('conditionsBtn');
  var card = document.getElementById('conditionsCard');
  hideNotice('searchNotice');
  var place;
  try {
    place = await whereNow();
  } catch (err){
    track('conditions_check', { result: 'no_location' });
    showNotice('searchNotice', "Couldn't get your location (it may be turned off or not allowed for this site). Click the map or search for a place first, then press Conditions here.");
    return;
  }
  var label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    var now = new Date();
    var mission = currentMission();
    var inp = readFlightInputs(mission);
    var results = await Promise.all([
      compute('conditions', { place: { lat: place.lat, lng: place.lng }, mission: mission, inp: inp, battery: readBatteryFields(),
                              altPermit: altitudePermitChecked(), now: now.getTime() },
              { waking: function(on){ btn.textContent = on ? 'Starting the server…' : 'Checking…'; } }),
      place.mine ? checkGpsCountry(place.lat, place.lng).catch(function(){ return null; }) : null
    ]);
    var C = results[0], gpsCheck = results[1];
    if (C.error){
      track('conditions_check', { result: C.error === 'busy' ? 'engine_busy' : 'engine_error' });
      showNotice('searchNotice', C.error === 'busy'
        ? 'Too many calculations from your connection in the last few minutes. Please wait a little and try again.'
        : 'Couldn’t reach Flytimizer’s calculation server. Please check your connection, or try again in a few minutes.');
      return;
    }
    var sats = C.sats, kp = C.kp;
    chooseUnits(C.rules);
    var html = '', plot = '', skipped = skippedSiteTypes();
    // (an older server sends neither the sites nor the hours)
    if (C.nearby){
      html += row('Sites nearby', nearbyHtml(C.nearby, C.rules, skipped, marker !== 2), 'sites');
      // With a route on the map, its own sites are already drawn.
      if (marker !== 2){
        var split = splitHazards(C.nearby.sites, skipped);
        renderHazardsAndRoute(split.avoided, [], [], split.ignored);
      }
    }
    if (C.hours && C.hours.length) html += row('When to fly', flyHoursHtml(C.hours, place.lat, place.lng, now.getTime()), 'hours');
    if (gpsCheck){
      html += row('GPS position check', gpsCheckHtml(gpsCheck, place.accuracy) +
        (gpsCheck.status === 'likely' || gpsCheck.status === 'possible' ? ' The figures below are for the reported position: click where you really are on the map and press Conditions here again.' : ''), 'gps');
      track('gps_check', { result: gpsCheck.status, from: 'conditions' });
    } else {
      html += row('GPS position check', '', 'gps');
    }

    html += row('Satellites', sats
      ? '<strong>~' + sats.total + '</strong> navigation satellites above ' + 10 + '° (' +
        sats.groups.map(function(g){ return g.label + ' ' + g.count; }).join(', ') + ')' +
        (sats.missing ? ' — some constellations couldn’t be loaded' : '') +
        '. A prediction from their orbits; buildings, hills and trees hide some.'
      : 'Couldn’t load the satellite orbits right now.', 'sats');
    if (kp !== null) html += row('GPS space weather', 'Kp <strong>' + kp.toFixed(0) + '</strong>: ' + kpLabel(kp), 'kp');

    var heights = C.heights;
    if (C.forecast){
      var c = C.ceiling;
      c.w = { ws: c.ws, estgust: c.estgust };
      var top;
      if (c.ceilingM === null){
        top = '<strong>Too windy to fly</strong> even at ' + fmtLen(heights[0]) + ': ' +
          (c.limit === 'gust' ? 'gusts around ' + fmtSpeed(c.w.estgust[0]) + ', over the ' + fmtSpeed(C.limits.gust) + ' this drone can take in gusts'
            : c.limit === 'wind' ? 'wind ' + fmtSpeed(c.w.ws[0]) + ', at or over this drone’s ' + fmtSpeed(inp.windResistance) + ' wind rating'
            : 'wind ' + fmtSpeed(c.w.ws[0]) + ', as fast as the drone') + '.';
      } else {
        var i = heights.indexOf(c.ceilingM);
        top = 'Up to <strong>' + fmtLen(c.ceilingM) + '</strong> above the ground (wind ' + fmtSpeed(c.w.ws[i]) + ', gusts ~' + fmtSpeed(c.w.estgust[i]) + ' there)';
        top += c.limit === 'legal' ? ' — the legal limit here; the wind would allow more.'
          : c.limit === 'gust' ? ' — above that, gusts pass the ' + fmtSpeed(C.limits.gust) + ' this drone can take (' + GUST_RATING_FACTOR + ' × its ' + fmtSpeed(inp.windResistance) + ' rating).'
          : c.limit === 'wind' ? ' — above that, the wind reaches this drone’s ' + fmtSpeed(inp.windResistance) + ' wind rating.'
          : c.limit === 'speed' ? ' — above that, the wind is as fast as the drone.'
          : '.';
      }
      if (c.wd) html += row('Wind direction', windFromText(heights, c.wd, C.legalCapM));   // (an older server doesn't send it)
      html += row('Highest height in this wind', top, 'wind');
      plot = windPlotHtml({ heights: heights, ws: c.ws, gust: c.estgust, limits: C.limits, ceilingM: c.ceilingM, legalCapM: C.legalCapM });

      var ext = C.rangeExt;
      drawRangeOutline(place.lat, place.lng, C.ranges, true);
      html += row('Farthest round trip', !C.battery ? 'Enter the drone’s battery figures to see its range.'
        : !ext ? (C.rangeWindBlocked ? 'Too windy for this drone in every direction right now.' : 'Not enough battery for a round trip in any direction right now.')
        : 'Up to <strong>' + fmtDist(ext.far.distM) + '</strong>' +
          (ext.far.distM - ext.near.distM > 0.05 * ext.far.distM ? ' toward the ' + compassWord(ext.far.bearing) + ', ' + fmtDist(ext.near.distM) + ' toward the ' + compassWord(ext.near.bearing) : ' in every direction') +
          ' and back, keeping a ' + BATTERY_RESERVE_PCT + '% reserve (dashed outline on the map).', 'range');
    } else {
      html += row('Wind', 'Couldn’t load the wind forecast right now, so the height and range can’t be worked out.');
    }

    var when = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    card.innerHTML = '<p class="cond-head">Conditions ' + (place.mine ? 'at your location' : 'at the start point') +
      ', ' + escapeHtml(when) + ' — ' + escapeHtml(document.getElementById('droneModel').selectedOptions[0].textContent) + '</p>' +
      '<p class="cond-verdict" role="status"></p><dl>' + html + '</dl>' + plot;
    var facts = { heights: heights, legalCapM: C.legalCapM, ceiling: C.forecast ? C.ceiling : null, sats: sats, kp: kp, battery: C.battery, rangeExt: C.rangeExt, gps: gpsCheck,
                  sites: C.nearby ? nearbyFacts(C.nearby, skipped) : null };
    paint(card, facts);
    if (!gpsCheck){
      var dd = card.querySelector('[data-of="gps"] dd');
      if (place.mine) dd.textContent = 'Couldn’t compare your location with your network.';
      else gpsRowInto(dd, function(a){
        // (not when the card has been filled again meanwhile)
        if (card.contains(dd)) paint(card, Object.assign(facts, { gps: a }));
      });
    }
    card.hidden = false;
    track('conditions_check', { result: C.forecast ? 'ok' : 'no_forecast', satellites: sats ? sats.total : -1, kp: kp === null ? -1 : kp });
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

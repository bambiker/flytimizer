// "Sites nearby" in the "Conditions here" card: what's restricted or
// sensitive round the point, from the engine's nearby.js.

import { HAZARD_TYPE_LABEL } from './labels.js';
import { compassWord } from './range.js';
import { splitHazards } from './sites.js';
import { escapeHtml, fmtDist } from './units.js';

var MOST_LISTED = 5;
var NOFLY_KEY = '<i class="site-key site-key-nofly"></i>', CARE_KEY = '<i class="site-key site-key-care"></i>';

// The sites that count, without the kinds the person chose not to avoid.
export function sitesThatCount(nearby, skipped){ return splitHazards(nearby.sites, skipped).avoided; }

function siteText(s){
  return (HAZARD_TYPE_LABEL[s.type] || 'Restricted site') + (s.name ? ' (' + escapeHtml(s.name) + ')' : '') +
    (s.distM === 0 ? ', right here' : ', about ' + fmtDist(Math.max(10, Math.round(s.distM / 10) * 10)) + ' ' + compassWord(s.bearing));
}

// What the card's first line needs: { inside, near, on: [labels], checked }.
export function nearbyFacts(nearby, skipped){
  var sites = sitesThatCount(nearby, skipped);
  function labels(ok){
    return sites.filter(ok).map(function(s){ return (HAZARD_TYPE_LABEL[s.type] || 'restricted site').toLowerCase(); })
      .filter(function(l, i, all){ return all.indexOf(l) === i; });
  }
  return {
    checked: nearby.checked && nearby.farChecked,
    inside: labels(function(s){ return s.noFly && s.level === 'inside'; }).concat(nearby.zones.filter(function(z){ return z.noFly; }).map(function(z){ return z.name; })),
    near: labels(function(s){ return s.noFly && s.level === 'near'; }).concat(nearby.zones.filter(function(z){ return !z.noFly; }).map(function(z){ return z.name; })),
    on: labels(function(s){ return !s.noFly && s.level === 'inside'; })
  };
}

// onMap: whether they're drawn (not while a route's own sites are).
export function nearbyHtml(nearby, rules, skipped, onMap){
  var p = rules.profile, sites = sitesThatCount(nearby, skipped), parts = [];
  var noFly = sites.filter(function(s){ return s.noFly && s.level !== 'range'; }), inRange = sites.filter(function(s){ return s.level === 'range'; }), others = sites.filter(function(s){ return !s.noFly; });
  // (an inner no-fly zone already covers the outer ring's message)
  var zones = nearby.zones.some(function(z){ return z.noFly; }) ? nearby.zones.filter(function(z){ return z.noFly; }) : nearby.zones;
  zones.forEach(function(z){ parts.push('<strong>' + escapeHtml(z.name) + '</strong>: ' + escapeHtml(z.text) + '.'); });
  if (noFly.length) parts.push(NOFLY_KEY + '<strong>No-fly here</strong>: ' + noFly.slice(0, MOST_LISTED).map(function(s){
    return siteText(s) + ' — ' + escapeHtml(p.noFlyNote[s.type] || 'keep-out distance ' + fmtDist(s.buffer));
  }).join('; ') + more(noFly) + '.');
  if (inRange.length) parts.push(NOFLY_KEY + '<strong>No-fly, within the drone’s range</strong>: ' + inRange.slice(0, MOST_LISTED).map(siteText).join('; ') + more(inRange) + '.');
  if (others.length) parts.push(CARE_KEY + '<strong>Don’t fly over</strong> (within ' + fmtDist(nearby.withinM) + '): ' + others.slice(0, MOST_LISTED).map(siteText).join('; ') + more(others) + '.');
  if (!nearby.checked) parts.push('Couldn’t load the map data, so airports, military sites, schools and the like <strong>weren’t checked</strong>. Trying again in a minute usually works.');
  else {
    if (!nearby.farChecked) parts.push('Airports, heliports and prisons further away <strong>weren’t checked</strong>: the map servers didn’t answer.');
    if (nearby.rangeChecked === false) parts.push('The rest of the drone’s range <strong>wasn’t checked</strong> for no-fly sites: the map servers didn’t answer.');
    if (!sites.length && !zones.length && nearby.farChecked) parts.push('None found in OpenStreetMap: no no-fly site ' + (nearby.rangeChecked ? 'within about ' + fmtDist(nearby.rangeM) : 'close enough to matter') + ', and no school, hospital or the like within ' + fmtDist(nearby.withinM) + '.');
    else if (sites.length && onMap) parts.push('Marked on the map' + (noFly.length || inRange.length ? ', the no-fly ones with a ring for the keep-out distance' : '') + '; zoom in for the closest ones.');
  }
  return parts.join('<br>') + '<br><span class="cond-small">' + (rules.fallback ? 'Israel’s rules, as we don’t have this country’s: check them locally.'
    : 'By the rules for ' + escapeHtml(p.country) + ' and OpenStreetMap, which can miss sites. Check <a href="' + p.checkUrl + '" target="_blank" rel="noopener">' + p.checkLabel + '</a> before flying.') + '</span>';

  function more(list){ return list.length > MOST_LISTED ? '; and ' + (list.length - MOST_LISTED) + ' more' : ''; }
}

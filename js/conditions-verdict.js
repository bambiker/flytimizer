// What the "Conditions here" card says at its top, and its color: red when
// anything it checks is a problem, yellow when something limits the flight or
// couldn't be checked, green when all is fine.

import { fmtLen } from './units.js';

export var FEW_SATELLITES = 6;   // four give a position; fewer than this leave no margin

// c: { heights, legalCapM, ceiling (the engine's, null without a forecast),
//      sats, kp, battery, rangeExt, gps (assessGpsCountry's result, or null
//      when it hasn't been checked), sites (nearbyFacts, or null from an
//      older server) }
// Returns { cls, text, alerts }: the card's class, its first line, and the
// rows with a problem ('gps', 'sats', 'kp', 'wind', 'range', 'sites').
export function conditionsVerdict(c){
  var bad = [], limits = [], alerts = [], fine = 'No problems found';
  function problem(where, text){ bad.push(text); alerts.push(where); }

  // Where it's allowed comes before how the weather is.
  if (c.sites){
    if (c.sites.inside.length) problem('sites', 'inside the keep-out distance of a no-fly site (' + c.sites.inside.join(', ') + ')');
    if (c.sites.on.length) problem('sites', 'right by a place not to fly over (' + c.sites.on.join(', ') + ')');
    if (c.sites.near.length) limits.push('check first if flying is allowed (' + c.sites.near.join(', ') + ' nearby)');
    if (!c.sites.checked) limits.push('the sites nearby couldn’t all be checked');
  }
  if (!c.ceiling) limits.push('the wind couldn’t be checked');
  else if (c.ceiling.ceilingM === null){
    problem('wind', c.ceiling.limit === 'legal' ? 'no height from ' + fmtLen(c.heights[0]) + ' up is allowed here' : 'too windy at every height');
  } else if (c.ceiling.limit === 'legal' || c.ceiling.limit === 'top'){
    fine += ': the wind is fine at every height allowed here, ' + fmtLen(c.heights[0]) + ' to ' + fmtLen(c.ceiling.ceilingM);
  } else limits.push('the wind is fine only up to ' + fmtLen(c.ceiling.ceilingM));

  if (c.gps && (c.gps.status === 'likely' || c.gps.status === 'possible')){
    problem('gps', c.gps.status === 'likely' ? 'GPS spoofing likely' : 'possible GPS spoofing');
  }
  if (!c.sats) limits.push('the satellites couldn’t be checked');
  else if (c.sats.total < FEW_SATELLITES){
    // With a constellation that didn't load there may well be more.
    if (c.sats.missing) limits.push('the satellites couldn’t all be checked');
    else problem('sats', 'too few navigation satellites');
  }
  if (c.kp === null) limits.push('the GPS space weather couldn’t be checked');
  else if (c.kp >= 5) problem('kp', 'geomagnetic storm, GPS may be off');
  else if (c.kp >= 4) limits.push('GPS space weather is active');
  // (too windy for a round trip is already said when it is at every height)
  if (c.ceiling && c.battery && !c.rangeExt){
    if (c.ceiling.ceilingM === null) alerts.push('range');
    else problem('range', 'no round trip is possible in any direction');
  }

  var all = bad.concat(limits), text = all.join('; ');
  return {
    cls: bad.length ? 'cond-no' : limits.length ? 'cond-part' : 'cond-go',
    text: bad.length ? 'Problem: ' + text : limits.length ? text.charAt(0).toUpperCase() + text.slice(1) : fine + (c.gps ? '' : '. Your GPS position isn’t checked yet'),
    alerts: alerts
  };
}

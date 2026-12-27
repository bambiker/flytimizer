// Sunrise and sunset, for telling the hours of daylight apart: the usual
// approximation (within a couple of minutes away from the poles).

var RAD = Math.PI / 180, DAY = 864e5;

// The sun's height above the horizon (degrees) at a time (ms) and place.
export function sunAltitude(ms, lat, lng){
  var d = ms / DAY - 10957.5;                       // days since J2000
  var g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d;
  var l = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  var ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l)), dec = Math.asin(Math.sin(e) * Math.sin(l));
  var hour = (280.46062 + 360.98564737 * d + lng) * RAD - ra;
  return Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(hour)) / RAD;
}

export function isDaylight(ms, lat, lng){ return sunAltitude(ms, lat, lng) > -0.833; }

// The next time (ms) the sun rises or sets after `from`, or null when it
// doesn't within a day (near the poles): { at, rises }.
export function nextSunChange(from, lat, lng){
  var day = isDaylight(from, lat, lng), step = 10 * 60e3;
  for (var t = from + step; t <= from + DAY; t += step){
    if (isDaylight(t, lat, lng) === day) continue;
    var a = t - step, b = t;
    while (b - a > 20e3){ var m = (a + b) / 2; if (isDaylight(m, lat, lng) === day) a = m; else b = m; }
    return { at: b, rises: !day };
  }
  return null;
}

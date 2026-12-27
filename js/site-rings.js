// Which sites get a ring at their keep-out distance on the map. No-fly
// sites always: there it's the rule. The others (schools and so on) only
// where the route goes round it or right along it, to show why it bends;
// round all of them the rings hide the map.

var BESIDE_M = 15;

// How far a path passes from a point (m); flat, fine at this scale.
export function pathDistanceM(path, lat, lng){
  var my = 110540, mx = 111320 * Math.cos(lat * Math.PI / 180), best = Infinity;
  var pts = path.map(function(p){ return { x: (p.lng - lng) * mx, y: (p.lat - lat) * my }; });
  pts.forEach(function(a, i){
    var b = pts[Math.min(i + 1, pts.length - 1)], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    var t = len2 ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx, a.y + t * dy));
  });
  return best;
}

export function hasRing(site, path){
  if (!(site.outline ? site.buffer > 1 : site.clearance > site.radius + 1)) return false;
  if (site.noFly) return true;
  if (!path || !path.length) return false;
  // (the circle holds the outline: mostly that settles it)
  if (pathDistanceM(path, site.lat, site.lng) > site.clearance + BESIDE_M) return false;
  return !site.outline || outlineGapM(path, site) <= site.buffer + BESIDE_M;
}

function local(site){
  var kx = 111320 * Math.cos(site.lat * Math.PI / 180);
  return {
    xy: function(p){ return { x: (p.lng - site.lng) * kx, y: (p.lat - site.lat) * 110540 }; },
    latLng: function(p){ return [site.lat + p.y / 110540, site.lng + p.x / kx]; }
  };
}

// From a point to the outline (m), less than 0 inside it: a ring for each
// part of the site.
function signedGap(x, y, rings){
  return rings.reduce(function(m, r){ return Math.min(m, ringGap(x, y, r)); }, Infinity);
}
function ringGap(x, y, ring){
  var inside = false, best = Infinity;
  for (var i = 0, j = ring.length - 1; i < ring.length; j = i++){
    var a = ring[i], b = ring[j], dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy;
    if ((a.y > y) !== (b.y > y) && x < dx * (y - a.y) / dy + a.x) inside = !inside;
    var t = len2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2)) : 0;
    best = Math.min(best, Math.hypot(a.x + t * dx - x, a.y + t * dy - y));
  }
  return inside ? -best : best;
}

// How close a path comes to a site's outline, looked at every few meters.
function outlineGapM(path, site){
  var f = local(site), rings = site.outline.map(function(r){ return r.map(f.xy); }), pts = path.map(f.xy), best = Infinity;
  pts.forEach(function(a, i){
    var b = pts[Math.min(i + 1, pts.length - 1)], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 5));
    for (var k = 0; k <= n; k++) best = Math.min(best, signedGap(a.x + (b.x - a.x) * k / n, a.y + (b.y - a.y) * k / n, rings));
  });
  return best;
}

// The line at the keep-out distance round a site's real outline, as closed
// lines of [lat, lng]: a grid of distances, and the line between the
// points within it and beyond it.
var GRID = 72;
export function keepOutLines(site){
  var f = local(site), rings = site.outline.map(function(r){ return r.map(f.xy); }), d = site.buffer;
  var all = [].concat.apply([], rings), xs = all.map(function(p){ return p.x; }), ys = all.map(function(p){ return p.y; });
  var x0 = Math.min.apply(null, xs) - d, y0 = Math.min.apply(null, ys) - d;
  var step = Math.max(Math.max.apply(null, xs) + d - x0, Math.max.apply(null, ys) + d - y0) / GRID;
  x0 -= step; y0 -= step;
  var n = GRID + 3, v = [];
  for (var j = 0; j < n; j++) for (var i = 0; i < n; i++) v.push(signedGap(x0 + i * step, y0 + j * step, rings) - d);
  // Every crossing of a grid line has one name, so the pieces join up.
  var at = {}, next = {};
  function cross(p, q){
    var lo = Math.min(p, q), hi = Math.max(p, q), key = lo + '-' + hi;
    if (!at[key]){
      var t = v[lo] / (v[lo] - v[hi]), a = { x: lo % n, y: Math.floor(lo / n) }, b = { x: hi % n, y: Math.floor(hi / n) };
      at[key] = f.latLng({ x: x0 + (a.x + (b.x - a.x) * t) * step, y: y0 + (a.y + (b.y - a.y) * t) * step });
    }
    return key;
  }
  for (j = 0; j < n - 1; j++) for (i = 0; i < n - 1; i++){
    var c = [j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i], leave = [], enter = [];
    c.forEach(function(p, k){
      var q = c[(k + 1) % 4];
      if (v[p] < 0 && v[q] >= 0) leave.push(cross(p, q));
      else if (v[p] >= 0 && v[q] < 0) enter.push(cross(p, q));
    });
    // (walked with the inside on the same hand all along)
    leave.forEach(function(k, m){ next[k] = enter[m]; });
  }
  var lines = [];
  Object.keys(next).forEach(function(first){
    if (!next[first]) return;
    var line = [], key = first;
    while (next[key]){ var after = next[key]; next[key] = null; line.push(at[key]); key = after; }
    if (line.length > 2) lines.push(line.concat([line[0]]));
  });
  return lines;
}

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
  if (!(site.clearance > site.radius + 1)) return false;
  return !!site.noFly || pathDistanceM(path || [], site.lat, site.lng) <= site.clearance + BESIDE_M;
}

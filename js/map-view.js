// The Leaflet map and its layers (restricted areas, buildings, route).

import { initMapClicks } from './map-clicks.js';
import { HAZARD_TYPE_LABEL } from './labels.js';
import { hasRing, keepOutLines } from './site-rings.js';
import { escapeHtml, fmtDist, fmtLen } from './units.js';

// Set by initMap(), which app.js calls once at start-up.
export let map;
export var buildingLayer, hazardLayer, routeLine, rangeLayer, altRouteLine;

var buildingRenderer = null;

export var OSM_DATA_CREDIT = 'Map data &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

export function initMap(){
  map = L.map('map').setView([40.375540905462294, -74.601920573035], 14);

  // Base maps: Esri World Imagery (satellite) with Esri's place-name
  // overlay by default, or the standard OpenStreetMap map. The old
  // direct Google tile URL wasn't a licensed way to use Google's tiles.
  // OpenStreetMap is credited in every view because the buildings,
  // restricted areas and place search all come from its data (ODbL).
  var satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community'
  });
  var satelliteLabels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Labels &copy; Esri'
  });
  var satelliteGroup = L.layerGroup([satelliteLayer, satelliteLabels]);
  var streetLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap'
  });
  satelliteGroup.addTo(map);
  L.control.layers({ 'Satellite': satelliteGroup, 'Map': streetLayer }, null, { position: 'topright' }).addTo(map);
  map.attributionControl.setPrefix(OSM_DATA_CREDIT);

  // Buildings, hazard zones (schools/kindergartens/hospitals/playgrounds)
  // and the route around them. Cleared and redrawn on every calculation
  // instead of piling up new layers each time. The round-trip range
  // outline goes first, so it sits underneath the rest.
  rangeLayer = L.layerGroup().addTo(map);
  // Hundreds of outlines: on one canvas, under the sites and the route.
  map.createPane('buildings').style.zIndex = 350;
  buildingRenderer = L.canvas({ pane: 'buildings', tolerance: 2 });
  buildingLayer = L.layerGroup().addTo(map);
  hazardLayer = L.layerGroup().addTo(map);
  // A suggested route over fewer people (people.js), under the main one.
  altRouteLine = L.polyline([], { color: '#8b5cf6', weight: 4, opacity: 0.9, dashArray: '10 8', interactive: false }).addTo(map);
  routeLine = L.polyline([], { color: '#2f6fed', weight: 4, opacity: 0.85 }).addTo(map);

  initMapClicks(map);
}

// Start over: removes the restricted areas, buildings, route and range.
export function clearRouteLayers(){
  rangeLayer.clearLayers();
  hazardLayer.clearLayers();
  buildingLayer.clearLayers();
  routeLine.setLatLngs([]);
  altRouteLine.setLatLngs([]);
}

// ignored: sites the person chose not to avoid - drawn in grey, no ring.
// The plan's own route solid, the other one (if any) dashed purple.
export function showRouteLines(main, other){
  routeLine.setLatLngs((main || []).map(function(p){ return [p.lat, p.lng]; }));
  showRings(main);
  showAltRoute(other);
}

// The sites' rings, each { site, ring }, on the map where they belong for
// this route (site-rings.js).
var siteRings = [];
function showRings(path){
  siteRings.forEach(function(r){
    if (hasRing(r.site, path)) r.ring.addTo(hazardLayer);
    else hazardLayer.removeLayer(r.ring);
  });
}

export function showAltRoute(path){
  altRouteLine.setLatLngs((path || []).map(function(p){ return [p.lat, p.lng]; }));
}

// (also in index.html, for the legend)
var SITE_COLORS = { noFly: '#e5002b', care: '#ffd000' };

export function renderHazardsAndRoute(hazards, buildings, path, ignored){
  altRouteLine.setLatLngs([]);
  hazardLayer.clearLayers();
  siteRings = [];
  buildingLayer.clearLayers();
  (ignored || []).forEach(function(hz){
    var label = (HAZARD_TYPE_LABEL[hz.type] || 'Restricted area') + (hz.name ? ' \u2014 ' + escapeHtml(hz.name) : '') + ' (not avoided: your settings)';
    var style = { color: '#8d9ab8', weight: 1.5, dashArray: '2 4', fillColor: '#8d9ab8', fillOpacity: 0.12 };
    var shape = hz.polygon
      ? L.polygon(hz.polygon.map(function(p){ return [p.lat, p.lng]; }), style)
      : L.circle([hz.lat, hz.lng], Object.assign({ radius: hz.radius }, style));
    shape.bindTooltip(label).addTo(hazardLayer);
  });
  // No-fly sites red, the ones only not to fly over yellow; the red ones
  // last, on top.
  var drawn = hazards.filter(function(h){ return !h.noFly; }).concat(hazards.filter(function(h){ return h.noFly; }));
  for (var i = 0; i < drawn.length; i++){
    var hz = drawn[i];
    var label = HAZARD_TYPE_LABEL[hz.type] || 'Restricted area';
    if (hz.name) label += ' \u2014 ' + escapeHtml(hz.name);
    var hazardStyle = hz.noFly
      ? { className: 'site-nofly', color: SITE_COLORS.noFly, weight: 3, fillColor: SITE_COLORS.noFly, fillOpacity: 0.35 }
      : { className: 'site-care', color: SITE_COLORS.care, weight: 2.5, fillColor: SITE_COLORS.care, fillOpacity: 0.3 };
    label = (hz.noFly ? '\u26D4 No-fly: ' : 'Don\u2019t fly over: ') + label;
    // (a site in several parts: each part by itself)
    var hazardShape = hz.outline && hz.outline.length > 1
      ? L.polygon(hz.outline.map(function(r){ return [r.map(function(p){ return [p.lat, p.lng]; })]; }), hazardStyle)
      : hz.polygon
      ? L.polygon(hz.polygon.map(function(p){ return [p.lat, p.lng]; }), hazardStyle)
      : L.circle([hz.lat, hz.lng], Object.assign({ radius: hz.radius }, hazardStyle));
    hazardShape.bindTooltip(label).addTo(hazardLayer);
    // The keep-out distance the route steers around, so a detour is
    // explained on the map, not just in the text. Outline only: a
    // click inside it still sets a point.
    // Round the site's real outline when the route keeps off that (an older
    // server, and a site without a usable outline: a circle).
    var ringStyle = { className: hazardStyle.className + '-ring', color: hazardStyle.color, weight: hz.noFly ? 3 : 1.5, fill: false, opacity: 0.95 };
    siteRings.push({ site: hz, ring:
      (hz.outline ? L.polyline(keepOutLines(hz), ringStyle) : L.circle([hz.lat, hz.lng], Object.assign({ radius: hz.clearance }, ringStyle))
      ).bindTooltip(label + ' \u2014 keep-out distance ' + fmtDist(hz.buffer), { sticky: true }) });
  }
  showRings(path);
  for (var j = 0; j < buildings.length; j++){
    var b = buildings[j];
    var buildingStyle = { renderer: buildingRenderer, pane: 'buildings', color: '#f2994a', weight: 1, fillColor: '#f2994a', fillOpacity: 0.2 };
    // Its real shape; a dot when the map (or an older server) has none.
    (b.pts && b.pts.length > 2
      ? L.polygon(b.pts.map(function(p){ return [p.lat, p.lng]; }), buildingStyle)
      : L.circleMarker([b.lat, b.lng], Object.assign({ radius: 3 }, buildingStyle))
    ).bindTooltip('Building \u2014 ~' + fmtLen(b.height) + ' tall' + (b.heightSource === 'osm' ? '' : b.heightSource === 'ghsl' ? ' (area average, GHSL)' : ' (guess)')).addTo(buildingLayer);
  }
  routeLine.setLatLngs(path.map(function(p){ return [p.lat, p.lng]; }));
  // A detour can swing well outside the view; zoom out to show the
  // whole route, clear of the map's edges and attribution line (left
  // alone when it already fits, so picking another forecast hour
  // doesn't move the map).
  if (path.length > 1){
    var routeBounds = routeLine.getBounds();
    var size = map.getSize();
    var nw = map.latLngToContainerPoint(routeBounds.getNorthWest());
    var se = map.latLngToContainerPoint(routeBounds.getSouthEast());
    if (nw.x < 20 || nw.y < 20 || se.x > size.x - 20 || se.y > size.y - 30){
      map.fitBounds(routeBounds, { paddingTopLeft: [30, 30], paddingBottomRight: [30, 40] });
    }
  }
}

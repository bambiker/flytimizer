// Clicks on the map. Until there's a route they place its points. After
// that a click is mostly someone looking at the route up close, so it
// moves nothing by itself: a small menu offers to move a point there.

import { addMarker, marker, movePin } from './core.js';

export function initMapClicks(map){
  var menu = L.popup({ className: 'move-menu', closeButton: false, autoPanPadding: [8, 8], minWidth: 0, offset: [0, -2] });
  var wasOpen = false;
  // (before Leaflet closes it for the same click)
  map.on('preclick', function(){ wasOpen = map.hasLayer(menu); });
  map.on('click', function(e){
    if (marker !== 2) return addMarker(e);
    if (wasOpen) return;   // a click beside the menu just closes it
    var box = document.createElement('div');
    [[2, 'Move destination here'], [1, 'Move start here']].forEach(function(o){
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-ghost';
      btn.textContent = o[1];
      btn.addEventListener('click', function(){
        map.closePopup(menu);
        movePin(o[0], e.latlng);
      });
      box.appendChild(btn);
    });
    menu.setLatLng(e.latlng).setContent(box).openOn(map);
  });
}

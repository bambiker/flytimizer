// On a phone the result sits right after the map, with the settings
// below it, so the plan and the route it's for are seen together. The
// elements really move (not just their looks), so the keyboard and screen
// readers follow the same order. On a wide screen they go back to their
// place under the Calculate button.

var PHONE = '(max-width: 560px)';
var MOVED = ['calcNotice', 'calcProgress', 'result'];

function place(phone){
  var after = document.querySelector(phone ? '.map-panel' : '.calc-bar');
  MOVED.forEach(function(id){
    var el = document.getElementById(id);
    after.after(el);
    after = el;
  });
}

export function initLayout(){
  var phone = window.matchMedia(PHONE);
  if (phone.matches) place(true);
  phone.addEventListener('change', function(){ place(phone.matches); });
}

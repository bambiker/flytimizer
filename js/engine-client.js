// The calculation on the engine server (the private flytimizer-engine
// repository): compute('plan' | 'conditions', req, hooks). With
// ENGINE_URL empty (tests, local work) the engine runs here in the page,
// loaded from ENGINE_MODULE (a checkout of that repository).
//
// The server answers one JSON object per line as the calculation goes:
// progress stages, a busy map server, the result, then the people
// updates and 'done'. The forecast, map data and country lookup don't
// serve a shared server's address, so for those it asks the page to
// fetch ({ t: 'fetch' }) from the person's own connection, and the page
// hands the answer back (POST /reply). It can also call a fetch off
// ('cancel'), and has the page keep map data between visits ('save',
// 'load': map-store.js).

import { decodeResult, encodeResult } from './engine-codec.js';
import { loadMapTiles, saveMapTiles } from './map-store.js';

// Tests and local work set window.FLYTIMIZER_ENGINE_URL ('' runs the
// engine in the page).
export var DEFAULT_ENGINE_URL = 'https://flytimizer-engine.onrender.com';
export var ENGINE_URL = typeof window !== 'undefined' && typeof window.FLYTIMIZER_ENGINE_URL === 'string'
  ? window.FLYTIMIZER_ENGINE_URL : DEFAULT_ENGINE_URL;

// A sleeping free server takes up to a minute to start: ask it to wake
// as soon as the page opens, so it's up by the time it's needed.
export function wakeEngine(){
  if (!ENGINE_URL) return;
  try { fetch(ENGINE_URL + '/health', { cache: 'no-store' }).catch(function(){}); } catch (e){}
}

// Until the server answers, a calculation keeps trying: it may be asleep,
// restarting or cut off for a moment. For totalMs in all; the message
// that it's starting comes at the first failure, or after slowMs without
// an answer.
// (Tests set window.FLYTIMIZER_RETRY_MS.)
export var RETRY = { totalMs: (typeof window !== 'undefined' && window.FLYTIMIZER_RETRY_MS) || 90000, everyMs: 3000, slowMs: 6000, healthMs: 20000, maxSends: 5 };

// fetch, with its own time limit for the answer to start (its body may
// take longer), called off with signal too.
async function fetchWithin(url, opts, ms, signal){
  var own = new AbortController();
  function stop(){ own.abort(); }
  signal.addEventListener('abort', stop);
  if (signal.aborted) stop();
  var timer = setTimeout(stop, ms);
  try { return await fetch(url, Object.assign({ signal: own.signal }, opts)); }
  finally { clearTimeout(timer); }
}

function wait(ms, signal){
  return new Promise(function(resolve){
    var timer = setTimeout(done, ms);
    function done(){ clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); }
    signal.addEventListener('abort', done);
    if (signal.aborted) done();
  });
}

// Sends the calculation, and again once the server is up (/health) if it
// couldn't be reached. Resolves to the response, or null when time is up.
// Only a calculation that never started is sent again: one that broke off
// halfway may be what stopped the server.
async function connect(kind, body, signal, waking){
  var end = performance.now() + RETRY.totalMs;
  function left(){ return end - performance.now(); }
  var slow = setTimeout(waking, RETRY.slowMs);
  try {
    for (var sends = 0; sends < RETRY.maxSends && left() > 0 && !signal.aborted; sends++){
      try {
        var res = await fetchWithin(ENGINE_URL + '/' + kind, { method: 'POST', body: body, headers: { 'Content-Type': 'text/plain' } }, left(), signal);
        // 502-504: the host answers for a server that isn't up.
        if (res.status < 502 || res.status > 504) return res;
      } catch (err){
        if (signal.aborted || navigator.onLine === false) return null;
      }
      waking();
      for (var up = false; !up && left() > RETRY.everyMs && !signal.aborted;){
        await wait(RETRY.everyMs, signal);
        if (signal.aborted) return null;
        up = await fetchWithin(ENGINE_URL + '/health', { cache: 'no-store' }, Math.min(RETRY.healthMs, Math.max(left(), 1)), signal)
          .then(function(r){ return r.ok; }, function(){ return false; });
      }
      if (!up) return null;
    }
    return null;
  } finally { clearTimeout(slow); }
}

// Where the engine is when it runs in the page.
export var ENGINE_MODULE = (typeof window !== 'undefined' && window.FLYTIMIZER_ENGINE_MODULE) || '../engine/engine.js';

// This page's id on the server, new each time it opens: the server keeps
// the forecast and map data this page fetched for it under it, so another
// hour or payload doesn't fetch them again.
var cacheId = null;
function pageCacheId(){
  if (!cacheId){
    var h = Array.from(crypto.getRandomValues(new Uint8Array(16)), function(b){ return b.toString(16).padStart(2, '0'); }).join('');
    cacheId = [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }
  return cacheId;
}

// kind: 'plan' (req and hooks as the engine's computePlan: stage, stale,
// onPeople, done, plus retrying(msg)) or 'conditions'; both can have
// waking(true) while the server isn't answering yet, and waking(false)
// once it does. Resolves to the result, or { error: 'engine' | 'busy' }
// when the server can't be reached or is refusing calculations for now.
export function compute(kind, req, hooks){
  return ENGINE_URL ? remoteCompute(kind, req, hooks || {}) : localCompute(kind, req, hooks || {});
}

// In the page: through JSON all the same, so nothing drawn depends on
// objects that can't travel.
async function localCompute(kind, req, hooks){
  var engine = await import(new URL(ENGINE_MODULE, import.meta.url).href);
  engine.osmHooks.retrying = hooks.retrying || function(){};
  if (engine.tileIO){ engine.tileIO.load = loadMapTiles; engine.tileIO.save = saveMapTiles; }
  var r = kind === 'plan' ? await engine.computePlan(req, hooks) : await engine.computeConditions(req);
  return decodeResult(encodeResult(r));
}

async function remoteCompute(kind, req, hooks){
  var controller = new AbortController();
  // A newer calculation replaced this one: stop listening.
  var watch = setInterval(function(){ if (hooks.stale && hooks.stale()) controller.abort(); }, 300);
  var resolved = false, resolveResult;
  var result = new Promise(function(resolve){ resolveResult = function(r){ if (!resolved){ resolved = true; resolve(r); } }; });
  var session = null;
  // Fetch what the server asks for and hand it back. text/plain keeps
  // these simple requests (no CORS preflight).
  function reply(answer){
    return fetch(ENGINE_URL + '/reply', { method: 'POST', body: JSON.stringify(answer), headers: { 'Content-Type': 'text/plain' } })
      .catch(function(err){ console.warn('Engine reply failed:', err); });
  }
  var fetching = {};   // id -> its AbortController
  async function fetchFor(m){
    var answer, own = fetching[m.id] = new AbortController();
    function stop(){ own.abort(); }
    controller.signal.addEventListener('abort', stop);
    if (controller.signal.aborted) stop();
    try {
      var r = await fetch(m.url, { method: m.method, headers: m.headers, body: m.body, signal: own.signal });
      answer = { session: session, id: m.id, status: r.status, contentType: r.headers.get('content-type'), body: await r.text() };
    } catch (err){
      if (own.signal.aborted) return;
      answer = { session: session, id: m.id, error: true };
    } finally {
      controller.signal.removeEventListener('abort', stop);
      delete fetching[m.id];
    }
    reply(answer);
  }
  function handle(m){
    if (m.t === 'session') session = m.id;
    else if (m.t === 'fetch') fetchFor(m);
    else if (m.t === 'cancel'){ if (fetching[m.id]) fetching[m.id].abort(); }
    else if (m.t === 'load') loadMapTiles(m.keys).then(function(tiles){ reply({ session: session, id: m.id, status: 200, body: JSON.stringify(tiles) }); });
    else if (m.t === 'save') saveMapTiles(m.tiles);
    else if (m.t === 'stage' && hooks.stage) hooks.stage(m.key);
    else if (m.t === 'retry' && hooks.retrying) hooks.retrying(m.msg);
    else if (m.t === 'result') resolveResult(m.r);
    else if (m.t === 'people' && hooks.onPeople) hooks.onPeople(m.u);
    else if (m.t === 'done' && hooks.done) hooks.done(m.r);
  }
  (async function(){
    var saidWaking = false;
    var res = await connect(kind, encodeResult(Object.assign({ cacheId: pageCacheId(), mapStore: true }, req)), controller.signal, function(){
      if (saidWaking || controller.signal.aborted) return;
      saidWaking = true;
      if (hooks.waking) hooks.waking(true);
    });
    if (!res || controller.signal.aborted){
      resolveResult(controller.signal.aborted ? { stale: true } : { error: 'engine' });
      return;
    }
    if (saidWaking && hooks.waking) hooks.waking(false);
    if (!res.ok || !res.body){
      resolveResult({ error: res.status === 429 ? 'busy' : 'engine' });
      return;
    }
    var reader = res.body.getReader(), decoder = new TextDecoder(), buf = '';
    try {
      for (;;){
        var chunk = await reader.read();
        if (chunk.done) break;
        buf += decoder.decode(chunk.value, { stream: true });
        var nl;
        while ((nl = buf.indexOf('\n')) >= 0){
          var line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (line.trim()) handle(decodeResult(line));
        }
      }
    } catch (err){
      if (!controller.signal.aborted) console.warn('Engine stream broke off:', err);
    }
    resolveResult(controller.signal.aborted ? { stale: true } : { error: 'engine' });
  })().finally(function(){ clearInterval(watch); });
  return result;
}

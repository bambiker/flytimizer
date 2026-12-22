// Map data kept in this browser between visits (IndexedDB), so a route
// near an earlier one doesn't download it again, and still works when
// the map servers are busy. The engine decides what's kept, under which
// key, and when it's too old to use; here it's only stored. Anything that
// goes wrong (private window, storage full or blocked) just means nothing
// is kept. Nothing leaves the browser except to calculate a route.

var DB_NAME = 'flytimizer-map', STORE = 'tiles';
export var MAP_KEEP_MS = 365 * 24 * 3600e3;   // the engine uses none older
export var MAP_MAX_TILES = 3000;
var dbPromise = null;

function openDb(){
  if (!dbPromise){
    dbPromise = new Promise(function(resolve, reject){
      var req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = function(){ req.result.createObjectStore(STORE).createIndex('savedAt', 'savedAt'); };
      req.onsuccess = function(){
        // Another tab wants to delete or upgrade it: let go.
        req.result.onversionchange = function(){ req.result.close(); dbPromise = null; };
        resolve(req.result);
      };
      req.onerror = req.onblocked = function(){ reject(req.error || new Error('blocked')); };
    });
    dbPromise.catch(function(){ dbPromise = null; });
  }
  return dbPromise;
}

// { key: value } of the ones it has.
export async function loadMapTiles(keys){
  try {
    var db = await openDb();
    return await new Promise(function(resolve, reject){
      var tx = db.transaction(STORE, 'readonly'), store = tx.objectStore(STORE), out = {};
      keys.forEach(function(k){
        var r = store.get(k);
        r.onsuccess = function(){ if (r.result) out[k] = r.result.value; };
      });
      tx.oncomplete = function(){ resolve(out); };
      tx.onerror = tx.onabort = function(){ reject(tx.error); };
    });
  } catch (err){
    console.warn('Kept map data unavailable:', err);
    return {};
  }
}

export async function saveMapTiles(tiles, now){
  now = now || Date.now();
  try {
    var db = await openDb();
    await new Promise(function(resolve, reject){
      var tx = db.transaction(STORE, 'readwrite'), store = tx.objectStore(STORE);
      Object.keys(tiles).forEach(function(k){ store.put({ savedAt: now, value: tiles[k] }, k); });
      // The old ones go, and past the most kept, the oldest.
      store.count().onsuccess = function(e){
        var extra = e.target.result - MAP_MAX_TILES;
        store.index('savedAt').openCursor().onsuccess = function(ev){
          var c = ev.target.result;
          if (!c || (extra <= 0 && now - c.value.savedAt < MAP_KEEP_MS)) return;
          extra--;
          c.delete();
          c.continue();
        };
      };
      tx.oncomplete = resolve;
      tx.onerror = tx.onabort = function(){ reject(tx.error); };
    });
  } catch (err){
    console.warn('Map data not kept:', err);
  }
}

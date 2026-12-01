/* 미용로그 — 기록 저장소 (IndexedDB, 실패 시 localStorage 대체) */
window.DB = (function () {
  var DB_NAME = 'miyonglog';
  var DB_VER = 1;
  var STORE = 'records';
  var LS_KEY = 'miyonglog.records.fallback';
  var dbPromise = null;
  var useFallback = false;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no-indexeddb')); return; }
      var req;
      try {
        req = indexedDB.open(DB_NAME, DB_VER);
      } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('db-open-failed')); };
      req.onblocked = function () { reject(new Error('db-blocked')); };
    }).catch(function (err) {
      useFallback = true;
      return null;
    });
    return dbPromise;
  }

  function lsAll() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  function lsSave(list) {
    try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (e) { throw new Error('저장 공간이 부족해요'); }
  }

  function requestP(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }

  function all() {
    return open().then(function (db) {
      if (!db || useFallback) return lsAll();
      return requestP(db.transaction(STORE, 'readonly').objectStore(STORE).getAll());
    }).then(function (list) {
      list = list || [];
      list.sort(function (a, b) {
        if (a.date === b.date) return (b.updatedAt || 0) - (a.updatedAt || 0);
        return (b.date || '').localeCompare(a.date || '');
      });
      return list;
    });
  }

  function get(id) {
    return open().then(function (db) {
      if (!db || useFallback) {
        return lsAll().filter(function (r) { return r.id === id; })[0] || null;
      }
      return requestP(db.transaction(STORE, 'readonly').objectStore(STORE).get(id));
    });
  }

  function put(rec) {
    return open().then(function (db) {
      if (!db || useFallback) {
        var list = lsAll().filter(function (r) { return r.id !== rec.id; });
        list.push(rec);
        lsSave(list);
        return rec;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(rec);
        tx.oncomplete = function () { resolve(rec); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function bulk(list) {
    return open().then(function (db) {
      if (!db || useFallback) {
        var cur = lsAll();
        list.forEach(function (rec) {
          cur = cur.filter(function (r) { return r.id !== rec.id; });
          cur.push(rec);
        });
        lsSave(cur);
        return list.length;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        var store = tx.objectStore(STORE);
        list.forEach(function (rec) { store.put(rec); });
        tx.oncomplete = function () { resolve(list.length); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    });
  }

  function del(id) {
    return open().then(function (db) {
      if (!db || useFallback) {
        lsSave(lsAll().filter(function (r) { return r.id !== id; }));
        return true;
      }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  function clear() {
    return open().then(function (db) {
      if (!db || useFallback) { lsSave([]); return true; }
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
      });
    });
  }

  return {
    all: all,
    get: get,
    put: put,
    bulk: bulk,
    del: del,
    clear: clear,
    isFallback: function () { return useFallback; },
    ready: open
  };
})();

/* Relie la page au serveur : même interface que celle utilisée par le site (menu, réglages, photos, administrateur). */
(function () {
  'use strict';
  var listeners = { menu: [], settings: [] };
  var cache = { menu: null, settings: null };
  var meCache = null, timer = null, loading = null;

  function api(method, url, body, raw) {
    var opts = { method: method, credentials: 'same-origin', headers: {} };
    if (raw) { opts.body = raw; opts.headers['Content-Type'] = raw.type; }
    else if (body !== undefined) { opts.body = JSON.stringify(body); opts.headers['Content-Type'] = 'application/json'; }
    return fetch(url, opts).then(function (r) {
      if (r.status === 204) return null;
      return r.json().catch(function () { return null; }).then(function (j) {
        if (!r.ok) {
          var e = new Error((j && j.error) || 'Erreur');
          e.code = (r.status === 401 || r.status === 403) ? 'invalid_argument'
            : r.status === 413 ? 'quota_exceeded'
            : r.status === 429 ? 'resource_exhausted' : 'http';
          e.status = r.status;
          throw e;
        }
        return j;
      });
    });
  }

  function menuSnap(items) {
    var docs = items.map(function (it) {
      var data = {}; Object.keys(it).forEach(function (k) { if (k !== 'id') data[k] = it[k]; });
      return { id: it.id, data: function () { return data; } };
    });
    return { empty: docs.length === 0, docs: docs, metadata: { fromCache: false } };
  }
  function fire() {
    if (cache.menu) listeners.menu.forEach(function (l) { l.ok(menuSnap(cache.menu)); });
    if (cache.settings) listeners.settings.forEach(function (l) {
      var s = cache.settings; l.ok({ exists: true, data: function () { return s; } });
    });
  }
  function failAll(e) {
    listeners.menu.concat(listeners.settings).forEach(function (l) { if (l.err) l.err(e); });
  }
  function refresh() {
    if (loading) return loading;
    loading = Promise.all([api('GET', '/api/menu'), api('GET', '/api/settings')]).then(function (r) {
      cache.menu = r[0]; cache.settings = r[1]; loading = null; fire();
    }, function (e) { loading = null; failAll(e); });
    return loading;
  }
  function start() {
    if (timer) return;
    timer = setInterval(function () { if (!document.hidden) refresh(); }, 30000);
  }
  function subscribe(kind, ok, err) {
    listeners[kind].push({ ok: ok, err: err });
    start();
    if (cache.menu) fire(); else refresh();
  }
  function afterWrite(p) { return p.then(function (v) { return refresh().then(function () { return v; }); }); }

  var db = {
    collection: function (name) {
      if (name !== 'menu') throw new Error('collection inconnue');
      return {
        onSnapshot: function (ok, err) { subscribe('menu', ok, err); },
        add: function (data) { return afterWrite(api('POST', '/api/menu', data)); },
        doc: function (id) {
          var url = '/api/menu/' + encodeURIComponent(id);
          return {
            set: function (data) { return afterWrite(api('PUT', url, data)); },
            update: function (data) { return afterWrite(api('PATCH', url, data)); },
            delete: function () { return afterWrite(api('DELETE', url)); }
          };
        }
      };
    },
    doc: function (path) {
      if (path !== 'site/settings') throw new Error('document inconnu');
      return {
        onSnapshot: function (ok, err) { subscribe('settings', ok, err); },
        set: function (data) { return afterWrite(api('PUT', '/api/settings', data)); }
      };
    }
  };

  function me() {
    if (!meCache) meCache = api('GET', '/api/me').catch(function () { return { admin: false }; });
    return meCache;
  }
  var user = { canEdit: function () { return me().then(function (m) { return !!m.admin; }); } };
  var assets = { upload: function (blob) { return api('POST', '/api/upload', undefined, blob); } };

  window.claude = {
    use: function (name) {
      if (name === 'db') return Promise.resolve(db);
      if (name === 'user') return Promise.resolve(user);
      if (name === 'assets') return me().then(function (m) { return m.admin ? assets : null; });
      return Promise.resolve(null);
    }
  };

  /* Connexion et déconnexion de l'administrateur */
  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('login-form');
    if (form) form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var pw = document.getElementById('login-pw'), err = document.getElementById('login-err');
      err.hidden = true;
      api('POST', '/api/login', { password: pw.value }).then(function () {
        location.reload();
      }, function (e) {
        err.textContent = e.message || 'Connexion impossible.';
        err.hidden = false;
        pw.select();
      });
    });
    var out = document.getElementById('logout');
    if (out) out.addEventListener('click', function () {
      api('POST', '/api/logout').then(function () { location.hash = '#accueil'; location.reload(); });
    });
  });
})();

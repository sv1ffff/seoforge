(function () {
  'use strict';

  // Sections on a phone.
  var toggle = document.getElementById('nav-toggle');
  var nav = document.getElementById('nav-main');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = nav.classList.toggle('open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    nav.addEventListener('click', function (event) {
      if (event.target && event.target.tagName === 'A') {
        nav.classList.remove('open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // npm downloads.
  //
  // npm publishes the number once a day, so there is nothing to poll: the page
  // asks for it on load, keeps the answer for a few minutes in sessionStorage,
  // and falls back to the last number it ever got when the API is slow or down.
  // With no answer at all the figures stay as a dash; a zero would be a lie.
  var band = document.querySelector('[data-published]');
  if (!band) return;

  var published = (band.getAttribute('data-published') || '').trim();
  var CACHE = 'seoforge-npm-stats';
  var LAST = 'seoforge-npm-stats-last';
  var TTL = 5 * 60 * 1000;

  function read(store, key) {
    try {
      var raw = store.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      return null;
    }
  }

  function write(store, key, value) {
    try {
      store.setItem(key, JSON.stringify(value));
    } catch (error) {
      /* private mode, quota: the page still works without the cache */
    }
  }

  function paint(stats) {
    if (!stats) return;
    var nodes = document.querySelectorAll('[data-npm]');
    for (var i = 0; i < nodes.length; i += 1) {
      var value = stats[nodes[i].getAttribute('data-npm')];
      if (typeof value !== 'number' || !isFinite(value)) continue;
      nodes[i].textContent = value.toLocaleString('en-US');
      var box = nodes[i].closest('[data-npm-box]');
      if (box) box.removeAttribute('data-empty');
    }
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }

  function range() {
    var now = today();
    if (published && published < now) return published + ':' + now;
    return 'last-month';
  }

  function count(period) {
    var url = 'https://api.npmjs.org/downloads/point/' + period + '/seoforge';
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, 6000) : null;
    return fetch(url, controller ? { signal: controller.signal, headers: { accept: 'application/json' } } : { headers: { accept: 'application/json' } })
      .then(function (response) {
        if (timer) clearTimeout(timer);
        if (!response.ok) throw new Error('npm answered ' + response.status);
        return response.json();
      })
      .then(function (data) {
        var value = Number(data && data.downloads);
        if (!isFinite(value)) throw new Error('no count in the answer');
        return value;
      });
  }

  var cache = read(sessionStorage, CACHE);
  if (cache && cache.stats && Date.now() - cache.at < TTL) {
    paint(cache.stats);
    return;
  }

  // Show the last good numbers straight away, then refresh them.
  paint(read(localStorage, LAST));

  Promise.all([count(range()), count('last-month'), count('last-week')])
    .then(function (values) {
      var stats = { total: values[0], month: values[1], week: values[2] };
      write(sessionStorage, CACHE, { at: Date.now(), stats: stats });
      write(localStorage, LAST, stats);
      paint(stats);
    })
    .catch(function () {
      // Nothing to do: the last good numbers are already on screen.
    });
})();

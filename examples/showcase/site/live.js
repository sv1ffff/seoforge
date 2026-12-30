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


  // The publish date, written the way the rest of the page writes dates.
  function firstPublished() {
    if (!published) return 'the first publish';
    var parts = published.split('-');
    var date = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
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

    // A package younger than a month has the same count for "all time" and
    // "last 30 days". Both are right, but two identical numbers side by side
    // read as a bug, so say why they match.
    var note = document.querySelector('[data-npm-same]');
    if (note) {
      if (stats.month === stats.total) {
        note.textContent = 'All time and the last 30 days are the same figure: the first publish was ' +
          firstPublished() + ', so the two windows cover the same days.';
        note.hidden = false;
      } else {
        note.hidden = true;
      }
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

  var labels = document.querySelectorAll('[data-published-label]');
  for (var l = 0; l < labels.length; l += 1) labels[l].textContent = firstPublished();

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

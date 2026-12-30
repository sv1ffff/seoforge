(function () {
  'use strict';

  // The daily chart on /statistics. One request to npm's range endpoint, drawn
  // with divs so it needs no library and no image. A failed request leaves the
  // note saying so: an empty chart is honest, a made-up one is not.
  var chart = document.getElementById('chart');
  if (!chart) return;

  var note = document.getElementById('chart-note');
  var table = document.getElementById('days');
  var band = document.querySelector('[data-published]');
  var published = band ? (band.getAttribute('data-published') || '').trim() : '';

  function day(offset) {
    var d = new Date();
    d.setUTCDate(d.getUTCDate() - offset);
    return d.toISOString().slice(0, 10);
  }

  function start() {
    var today = day(0);
    if (published && published < today) return published;
    return day(29);
  }

  function short(date) {
    var parts = date.split('-');
    var d = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
    return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  function number(value) {
    return Number(value).toLocaleString('en-US');
  }

  function draw(rows) {
    var max = 0;
    var total = 0;
    var peak = rows[0];
    for (var i = 0; i < rows.length; i += 1) {
      if (rows[i].downloads > max) max = rows[i].downloads;
      if (rows[i].downloads > peak.downloads) peak = rows[i];
      total += rows[i].downloads;
    }
    if (max === 0) max = 1;

    chart.innerHTML = rows.map(function (row) {
      var height = Math.max(row.downloads === 0 ? 1 : 3, Math.round((row.downloads / max) * 100));
      return '<div class="bar" title="' + short(row.day) + ': ' + number(row.downloads) + '"><i style="height:' + height + '%"></i></div>';
    }).join('');

    document.getElementById('chart-range').textContent = short(rows[0].day) + ' → ' + short(rows[rows.length - 1].day);
    document.getElementById('chart-first').textContent = 'first day ' + short(rows[0].day);
    document.getElementById('chart-peak').textContent = 'peak ' + number(peak.downloads) + ' on ' + short(peak.day);
    document.getElementById('chart-last').textContent = 'last day ' + short(rows[rows.length - 1].day);
    note.textContent = number(total) + ' downloads across ' + rows.length + ' days, counted by npm. Days npm has not tallied yet sit at zero.';

    if (table) {
      var body = table.querySelector('tbody');
      body.innerHTML = rows.slice(-14).reverse().map(function (row) {
        return '<tr><td>' + short(row.day) + '</td><td>' + number(row.downloads) + '</td></tr>';
      }).join('');
    }
  }

  var url = 'https://api.npmjs.org/downloads/range/' + start() + ':' + day(0) + '/seoforge';
  var controller = typeof AbortController === 'function' ? new AbortController() : null;
  var timer = controller ? setTimeout(function () { controller.abort(); }, 8000) : null;

  fetch(url, controller ? { signal: controller.signal, headers: { accept: 'application/json' } } : { headers: { accept: 'application/json' } })
    .then(function (response) {
      if (timer) clearTimeout(timer);
      if (!response.ok) throw new Error('npm answered ' + response.status);
      return response.json();
    })
    .then(function (data) {
      var rows = (data && data.downloads) || [];
      if (!rows.length) throw new Error('no rows in the answer');
      draw(rows);
    })
    .catch(function () {
      if (timer) clearTimeout(timer);
      note.textContent = 'npm did not answer for the daily counts, so there is no chart to draw. The totals above come from npm directly: open the endpoint in the verify button to see them yourself.';
    });
})();

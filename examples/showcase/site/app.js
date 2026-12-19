(function () {
  'use strict';

  var CATEGORY_LABEL = {
    crawlability: 'Crawlability',
    indexability: 'Indexability',
    'structured-data': 'Structured data',
    content: 'Content',
    social: 'Social',
    'answer-readiness': 'Answer readiness',
  };

  var form = document.getElementById('audit-form');
  var input = document.getElementById('audit-url');
  var runBtn = document.getElementById('audit-run');
  var statusEl = document.getElementById('audit-status');
  var resultEl = document.getElementById('audit-result');
  var lastReport = null;

  function normalize(raw) {
    var value = (raw || '').trim();
    if (!value) return '';
    if (!/^https?:\/\//i.test(value)) value = 'https://' + value;
    try {
      var url = new URL(value);
      if (!/^https?:$/.test(url.protocol)) return '';
      return url.toString();
    } catch (err) {
      return '';
    }
  }

  function host(url) {
    try { return new URL(url).host; } catch (err) { return url; }
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Browsers block cross-origin reads, so every request the audit makes goes
  // through this site's /api/fetch, which returns the body with the upstream status.
  var fetched = 0;
  function proxyFetch(url) {
    fetched += 1;
    if (fetched > 1) setStatus('Fetching ' + fetched + '…');
    var target = '/api/fetch?url=' + encodeURIComponent(url);
    return fetch(target, { headers: { accept: 'text/html,application/xhtml+xml,application/xml,text/plain,*/*' } })
      .then(function (res) {
        return res.text().then(function (body) {
          var upstream = Number(res.headers.get('x-upstream-status') || res.status) || 200;
          var type = res.headers.get('content-type') || 'text/html; charset=utf-8';
          return new Response(body, { status: upstream >= 200 && upstream < 600 ? upstream : 502, headers: { 'content-type': type } });
        });
      });
  }

  function setStatus(text, isError) {
    if (!text) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      return;
    }
    statusEl.hidden = false;
    statusEl.className = 'status' + (isError ? ' error' : '');
    statusEl.textContent = text;
  }

  function barClass(value, max) {
    var ratio = max ? value / max : 0;
    if (ratio < 0.5) return 'bar bad';
    if (ratio < 0.8) return 'bar low';
    return 'bar';
  }

  function siteFilesRow(report) {
    var bits = [];
    if (report.robots) {
      bits.push(report.robots.found
        ? 'robots.txt · ' + (report.robots.blocksAll ? 'blocks all' : (report.robots.sitemaps.length + ' sitemap' + (report.robots.sitemaps.length === 1 ? '' : 's')))
        : 'robots.txt · missing');
    }
    if (report.sitemap) {
      bits.push(report.sitemap.found ? 'sitemap · ' + report.sitemap.urlCount + ' URLs' : 'sitemap · missing');
    }
    if (report.llms) {
      bits.push(report.llms.found ? 'llms.txt · found' : 'llms.txt · missing');
    }
    if (!bits.length) return '';
    return '<div class="score-meta" style="margin-top:6px">' + bits.map(esc).join(' · ') + '</div>';
  }

  function render(report) {
    lastReport = report;
    var score = report.score;
    var cats = window.seoforge.CATEGORY_MAX;
    var html = '';

    html += '<div class="score-head">';
    html += '<div class="score-num">' + score.total + '<small>/100</small></div>';
    html += '<span class="grade ' + esc(score.grade) + '">' + esc(score.grade) + '</span>';
    html += '<div class="score-meta">';
    html += '<strong>' + report.stats.crawled + '</strong> page' + (report.stats.crawled === 1 ? '' : 's') + ' crawled';
    html += ' · <strong>' + report.issues.length + '</strong> finding' + (report.issues.length === 1 ? '' : 's');
    html += ' · ' + (report.stats.durationMs / 1000).toFixed(1) + 's';
    html += siteFilesRow(report);
    html += '</div>';
    html += '<div class="score-site">' + esc(report.site.url) + '</div>';
    html += '</div>';

    html += '<div class="cat-bars">';
    Object.keys(CATEGORY_LABEL).forEach(function (key) {
      var value = score.categories[key] || 0;
      var max = cats[key] || 10;
      html += '<div class="bar-row">';
      html += '<span class="name">' + esc(CATEGORY_LABEL[key]) + '</span>';
      html += '<span class="val">' + value + '/' + max + '</span>';
      html += '<span class="' + barClass(value, max) + '"><i style="width:' + Math.round((value / max) * 100) + '%"></i></span>';
      html += '</div>';
    });
    html += '</div>';

    if (report.issues.length === 0) {
      html += '<div class="clean">No findings. Every check passed on the pages crawled.</div>';
    } else {
      html += '<div class="issues">';
      report.issues.forEach(function (issue) {
        html += '<div class="issue">';
        html += '<span class="sev ' + esc(issue.severity) + '">' + esc(issue.severity) + '</span>';
        html += '<div class="issue-body">';
        html += '<div class="code">' + esc(issue.code) + ' · ' + esc(CATEGORY_LABEL[issue.category] || issue.category) + '</div>';
        html += '<p class="msg">' + esc(issue.message) + '</p>';
        html += '<p class="fix">' + esc(issue.fix) + '</p>';
        if (issue.pages && issue.pages.length) {
          var shown = issue.pages.slice(0, 2).map(function (p) { return p.replace(/^https?:\/\/[^/]+/, '') || '/'; }).join(', ');
          var rest = issue.pages.length - Math.min(2, issue.pages.length);
          html += '<div class="pages">' + esc(shown) + (rest > 0 ? ' +' + rest + ' more' : '') + '</div>';
        }
        html += '</div></div>';
      });
      html += '</div>';
    }

    html += '<div class="result-actions">';
    html += '<button type="button" id="dl-json">Download report.json</button>';
    html += '<button type="button" id="dl-md">Download report.md</button>';
    html += '<button type="button" id="copy-text">Copy CLI output</button>';
    html += '<a href="https://github.com/sv1ffff/seoforge#readme">How to fix these</a>';
    html += '</div>';

    resultEl.innerHTML = html;
    resultEl.hidden = false;

    document.getElementById('dl-json').addEventListener('click', function () {
      download(host(report.site.url) + '-seo-report.json', JSON.stringify(report, null, 2), 'application/json');
    });
    document.getElementById('dl-md').addEventListener('click', function () {
      download(host(report.site.url) + '-seo-report.md', window.seoforge.auditToMarkdown(report), 'text/markdown');
    });
    document.getElementById('copy-text').addEventListener('click', function () {
      copy(window.seoforge.formatAudit(report), this);
    });
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function copy(text, btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = 'Copied';
      setTimeout(function () { btn.textContent = old; }, 1400);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {});
    }
  }

  function run(raw) {
    var url = normalize(raw);
    if (!url) {
      setStatus('That does not look like a URL. Try example.com or https://example.com', true);
      return;
    }
    if (!window.seoforge || !window.seoforge.auditSite) {
      setStatus('The audit bundle did not load. Reload the page.', true);
      return;
    }

    input.value = url;
    resultEl.hidden = true;
    resultEl.innerHTML = '';
    runBtn.disabled = true;
    fetched = 0;
    setStatus('Fetching ' + url + '…');

    var started = Date.now();
    window.seoforge.auditSite(url, {
      maxPages: 5,
      maxDepth: 2,
      concurrency: 3,
      timeoutMs: 15000,
      siteFiles: true,
      respectRobots: true,
      followLinks: true,
      fetch: proxyFetch,
    }).then(function (report) {
      if (report.stats.crawled === 0) {
        setStatus('Nothing could be fetched from ' + url + '. The site may be down, or it may block requests.', true);
        return;
      }
      setStatus('Audited ' + report.stats.crawled + ' page' + (report.stats.crawled === 1 ? '' : 's') + ' in ' + ((Date.now() - started) / 1000).toFixed(1) + 's');
      render(report);
    }).catch(function (err) {
      setStatus('The audit failed: ' + (err && err.message ? err.message : String(err)), true);
    }).then(function () {
      runBtn.disabled = false;
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    run(input.value);
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-url]'), function (btn) {
    btn.addEventListener('click', function () {
      input.value = btn.getAttribute('data-url');
      run(input.value);
      document.getElementById('audit').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  var copyBtn = document.querySelector('.copy-cmd');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      copy(copyBtn.getAttribute('data-copy'), copyBtn);
      copyBtn.classList.add('copied');
      setTimeout(function () { copyBtn.classList.remove('copied'); }, 1400);
    });
  }

  // Prompt cards: copy the text of the block the button points at.
  document.addEventListener('click', function (event) {
    var btn = event.target && event.target.closest ? event.target.closest('[data-copy-target]') : null;
    if (!btn) return;
    var source = document.querySelector(btn.getAttribute('data-copy-target'));
    if (!source) return;
    copy(source.textContent || '', btn);
    btn.classList.add('copied');
    setTimeout(function () { btn.classList.remove('copied'); }, 1400);
  });

  // A link like /?url=example.com runs the audit straight away.
  var preset = new URLSearchParams(location.search).get('url');
  if (preset) run(preset);
})();

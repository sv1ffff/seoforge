// Fetches a URL for the browser-side audit. Browsers refuse to read a
// cross-origin response, so the audit asks this endpoint instead. It returns
// the upstream body with the upstream status, and nothing else.

const MAX_BYTES = 700_000;
const TIMEOUT_MS = 12_000;
const USER_AGENT = 'seoforge-demo/0.1 (+https://seoforge.saiff.cyou)';

function blockedHost(hostname) {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) return true;
  if (host === '::1' || host === '0:0:0:0:0:0:0:1') return true;
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 192 && b === 168) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

async function readCapped(response, limit) {
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (total < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.byteLength;
  }
  if (total > limit) {
    try { await reader.cancel(); } catch (err) { /* already closed */ }
  }
  const bytes = new Uint8Array(Math.min(total, limit));
  let offset = 0;
  for (const chunk of chunks) {
    if (offset >= bytes.length) break;
    const take = Math.min(chunk.byteLength, bytes.length - offset);
    bytes.set(chunk.subarray(0, take), offset);
    offset += take;
  }
  return new TextDecoder('utf-8').decode(bytes);
}

function fail(message, status) {
  return new Response(message, {
    status,
    headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' },
  });
}

export async function onRequestGet(context) {
  const requestUrl = new URL(context.request.url);
  const raw = requestUrl.searchParams.get('url');
  if (!raw) return fail('Missing url parameter.', 400);

  let target;
  try {
    target = new URL(raw);
  } catch (err) {
    return fail('That is not a valid URL.', 400);
  }

  if (target.protocol !== 'http:' && target.protocol !== 'https:') return fail('Only http and https are supported.', 400);
  if (target.port && target.port !== '80' && target.port !== '443') return fail('Only ports 80 and 443 are supported.', 400);
  if (blockedHost(target.hostname)) return fail('That host is not reachable from here.', 400);

  let response;
  try {
    response = await fetch(target.toString(), {
      redirect: 'follow',
      headers: {
        'user-agent': USER_AGENT,
        accept: 'text/html,application/xhtml+xml,application/xml,text/plain,*/*',
        'accept-language': 'en',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    return fail('Could not reach ' + target.host + '.', 502);
  }

  let body;
  try {
    body = await readCapped(response, MAX_BYTES);
  } catch (err) {
    return fail('The response could not be read.', 502);
  }

  const status = response.status >= 200 && response.status !== 204 && response.status !== 304 ? response.status : 200;
  const type = response.headers.get('content-type') || 'text/html; charset=utf-8';

  return new Response(body, {
    status,
    headers: {
      'content-type': type,
      'x-upstream-status': String(response.status),
      'x-final-url': response.url || target.toString(),
      'cache-control': 'no-store',
      'access-control-allow-origin': '*',
    },
  });
}

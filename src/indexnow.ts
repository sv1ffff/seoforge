export const INDEXNOW_ENDPOINT = 'https://api.indexnow.org/indexnow';

export interface IndexNowOptions {
  /** The key you host at /<key>.txt. 8 to 128 characters, hex recommended. */
  key: string;
  /** URLs that changed. Absolute, same host. */
  urls: string[];
  /** Host to submit for. Defaults to the host of the first URL. */
  host?: string;
  /** Where the key file lives. Defaults to `https://<host>/<key>.txt`. */
  keyLocation?: string;
  /** Override the endpoint, for a proxy or a test. */
  endpoint?: string;
  /** Replace the global fetch, for tests. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

interface IndexNowBase {
  status: number;
  submitted: number;
  endpoint: string;
  host: string;
}

export type IndexNowResult =
  | (IndexNowBase & { ok: true })
  | (IndexNowBase & { ok: false; error: string });

const KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;

/** IndexNow accepts 8 to 128 characters: letters, digits and dashes. */
export function isValidIndexNowKey(key: string): boolean {
  return KEY_PATTERN.test(key.trim());
}

/**
 * The file you host at the root of the site so the endpoint can confirm the key
 * belongs to you. Write `body` to `path`.
 *
 * ```ts
 * const { path, body } = indexNowKeyFile(key); // '/1a2b3c4d.txt', '1a2b3c4d'
 * ```
 */
export function indexNowKeyFile(key: string): { path: string; body: string } {
  const trimmed = key.trim();
  return { path: `/${trimmed}.txt`, body: trimmed };
}

/**
 * Tells IndexNow, and through it Bing, Yandex, Seznam and Naver, that pages
 * changed, so they fetch them in minutes instead of waiting for a crawl.
 *
 * ```ts
 * const result = await submitIndexNow({ key, urls: changedUrls });
 * ```
 */
export async function submitIndexNow(options: IndexNowOptions): Promise<IndexNowResult> {
  const endpoint = options.endpoint ?? INDEXNOW_ENDPOINT;
  const urls = options.urls.map((url) => url.trim()).filter(Boolean);
  const host = options.host ?? (urls[0] ? new URL(urls[0]).host : '');
  const keyLocation = options.keyLocation ?? `https://${host}/${options.key.trim()}.txt`;

  const refuse = (error: string, status = 0): IndexNowResult => ({ ok: false, status, submitted: 0, endpoint, host, error });

  if (!isValidIndexNowKey(options.key)) {
    return refuse('The key must be 8 to 128 characters: letters, digits or dashes.');
  }
  if (!host) {
    return refuse('No host: pass at least one absolute URL or set host.');
  }
  if (urls.length === 0) {
    return refuse('No URLs to submit.');
  }

  const doFetch = options.fetch ?? globalThis.fetch;
  const response = await doFetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host, key: options.key.trim(), keyLocation, urlList: urls }),
    signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
  });

  if (response.status >= 200 && response.status < 300) {
    return { ok: true, status: response.status, submitted: urls.length, endpoint, host };
  }

  const detail = await response.text().catch(() => '');
  return {
    ok: false,
    status: response.status,
    submitted: 0,
    endpoint,
    host,
    error: detail.trim() || `IndexNow answered ${response.status}.`,
  };
}

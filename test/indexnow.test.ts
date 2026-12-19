import { describe, expect, it } from 'vitest';
import { INDEXNOW_ENDPOINT, indexNowKeyFile, isValidIndexNowKey, submitIndexNow } from '../src/index.js';

const key = 'a1b2c3d4e5f60718';
const urls = ['https://harborlane.example/shop', 'https://harborlane.example/pricing'];

function stub(status = 200, body = ''): { calls: Array<{ url: string; init?: RequestInit }>; fetch: typeof fetch } {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const fetchStub = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), ...(init ? { init } : {}) });
    return new Response(body, { status });
  }) as typeof fetch;
  return { calls, fetch: fetchStub };
}

describe('indexNowKeyFile and isValidIndexNowKey', () => {
  it('writes the key file at the root', () => {
    expect(indexNowKeyFile(key)).toEqual({ path: `/${key}.txt`, body: key });
  });

  it('accepts a normal key and rejects the rest', () => {
    expect(isValidIndexNowKey(key)).toBe(true);
    expect(isValidIndexNowKey('  abcdefgh  ')).toBe(true);
    expect(isValidIndexNowKey('short')).toBe(false);
    expect(isValidIndexNowKey('has spaces in it')).toBe(false);
    expect(isValidIndexNowKey('a'.repeat(129))).toBe(false);
  });
});

describe('submitIndexNow', () => {
  it('posts the urls the protocol expects', async () => {
    const { calls, fetch } = stub(200);
    const result = await submitIndexNow({ key, urls, fetch });

    expect(result).toEqual({ ok: true, status: 200, submitted: 2, endpoint: INDEXNOW_ENDPOINT, host: 'harborlane.example' });
    const body = JSON.parse(String(calls[0]?.init?.body));
    expect(body).toEqual({
      host: 'harborlane.example',
      key,
      keyLocation: `https://harborlane.example/${key}.txt`,
      urlList: urls,
    });
    expect(calls[0]?.init?.method).toBe('POST');
  });

  it('takes a host, a key location and an endpoint', async () => {
    const { calls, fetch } = stub(202);
    const result = await submitIndexNow({
      key,
      urls,
      host: 'harborlane.example',
      keyLocation: `https://harborlane.example/keys/${key}.txt`,
      endpoint: 'https://indexnow.example/submit',
      fetch,
    });
    expect(result.ok).toBe(true);
    expect(result.status).toBe(202);
    expect(calls[0]?.url).toBe('https://indexnow.example/submit');
    expect(JSON.parse(String(calls[0]?.init?.body)).keyLocation).toContain('/keys/');
  });

  it('reports what the endpoint said when it refuses', async () => {
    const { fetch } = stub(403, 'UserForbidden: key file not found');
    const result = await submitIndexNow({ key, urls, fetch });
    expect(result.ok).toBe(false);
    expect(result.status).toBe(403);
    expect(result.ok === false && result.error).toContain('key file not found');
    expect(result.submitted).toBe(0);
  });

  it('falls back to a status message when the body is empty', async () => {
    const { fetch } = stub(422, '   ');
    const result = await submitIndexNow({ key, urls, fetch });
    expect(result.ok === false && result.error).toBe('IndexNow answered 422.');
  });

  it('survives an endpoint whose body cannot be read', async () => {
    const failing = (async () => ({ status: 400, text: () => Promise.reject(new Error('stream closed')) })) as unknown as typeof fetch;
    const result = await submitIndexNow({ key, urls, fetch: failing });
    expect(result.ok === false && result.error).toBe('IndexNow answered 400.');
  });

  it('refuses a bad key before it calls anything', async () => {
    const { calls, fetch } = stub();
    const result = await submitIndexNow({ key: 'nope', urls, fetch });
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.error).toContain('8 to 128');
    expect(calls).toHaveLength(0);
  });

  it('refuses when there is nothing to submit', async () => {
    const { fetch } = stub();
    const noHost = await submitIndexNow({ key, urls: [], fetch });
    expect(noHost.ok === false && noHost.error).toContain('No host');
    const noUrls = await submitIndexNow({ key, urls: ['   '], host: 'harborlane.example', fetch });
    expect(noUrls.ok === false && noUrls.error).toContain('No URLs');
  });

  it('drops blank urls and trims the key', async () => {
    const { calls, fetch } = stub(200);
    const result = await submitIndexNow({ key: ` ${key} `, urls: ['https://harborlane.example/a', '  '], fetch });
    expect(result.submitted).toBe(1);
    expect(JSON.parse(String(calls[0]?.init?.body)).key).toBe(key);
  });
});

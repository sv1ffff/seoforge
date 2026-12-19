import { describe, expect, it } from 'vitest';
import { runCli, type CliIo } from '../src/cli.js';

function collector(): CliIo & { out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, stdout: (line) => out.push(line), stderr: (line) => err.push(line) };
}

const key = 'a1b2c3d4e5f60718';

describe('indexnow command', () => {
  it('prints the key file and submits the urls', async () => {
    const io = collector();
    const bodies: string[] = [];
    const code = await runCli(['indexnow', 'https://harborlane.example/a', 'https://harborlane.example/b', '--key', key], io, {
      fetch: (async (_input: string | URL | Request, init?: RequestInit) => {
        bodies.push(String(init?.body));
        return new Response('', { status: 200 });
      }) as typeof fetch,
    });

    expect(code).toBe(0);
    expect(io.out[0]).toContain(`/${key}.txt`);
    expect(io.out.join('\n')).toContain('submitted 2 URL(s)');
    expect(JSON.parse(bodies[0]!).urlList).toHaveLength(2);
  });

  it('rejects a key that is not usable', async () => {
    const io = collector();
    expect(await runCli(['indexnow', 'https://a.example', '--key', 'short'], io)).toBe(2);
    expect(io.err.join('\n')).toContain('8 to 128');

    const missing = collector();
    expect(await runCli(['indexnow', 'https://a.example'], missing)).toBe(2);
    expect(missing.err.join('\n')).toContain('8 to 128');
  });

  it('needs at least one url', async () => {
    const io = collector();
    expect(await runCli(['indexnow', '--key', key], io)).toBe(2);
    expect(io.err.join('\n')).toContain('at least one URL');
  });

  it('can be a dry run', async () => {
    const io = collector();
    const code = await runCli(['indexnow', 'https://a.example/x', '--key', key, '--dry-run'], io, {
      fetch: (async () => {
        throw new Error('should not be called');
      }) as typeof fetch,
    });
    expect(code).toBe(0);
    expect(io.out.join('\n')).toContain('would submit 1 URL(s)');
  });

  it('passes a key location, a host and an endpoint through', async () => {
    const io = collector();
    let called = '';
    const code = await runCli(
      ['indexnow', 'https://harborlane.example/a', '--key', key, '--key-location', `https://harborlane.example/k/${key}.txt`, '--host', 'harborlane.example', '--endpoint', 'https://indexnow.example/go'],
      io,
      {
        fetch: (async (input: string | URL | Request) => {
          called = String(input);
          return new Response('', { status: 200 });
        }) as typeof fetch,
      },
    );
    expect(code).toBe(0);
    expect(called).toBe('https://indexnow.example/go');
  });

  it('submits without a fetch override', async () => {
    const io = collector();
    const original = globalThis.fetch;
    globalThis.fetch = (async () => new Response('', { status: 200 })) as typeof fetch;
    try {
      expect(await runCli(['indexnow', 'https://harborlane.example/a', '--key', key], io)).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });

  it('names the endpoint in a dry run', async () => {
    const io = collector();
    const code = await runCli(['indexnow', 'https://a.example/x', '--key', key, '--dry-run', '--endpoint', 'https://indexnow.example/go'], io);
    expect(code).toBe(0);
    expect(io.out.join('\n')).toContain('https://indexnow.example/go');
  });

  it('reports a refusal', async () => {
    const io = collector();
    const code = await runCli(['indexnow', 'https://harborlane.example/a', '--key', key], io, {
      fetch: (async () => new Response('UserForbidden', { status: 403 })) as typeof fetch,
    });
    expect(code).toBe(1);
    expect(io.err.join('\n')).toContain('UserForbidden');
  });

  it('says so when the endpoint gives no detail', async () => {
    const io = collector();
    const code = await runCli(['indexnow', 'https://harborlane.example/a', '--key', key], io, {
      fetch: (async () => new Response('', { status: 500 })) as typeof fetch,
    });
    expect(code).toBe(1);
    expect(io.err.join('\n')).toContain('IndexNow answered 500');
  });
});

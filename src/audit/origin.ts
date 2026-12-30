import type { OriginProfile } from './types.js';

/** Hostnames that only ever resolve on the machine running the site. */
const LOOPBACK_HOSTS = new Set(['localhost', '0.0.0.0', '::1']);

/** Names reserved for local use or for documentation, never for a public site. */
const LOCAL_SUFFIXES = ['.localhost', '.local', '.test', '.invalid', '.example'];

/** IPv4 ranges that are not routed on the public internet. */
const PRIVATE_IPV4 = [/^127\./, /^10\./, /^192\.168\./, /^169\.254\./];

/** The strict profile: the real, public, https origin. */
export const PRODUCTION: OriginProfile = { kind: 'production', pathOnly: false };

/**
 * Whether a hostname is reachable only from the machine or the private network
 * it runs on: loopback, a private or link-local address, or a reserved name.
 * An audit of one of these is an audit of a development server.
 */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (LOOPBACK_HOSTS.has(host)) return true;
  if (LOCAL_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (PRIVATE_IPV4.some((pattern) => pattern.test(host))) return true;
  // 172.16.0.0/12, the one private range that does not start at a whole octet.
  const second = /^172\.(\d{1,3})\./.exec(host);
  if (second && Number(second[1]) >= 16 && Number(second[1]) <= 31) return true;
  // fc00::/7 unique local, fe80::/10 link local.
  return /^f[cd][0-9a-f]{2}:/.test(host) || /^fe[89ab][0-9a-f]:/.test(host);
}

/**
 * What the audit is looking at, and how strictly absolute URLs can be judged.
 *
 * A canonical, an hreflang entry or a sitemap entry that points at the
 * production domain is correct on a dev server: it is the same page, served
 * from a different origin. Comparing the origins there reports the one thing
 * the site is doing right as a fault, which makes the tool useless exactly when
 * people run it. So on a local or plain-HTTP origin those checks compare the
 * path, and the report says so. A production origin is judged strictly.
 */
export function describeOrigin(input: string | URL): OriginProfile {
  const url = typeof input === 'string' ? new URL(input) : input;
  if (isLocalHost(url.hostname)) {
    return {
      kind: 'local',
      pathOnly: true,
      note: `${url.host} is a local address, so absolute URLs were compared on the path only: a canonical, hreflang entry or sitemap entry that points at the production domain is correct there. HTTPS was not scored either.`,
    };
  }
  if (url.protocol === 'http:') {
    return {
      kind: 'http',
      pathOnly: true,
      note: `${url.host} answers over plain HTTP, so absolute URLs were compared on the path only: a canonical that upgrades the same host to https is not reported as pointing elsewhere. The plain-HTTP finding itself still stands.`,
    };
  }
  return PRODUCTION;
}

/**
 * A URL reduced to the parts an absolute-URL check should compare: the path and
 * the query on a development origin, the whole URL on a production one. A value
 * that does not parse is returned as it came, so a stray entry in a sitemap is
 * compared literally instead of throwing.
 */
export function comparableUrl(url: string, pathOnly: boolean): string {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.replace(/\/+$/, '') || '/';
    return pathOnly ? `${path}${parsed.search}` : `${parsed.origin}${path}${parsed.search}`;
  } catch {
    return url;
  }
}

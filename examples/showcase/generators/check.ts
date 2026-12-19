import { auditSite } from '../../../src/audit/index.js';
import { formatAudit } from '../../../src/audit/report.js';

const target = process.argv[2] ?? 'https://seoforge.saiff.cyou';
const rewrite = process.argv[3];

const proxied: typeof fetch = (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const mapped = rewrite ? url.replace(/https:\/\/seoforge\.saiff\.cyou/g, rewrite) : url;
  return fetch(mapped, init);
};

const report = await auditSite(target, { maxPages: 5, fetch: proxied });
console.log(formatAudit(report));

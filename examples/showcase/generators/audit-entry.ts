import { auditSite } from '../../../src/audit/index.js';
import { formatAudit, auditToMarkdown } from '../../../src/audit/report.js';
import { AUDIT_CATEGORIES, CATEGORY_MAX } from '../../../src/audit/types.js';

(window as unknown as Record<string, unknown>).seoforge = { auditSite, formatAudit, auditToMarkdown, AUDIT_CATEGORIES, CATEGORY_MAX };

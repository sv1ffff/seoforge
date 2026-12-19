import type { AuditCategory, AuditIssue, PageAudit } from './audit/types.js';
import type { IssueSeverity } from './types.js';

export interface PluginRuleContext {
  page: PageAudit;
  /** The HTML, when the rule runs from lintHtml. */
  html?: string;
}

export interface PluginRuleResult {
  message: string;
  fix?: string;
  /** Pages the finding applies to. Defaults to the page being checked. */
  pages?: string[];
}

export interface PluginRule {
  /** The code your rule reports. Prefix it with your plugin name to stay unique. */
  code: string;
  category: AuditCategory;
  severity: IssueSeverity;
  /** What to do about it, used in the report. */
  fix: string;
  /** Return a result to report a finding, or undefined when the page is fine. */
  check: (context: PluginRuleContext) => PluginRuleResult | undefined;
}

export interface SeoPlugin {
  name: string;
  rules: PluginRule[];
}

/** Names a plugin so a typo in a rule is caught before it runs. */
export function definePlugin(plugin: SeoPlugin): SeoPlugin {
  if (!plugin.name.trim()) throw new Error('seoforge: a plugin needs a name.');
  for (const rule of plugin.rules) {
    if (!rule.code.trim()) throw new Error(`seoforge: a rule in ${plugin.name} has no code.`);
    if (!rule.fix.trim()) throw new Error(`seoforge: ${rule.code} has no fix text.`);
  }
  return plugin;
}

/** Runs every plugin rule over one page and returns the issues they found. */
export function runPlugins(plugins: SeoPlugin[] | undefined, context: PluginRuleContext): AuditIssue[] {
  if (!plugins || plugins.length === 0) return [];

  const issues: AuditIssue[] = [];
  for (const plugin of plugins) {
    for (const rule of plugin.rules) {
      const result = rule.check(context);
      if (!result) continue;
      const pages = result.pages ?? [context.page.url];
      issues.push({
        code: rule.code,
        category: rule.category,
        severity: rule.severity,
        message: result.message,
        fix: result.fix ?? rule.fix,
        pages,
        count: pages.length,
      });
    }
  }
  return issues;
}

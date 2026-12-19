export interface RobotsRule {
  allow: boolean;
  pattern: string;
}

export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay?: number;
}

export interface RobotsFile {
  groups: RobotsGroup[];
  sitemaps: string[];
}

function toRegex(pattern: string): RegExp {
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const escaped = body.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}${anchored ? '$' : ''}`);
}

/** Parses robots.txt into groups of rules. Unknown directives are ignored. */
export function parseRobots(text: string): RobotsFile {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | undefined;
  let expectingAgents = false;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === 'user-agent') {
      // A user-agent line after rules starts a new group.
      if (!current || !expectingAgents) {
        current = { agents: [], rules: [] };
        groups.push(current);
        expectingAgents = true;
      }
      current.agents.push(value);
      continue;
    }

    if (key === 'sitemap') {
      if (value) sitemaps.push(value);
      continue;
    }

    if (!current) continue;
    expectingAgents = false;

    if (key === 'allow' || key === 'disallow') {
      if (value) current.rules.push({ allow: key === 'allow', pattern: value });
      continue;
    }
    if (key === 'crawl-delay') {
      const delay = Number.parseFloat(value);
      if (Number.isFinite(delay)) current.crawlDelay = delay;
    }
  }

  return { groups, sitemaps };
}

function agentMatches(token: string, userAgent: string): boolean {
  const name = token.trim().toLowerCase();
  if (!name) return false;
  if (name === '*') return true;
  return userAgent.toLowerCase().includes(name);
}

/**
 * Picks the group that applies to a user agent. The longest matching token
 * wins, which is how the major crawlers behave, with `*` as the fallback.
 */
export function groupFor(robots: RobotsFile, userAgent: string): RobotsGroup | undefined {
  let best: RobotsGroup | undefined;
  let bestLength = -1;

  for (const group of robots.groups) {
    for (const agent of group.agents) {
      if (!agentMatches(agent, userAgent)) continue;
      const length = agent.trim() === '*' ? 0 : agent.trim().length;
      if (length > bestLength) {
        best = group;
        bestLength = length;
      }
    }
  }

  return best;
}

/**
 * Whether a path is allowed. The longest matching rule wins, and a tie goes to
 * Allow, per the robots.txt specification.
 */
export function robotsAllows(robots: RobotsFile, userAgent: string, path: string): boolean {
  const group = groupFor(robots, userAgent);
  if (!group || group.rules.length === 0) return true;

  let best: RobotsRule | undefined;
  let bestLength = -1;

  for (const rule of group.rules) {
    if (!toRegex(rule.pattern).test(path)) continue;
    const length = rule.pattern.length;
    if (length > bestLength || (length === bestLength && rule.allow && best && !best.allow)) {
      best = rule;
      bestLength = length;
    }
  }

  return best ? best.allow : true;
}

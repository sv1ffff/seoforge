// Runs inside the composite action. Calls the CLI, reads the JSON report, and
// writes the score to the job summary and to the action outputs.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.INPUT_URL;
const minScore = process.env.INPUT_MIN_SCORE || '80';
const maxPages = process.env.INPUT_MAX_PAGES || '50';
const version = process.env.INPUT_VERSION || 'latest';
const reportDir = process.env.INPUT_REPORT || 'seo-report';

if (!url) {
  console.error('seoforge: the url input is required.');
  process.exit(2);
}

mkdirSync(reportDir, { recursive: true });
const jsonPath = join(reportDir, 'report.json');
const markdownPath = join(reportDir, 'report.md');
const htmlPath = join(reportDir, 'report.html');

const command = process.env.SEOFORGE_CMD;
const args = command
  ? [...command.split(' ').filter(Boolean), 'audit', url]
  : ['npx', '--yes', `seoforge@${version}`, 'audit', url];

const result = spawnSync(
  args[0],
  [
    ...args.slice(1),
    '--max-pages',
    maxPages,
    '--json',
    '--markdown',
    markdownPath,
    '--html',
    htmlPath,
    '--quiet',
  ],
  { encoding: 'utf8', shell: process.platform === 'win32' },
);

if (result.error) {
  console.error(`seoforge: could not start the CLI (${result.error.message}).`);
  process.exit(2);
}

const output = result.stdout ?? '';
const start = output.indexOf('{');
if (start === -1) {
  console.error(result.stderr || output || 'seoforge: the CLI printed no report.');
  process.exit(result.status ?? 2);
}

let report;
try {
  report = JSON.parse(output.slice(start));
} catch {
  console.error('seoforge: the CLI report was not valid JSON.');
  process.exit(2);
}

writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

const score = report.score?.total ?? 0;
const grade = report.score?.grade ?? 'F';
const issues = report.issues ?? [];
const errors = issues.filter((issue) => issue.severity === 'error').length;
const warnings = issues.filter((issue) => issue.severity === 'warning').length;

const summary = [
  `## seoforge audit: ${url}`,
  '',
  `**${score}/100 (${grade})** · ${report.stats?.crawled ?? 0} pages crawled · ${errors} errors · ${warnings} warnings`,
  '',
  ...issues.slice(0, 10).map((issue) => `- **${issue.severity}** \`${issue.code}\`: ${issue.message}`),
  '',
  `Reports: \`${markdownPath}\`, \`${htmlPath}\``,
].join('\n');

console.log(summary);
if (process.env.GITHUB_STEP_SUMMARY) {
  writeFileSync(process.env.GITHUB_STEP_SUMMARY, `${summary}\n`, { flag: 'a' });
}
if (process.env.GITHUB_OUTPUT) {
  writeFileSync(process.env.GITHUB_OUTPUT, `score=${score}\ngrade=${grade}\n`, { flag: 'a' });
}

if (Number(score) < Number(minScore)) {
  console.error(`seoforge: score ${score} is below the minimum of ${minScore}.`);
  process.exit(1);
}

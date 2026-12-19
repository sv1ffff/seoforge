#!/usr/bin/env node
// Prints the CHANGELOG section for one version, for a GitHub release body.
//
//   node scripts/release-notes.mjs 0.6.0
//
// Falls back to a one-line note when the section is missing, so a release is
// never created with an empty body.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The body of the `## <version>` section, without the heading itself. */
export function notesFor(version, changelog) {
  const lines = changelog.split('\n');
  const heading = `## ${version}`;
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return '';

  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^##\s+\S/.test(line));
  const body = (end === -1 ? rest : rest.slice(0, end)).join('\n').trim();
  return body;
}

export function releaseNotes(version, changelog) {
  const body = notesFor(version, changelog);
  return body === '' ? `seoforge ${version}. See CHANGELOG.md for the details.` : body;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = process.argv[2] ?? JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const changelog = readFileSync(join(root, 'CHANGELOG.md'), 'utf8');
  process.stdout.write(`${releaseNotes(version, changelog)}\n`);
}

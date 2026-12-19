import { chmod, readFile, writeFile } from 'node:fs/promises';

const SHEBANG = '#!/usr/bin/env node\n';

for (const file of ['dist/bin.js', 'dist/bin.cjs']) {
  try {
    const contents = await readFile(file, 'utf8');
    if (!contents.startsWith('#!')) await writeFile(file, SHEBANG + contents, 'utf8');
    await chmod(file, 0o755);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

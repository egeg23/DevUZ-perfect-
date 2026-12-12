import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

// Do not let the npm shell expand **: without globstar it silently skips
// root tests as soon as a nested test directory exists.
function discover(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return discover(path);
    return entry.isFile() && entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

const files = discover('tests').sort();
if (files.length === 0) throw new Error('No TypeScript test files discovered');
console.log(`Discovered ${files.length} TypeScript test files (root and nested)`);
const result = spawnSync(process.execPath, [
  '--import', './tests/alias-hook.mjs', '--import', './tests/tsx-hook.mjs',
  '--test', ...files,
], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;

import { readdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const excluded = new Set(['image-processor.test.mjs', 'rpc-bindings.test.mjs']);
const files = (await readdir(path.join(root, 'tests')))
  .filter((name) => name.endsWith('.test.mjs') && !excluded.has(name))
  .sort()
  .map((name) => path.join('tests', name));
console.log(`Source-only test mode: ${files.length} files; external-dependency tests deferred: ${[...excluded].join(', ')}.`);
const child = spawn(process.execPath, ['--experimental-strip-types', '--test', ...files], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
child.once('error', (error) => {
  console.error(`Could not start source-only tests: ${error.message}`);
  process.exit(2);
});
child.once('exit', (code, signal) => {
  if (signal) console.error(`Source-only tests stopped by ${signal}.`);
  process.exitCode = code ?? 1;
});

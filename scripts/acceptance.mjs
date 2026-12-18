import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceOnly = process.argv.includes('--source-only');
const strict = process.argv.includes('--strict');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const steps = sourceOnly ? [
  ['Source-only regression tests (dependency-bound suites deferred)', ['run', 'test:source']],
  ['Release and migration source verification', ['run', 'verify:release', ...(strict ? ['--', '--strict'] : [])]],
  ['Deployment preflight', ['run', 'preflight', ...(strict ? ['--', '--strict'] : [])]],
  ['TypeScript and TSX syntax scan', ['run', 'scan:syntax']],
] : [
  ['Local dependency and lockfile integrity', ['run', 'verify:dependencies']],
  ['Unit and regression tests', ['run', 'test']],
  ['Release and migration source verification', ['run', 'verify:release', ...(strict ? ['--', '--strict'] : [])]],
  ['Deployment preflight', ['run', 'preflight', ...(strict ? ['--', '--strict'] : [])]],
  ['TypeScript and TSX syntax scan', ['run', 'scan:syntax']],
  ['Semantic TypeScript check', ['run', 'typecheck']],
  ['Next.js production build', ['run', 'build']],
];

for (let index = 0; index < steps.length; index += 1) {
  const [label, args] = steps[index];
  process.stdout.write(`\n[${index + 1}/${steps.length}] ${label}\n`);
  const result = await new Promise((resolve, reject) => {
    const child = spawn(npm, args, { cwd: root, stdio: 'inherit', env: process.env, shell: process.platform === 'win32' });
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code: code ?? 1, signal }));
  });
  if (result.code !== 0) {
    console.error(`Acceptance stopped at: ${label} (exit=${result.code}${result.signal ? `, signal=${result.signal}` : ''}).`);
    process.exit(result.code);
  }
}
console.log(`\nApplication acceptance: PASS (${sourceOnly ? 'source-only; image processing and RPC AST suites plus build gates deferred' : 'all application gates passed'}${strict ? '; strict lockfile gates enabled' : ''}).`);

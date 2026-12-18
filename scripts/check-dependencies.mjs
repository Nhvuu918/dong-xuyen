import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { inspectDependencyContract } from '../lib/dependency-contract.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const pkg = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
let lock;
try {
  lock = JSON.parse(await readFile(path.join(root, 'package-lock.json'), 'utf8'));
} catch (error) {
  console.error(`Dependency gate: cannot read package-lock.json (${error.message}).`);
  process.exit(2);
}

const result = inspectDependencyContract(pkg, lock, (name) => require.resolve(name.startsWith('@types/') ? name + '/package.json' : name, { paths: [root] }), root);
console.log(`Dependency gate: ${result.ok ? 'PASS' : 'BLOCKED'} (${result.checked} declared packages checked).`);
for (const error of result.errors) console.error(`ERROR: ${error}`);
if (result.missing.length) {
  console.error('Packages not resolvable from this project node_modules:');
  for (const name of result.missing) console.error(`- ${name}`);
  console.error('Run npm ci with access to the configured npm registry, then rerun acceptance.');
}
if (!result.ok) process.exitCode = 2;

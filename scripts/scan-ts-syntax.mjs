import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let ts;
try {
  ts = require('typescript');
} catch {
  console.error('TypeScript is not installed. Run npm ci before scanning source syntax.');
  process.exit(2);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const files = [];
async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.next' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full);
    else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
  }
}
for (const directory of ['app', 'components', 'lib']) await walk(path.join(root, directory));
for (const name of ['middleware.ts', 'next.config.ts']) {
  const full = path.join(root, name);
  try { await readFile(full); files.push(full); } catch { /* optional root entry */ }
}
files.sort();
const diagnostics = [];
for (const file of files) {
  const source = await readFile(file, 'utf8');
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const parsed = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  for (const d of parsed.parseDiagnostics) diagnostics.push({ file: path.relative(root, file), message: ts.flattenDiagnosticMessageText(d.messageText, '\n'), start: d.start ?? 0 });
}
console.log(`TypeScript syntax scan: ${files.length} files, ${diagnostics.length} parse errors`);
for (const d of diagnostics) console.error(`${d.file}:${d.start}: ${d.message}`);
if (diagnostics.length) process.exitCode = 1;

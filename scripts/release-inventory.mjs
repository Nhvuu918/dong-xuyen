import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SQL_ACCEPTANCE_FILES } from './run-sql-acceptance.mjs';

const sums = 'SHA256SUMS.txt';
const manifestName = 'RELEASE_MANIFEST.json';
const generated = /(^|\/)(node_modules|\.next|\.cache|\.npm|\.temp|\.branches|coverage|dist|out|build|tmp|temp|test-results|playwright-report)(\/|$)|\.(tsbuildinfo|log|tmp|bak|zip|tgz)$|(^|\/)next-env\.d\.ts$/i;
const sensitive = /(^|\/)(\.env[^/]*|\.npmrc|\.netrc|id_rsa|id_ed25519|credentials\.json)$|\.(pem|key|p12|pfx)$/i;
const credential = /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----|\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[a-zA-Z0-9_]{50,}|sb_secret_[\w-]{20,}|sbp_[\da-f]{40}|AKIA[A-Z0-9]{16})\b|\beyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{30,}/;

export function validateReleasePath(name) {
  if (/^[\/]|[\\\r\n]|(^|\/)\.\.(\/|$)/.test(name) || generated.test(name) ||
      (name !== '.env.example' && sensitive.test(name))) {
    throw new Error('Unsafe or generated release path. Remove it from the Git index: ' + JSON.stringify(name));
  }
}

export function checksum(name, bytes) {
  if (credential.test(bytes.toString('utf8'))) {
    throw new Error('Possible credential in ' + name + '. Remove it and rotate any exposed credential.');
  }
  return createHash('sha256').update(bytes).digest('hex') + '  ./' + name + '\n';
}

function sameInventory(label, actual, expected) {
  if (JSON.stringify([...actual].sort()) !== JSON.stringify([...expected].sort())) {
    throw new Error(label + ' inventory mismatch. Reconcile the tracked files and release contract.');
  }
}

export async function releaseInventory(root, { version, iteration, level, migrations, write = false }) {
  // Use Git's byte ordering, including hidden configuration. Never enumerate local secrets or caches.
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const files = tracked.filter(name => name !== sums);
  for (const required of [sums, manifestName, 'CHECKPOINT.md', 'package-lock.json']) {
    if (!tracked.includes(required)) throw new Error('Missing tracked release file: ' + required);
  }
  for (const name of tracked) {
    validateReleasePath(name);
    if (!(await lstat(join(root, name))).isFile()) throw new Error('Expected regular release file: ' + name);
  }
  const sql = dir => files.filter(f => f.startsWith('supabase/' + dir + '/') && f.endsWith('.sql'));
  sameInventory('Migration', sql('migrations'), migrations.map(f => 'supabase/migrations/' + f));
  const rollbacks = migrations.filter(f => {
    const n = Number(f.slice(8, 12));
    return n >= 6 && n !== 7;
  }).map(f => 'supabase/rollback/' + f.replace(/\.sql$/, '.rollback.sql'));
  sameInventory('Rollback', sql('rollback'), rollbacks);
  sameInventory('SQL acceptance', sql('tests'), SQL_ACCEPTANCE_FILES.map(f => 'supabase/tests/' + f));
  const manifestPath = join(root, manifestName);
  const original = await readFile(manifestPath, 'utf8');
  const manifest = JSON.parse(original);
  const identity = {
    runtime_version: version, engineering_iteration: iteration, migration_level: level,
    migration: 'supabase/migrations/' + migrations.at(-1), rollback: rollbacks.at(-1),
  };
  const counts = {
    files_excluding_checksum: files.length, migrations: migrations.length,
    rollbacks: rollbacks.length, sql_acceptance_files: SQL_ACCEPTANCE_FILES.length,
  };
  for (const [section, fields] of [[manifest, identity], [manifest.counts, counts]]) {
    for (const [key, value] of Object.entries(fields)) {
      if (!write && section[key] !== value) throw new Error('Manifest drift: ' + key + '. Run npm run release:sync.');
      section[key] = value;
    }
  }
  if (manifest.production_ready !== false && (manifest.production_ready !== true ||
      manifest.hosted_staging_status !== 'PASS' || manifest.hosted_rollback_status !== 'PASS')) {
    throw new Error('Invalid production claim. Require hosted acceptance and rollback evidence.');
  }
  const updated = JSON.stringify(manifest, null, 2) + '\n';
  const lines = [];
  for (const name of files) {
    const bytes = write && name === manifestName ? Buffer.from(updated) : await readFile(join(root, name));
    lines.push(checksum(name, bytes));
  }
  const sumsPath = join(root, sums);
  const expected = lines.join('');
  if (write) {
    if (updated !== original) await writeFile(manifestPath, updated);
    await writeFile(sumsPath, expected);
  } else {
    const actual = await readFile(sumsPath, 'utf8');
    if (actual !== expected) {
      const rows = new Set(actual.split('\n'));
      const changed = files.filter((_, i) => !rows.has(lines[i].trimEnd())).slice(0, 5);
      throw new Error('Checksum drift (' + (changed.join(', ') || 'extra, reordered or malformed entries') + '). Run npm run release:sync.');
    }
  }
  return { counts, manifest };
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { releaseInventory, validateReleasePath, checksum } from '../scripts/release-inventory.mjs';
import { SQL_ACCEPTANCE_FILES } from '../scripts/run-sql-acceptance.mjs';

test('release paths exclude generated files, private configuration and key material', () => {
  for (const file of ['.env', '.env.production', 'app/.env.local', '.npmrc', 'keys/a.pem', 'tmp/db.sql',
    'node_modules/library/index.js', '.next/cache/x', 'supabase/.temp/db', 'trace.log', 'a.tsbuildinfo', '../secret']) {
    assert.throws(() => validateReleasePath(file), /Unsafe or generated/);
  }
  for (const file of ['.env.example', '.github/workflows/quality.yml', '.codex/agents/dx_api.toml']) validateReleasePath(file);
  const token = 'ghp_' + 'x'.repeat(36);
  assert.throws(() => checksum('notes.md', Buffer.from(token)), error =>
    error.message.includes('notes.md') && !error.message.includes(token));
});

const migrations = ['202612170006_demo.sql'];
const options = { version: '1.0', iteration: 62, level: 6, migrations };
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'dx-inventory-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe',
    env: { ...process.env, GIT_INDEX_FILE: join(root, '.git/index') } });
  const put = async (file, data = '') => {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), data);
  };
  const get = file => readFile(join(root, file), 'utf8');
  git('init', '--quiet');
  await put('RELEASE_MANIFEST.json', JSON.stringify({ production_ready: false, counts: {} }));
  for (const name of ['CHECKPOINT.md', '.hidden', 'SHA256SUMS.txt', 'package-lock.json',
    'supabase/migrations/' + migrations[0], 'supabase/rollback/202612170006_demo.rollback.sql',
    ...SQL_ACCEPTANCE_FILES.map(f => 'supabase/tests/' + f)]) await put(name);
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=test@example.invalid', 'commit', '-m', 'Release fixture');
  const sha = git('rev-parse', 'HEAD').toString().trim();
  await put('RELEASE_MANIFEST.json', JSON.stringify({ production_ready: false, counts: {}, integration_commit: sha }));
  await put('.env.local', 'excluded');
  const run = write => releaseInventory(root, { ...options, write });
  await run(true);
  return { root, git, put, get, run };
}

test('sync is deterministic, includes hidden tracked files and detects content and extra rows', async t => {
  const { run, get, put } = await fixture(t);
  const sums = await get('SHA256SUMS.txt');
  assert.match(sums, /^[0-9a-f]{64}  \.\/\.hidden$/m);
  assert.doesNotMatch(sums, /\.env.local|SHA256SUMS.txt/);
  const { counts } = await run(false);
  assert.equal(counts.files_excluding_checksum, sums.trim().split('\n').length);
  await run(true);
  assert.equal(await get('SHA256SUMS.txt'), sums);
  await put('SHA256SUMS.txt', sums + sums);
  await assert.rejects(run(false), /Checksum drift/);
  await put('SHA256SUMS.txt', sums);
  await put('CHECKPOINT.md', 'changed');
  await assert.rejects(run(false), /Checksum drift.*CHECKPOINT/);
});

test('strict inventory blocks stale release identity, unlisted SQL and orphan rollbacks', async t => {
  const { run, get, put, git } = await fixture(t);
  const manifest = JSON.parse(await get('RELEASE_MANIFEST.json'));
  await put('RELEASE_MANIFEST.json', JSON.stringify({ ...manifest, integration_commit: 'a'.repeat(40) }));
  await assert.rejects(run(true), /Unverified manifest commit: integration_commit/);
  await put('RELEASE_MANIFEST.json', JSON.stringify({ ...manifest, migration_level: 5 }));
  await assert.rejects(run(false), /Manifest drift: migration_level/);
  await put('supabase/tests/omitted.sql');
  git('add', 'supabase/tests');
  await assert.rejects(run(true), /SQL acceptance inventory mismatch/);
  await put('supabase/rollback/202612170006_other.rollback.sql');
  git('add', 'supabase/rollback');
  await assert.rejects(run(true), /Rollback inventory mismatch/);
});

test('sync refuses a production claim without hosted rollback evidence', async t => {
  const { get, put, run } = await fixture(t);
  const manifest = JSON.parse(await get('RELEASE_MANIFEST.json'));
  await put('RELEASE_MANIFEST.json', JSON.stringify({ ...manifest, production_ready: true, hosted_staging_status: 'PASS' }));
  await assert.rejects(run(true), /Invalid production claim/);
  await put('RELEASE_MANIFEST.json', JSON.stringify({ ...manifest, production_ready: true,
    hosted_staging_status: 'PASS', hosted_rollback_status: 'PASS' }));
  await assert.rejects(run(true), /Invalid production claim/);
  await put('RELEASE_MANIFEST.json', JSON.stringify({ ...manifest, hosted_rollback_status: 'PASS' }));
  await assert.rejects(run(true), /Missing rollback evidence commit/);
});

test('an extracted source archive is verifiable but cannot regenerate checksums without Git', async t => {
  const { root, put, run } = await fixture(t);
  await rm(join(root, '.git'), { recursive: true });
  await put('node_modules/pkg/package.json');
  await put('.next/cache/file');
  await run(false);
  await assert.rejects(run(true), /Git checkout/);
  await put('unexpected.mjs');
  await assert.rejects(run(false), /Manifest drift: files_excluding_checksum/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { buildPsqlArgs, buildPsqlEnvironment, SQL_ACCEPTANCE_FILES } from '../scripts/run-sql-acceptance.mjs';

const projectRef = 'abcdefghijklmnopqrst';
const databaseUrl = `postgresql://postgres:p%40ss%23word@db.${projectRef}.supabase.co:5432/postgres?sslmode=verify-full`;
const read = (file) => readFile(new URL(file, import.meta.url), 'utf8');

test('SQL runner moves database credentials to libpq environment and removes inherited overrides', () => {
  const env = buildPsqlEnvironment(databaseUrl, projectRef, {
    PATH: '/usr/bin',
    STAGING_DATABASE_URL: databaseUrl,
    STAGING_PROJECT_REF: projectRef,
    PGHOST: 'attacker.invalid',
    PGHOSTADDR: '192.0.2.1',
    PGSSLMODE: 'disable',
    PGOPTIONS: '-c role=service_role',
    PGPASSWORD: 'old-secret',
  });

  assert.equal(env.PGHOST, `db.${projectRef}.supabase.co`);
  assert.equal(env.PGPORT, '5432');
  assert.equal(env.PGUSER, 'postgres');
  assert.equal(env.PGPASSWORD, 'p@ss#word');
  assert.equal(env.PGDATABASE, 'postgres');
  assert.equal(env.PGSSLMODE, 'verify-full');
  assert.equal(env.PGCONNECT_TIMEOUT, '15');
  assert.equal(env.PGAPPNAME, 'dong-xuyen-staging-acceptance');
  for (const key of ['STAGING_DATABASE_URL', 'STAGING_PROJECT_REF', 'PGHOSTADDR', 'PGOPTIONS']) {
    assert.equal(key in env, false, `${key} must not reach psql`);
  }
});

test('SQL runner refuses a connection URL belonging to a different staging project', () => {
  assert.throws(() => buildPsqlEnvironment(databaseUrl, 'ponmlkjihgfedcbaqrst', {}), /does not identify the confirmed STAGING_PROJECT_REF/);
});

test('SQL runner rejects malformed percent-encoded database credentials', () => {
  const malformed = `postgresql://postgres:bad%ZZ@db.${projectRef}.supabase.co:5432/postgres?sslmode=require`;
  assert.throws(() => buildPsqlEnvironment(malformed, projectRef, {}), /malformed encoded credentials/);
});

test('psql arguments contain only the SQL file and safe execution flags, never credentials', () => {
  const args = buildPsqlArgs('/workspace/supabase/tests/actor_matrix.sql');
  assert.deepEqual(args, ['--no-psqlrc', '--no-password', '--set=ON_ERROR_STOP=1', '--file', '/workspace/supabase/tests/actor_matrix.sql']);
  assert.equal(args.some((value) => value.includes('postgresql://') || value.includes('p@ss')), false);
});

test('ordered SQL suite explicitly includes every SQL acceptance file exactly once', async () => {
  const actual = (await readdir(new URL('../supabase/tests/', import.meta.url))).filter((name) => name.endsWith('.sql')).sort();
  assert.deepEqual([...SQL_ACCEPTANCE_FILES].sort(), actual);
  assert.equal(new Set(SQL_ACCEPTANCE_FILES).size, SQL_ACCEPTANCE_FILES.length);
  assert.equal(SQL_ACCEPTANCE_FILES.at(-1), 'release_candidate.sql');
});

test('actor matrix fixtures are unique, rollback-safe and compatible with already provisioned Admin seats', async () => {
  const sql = await read('../supabase/tests/actor_matrix.sql');
  assert.match(sql, /gen_random_uuid\(\)/);
  assert.match(sql, /on conflict\(slot\) do update set user_id=excluded\.user_id/i);
  assert.match(sql, /dx\.test_profile_count_before/);
  assert.doesNotMatch(sql, /insert into public\.dx_profiles/i, 'verified-member trigger already provisions profiles');
  assert.match(sql, /rollback;\s*$/i);
  assert.doesNotMatch(sql, /10000000-0000-4000-8000-/);
});

test('community fixtures are unique, rollback-safe and preserve real Admin seats after rollback', async () => {
  const sql = await read('../supabase/tests/community_access.sql');
  assert.match(sql, /gen_random_uuid\(\)/);
  assert.match(sql, /on conflict\(slot\) do update set user_id=excluded\.user_id/i);
  assert.match(sql, /dx\.test_profile_count_before/);
  assert.match(sql, /rollback;\s*$/i);
  assert.doesNotMatch(sql, /30000000-0000-4000-8000-/);
});

test('staging workflow invokes the secret-safe ordered SQL runner and never puts the URL in psql argv', async () => {
  const workflow = await read('../.github/workflows/staging-acceptance.yml');
  const verifier = await read('../scripts/verify-release.mjs');
  assert.match(workflow, /node scripts\/run-sql-acceptance\.mjs --report-readiness/);
  assert.match(workflow, /STAGING_PROJECT_REF: \$\{\{ secrets\.STAGING_PROJECT_REF \}\}/);
  assert.doesNotMatch(workflow, /psql\s+"\$STAGING_DATABASE_URL"/);
  assert.match(verifier, /secret-safe ordered SQL acceptance runner/);
  assert.match(verifier, /must not pass the database URL in psql command arguments/);
});
